from decimal import Decimal
from datetime import datetime, date
import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import List, Optional
from ..database import get_db
from .catalog import get_effective_gst_rate
from ..models import ProductVariant, InventoryStock, StorageLocation, LocationType, Customer, Invoice, InvoiceItem, PaymentMode, DiscountCoupon

router = APIRouter(prefix="/api/v1/pos", tags=["POS & Checkout"])
STORE_STATE_CODE = "KA"

class CartItemIn(BaseModel):
    variant_id: int
    quantity: int

class CheckoutRequest(BaseModel):
    customer_id: Optional[int] = None
    items: List[CartItemIn]
    discount_amount: Decimal = Decimal("0.00")
    coupon_code: Optional[str] = None
    payment_mode: PaymentMode

@router.post("/checkout")
def process_checkout(payload: CheckoutRequest, db: Session = Depends(get_db)):
    if not payload.items:
        raise HTTPException(status_code=400, detail="Cart cannot be empty.")
    try:
        customer = db.query(Customer).filter(Customer.id == payload.customer_id).first() if payload.customer_id else None
        is_interstate = bool(customer and customer.state_code != STORE_STATE_CODE)

        subtotal = total_cgst = total_sgst = total_igst = Decimal("0.00")
        invoice_items_to_create = []

        for item in payload.items:
            variant = db.query(ProductVariant).filter(ProductVariant.id == item.variant_id).first()
            if not variant:
                raise HTTPException(status_code=404, detail=f"Variant ID {item.variant_id} not found.")
            stock_record = (
                db.query(InventoryStock).join(StorageLocation)
                .filter(InventoryStock.variant_id == variant.id, StorageLocation.location_type == LocationType.SHOP_FLOOR)
                .with_for_update().first()
            )
            if not stock_record or stock_record.quantity < item.quantity:
                raise HTTPException(status_code=400, detail=f"Insufficient shop-floor stock for {variant.variant_name}.")
            stock_record.quantity -= item.quantity

            line_base = variant.unit_price * item.quantity
            gst_rate = get_effective_gst_rate(db, variant.product.hsn_code, variant.product.gst_rate)
            line_tax = (line_base * gst_rate) / Decimal("100.00")
            if is_interstate:
                total_igst += line_tax
            else:
                half = line_tax / Decimal("2.00")
                total_cgst += half
                total_sgst += half

            subtotal += line_base
            invoice_items_to_create.append(
                InvoiceItem(variant_id=variant.id, quantity=item.quantity, unit_price=variant.unit_price, gst_rate=gst_rate, line_total=line_base + line_tax)
            )

        applied_discount = payload.discount_amount
        applied_coupon = None
        if payload.coupon_code and payload.coupon_code.strip():
            code_clean = payload.coupon_code.strip().upper()
            applied_coupon = db.query(DiscountCoupon).filter(DiscountCoupon.code == code_clean).first()
            if not applied_coupon or not applied_coupon.is_active:
                raise HTTPException(status_code=400, detail=f"Coupon '{code_clean}' is invalid or inactive.")
            if applied_coupon.valid_until and applied_coupon.valid_until < date.today():
                raise HTTPException(status_code=400, detail=f"Coupon '{code_clean}' has expired.")
            if applied_coupon.usage_limit is not None and applied_coupon.used_count >= applied_coupon.usage_limit:
                raise HTTPException(status_code=400, detail=f"Coupon '{code_clean}' usage limit reached.")
            if subtotal < applied_coupon.min_order_amount:
                raise HTTPException(status_code=400, detail=f"Minimum subtotal of ₹{applied_coupon.min_order_amount} required.")
            if applied_coupon.discount_type == "PERCENT":
                calc_disc = (subtotal * applied_coupon.discount_value) / Decimal("100.00")
                if applied_coupon.max_discount_amount is not None and calc_disc > applied_coupon.max_discount_amount:
                    calc_disc = applied_coupon.max_discount_amount
            else:
                calc_disc = applied_coupon.discount_value
            applied_discount = round(calc_disc, 2)
            applied_coupon.used_count += 1

        grand_total = max((subtotal + total_cgst + total_sgst + total_igst) - applied_discount, Decimal("0.00"))
        year = datetime.utcnow().year
        prefix = f"YW{year}-"
        last_inv = (
            db.query(Invoice.invoice_number)
            .filter(Invoice.invoice_number.like(f"{prefix}%"))
            .order_by(Invoice.invoice_number.desc())
            .first()
        )
        next_seq = 1
        if last_inv and last_inv[0]:
            try:
                next_seq = int(last_inv[0].split("-")[-1]) + 1
            except ValueError:
                next_seq = 1
        inv_num = f"{prefix}{next_seq:04d}"
        invoice = Invoice(
            invoice_number=inv_num, customer_id=payload.customer_id, subtotal=subtotal,
            cgst_amount=total_cgst, sgst_amount=total_sgst, igst_amount=total_igst,
            discount_amount=applied_discount, grand_total=grand_total,
            payment_mode=payload.payment_mode, items=invoice_items_to_create
        )
        db.add(invoice)
        if customer:
            customer.lifetime_value += invoice.grand_total
            customer.loyalty_points += int(invoice.grand_total // 100)
        db.commit()
        db.refresh(invoice)
        return {
            "status": "success", "invoice_number": invoice.invoice_number,
            "subtotal": float(invoice.subtotal), "cgst": float(invoice.cgst_amount),
            "sgst": float(invoice.sgst_amount), "igst": float(invoice.igst_amount),
            "grand_total": float(invoice.grand_total), "payment_mode": invoice.payment_mode
        }
    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(status_code=500, detail=str(e))
