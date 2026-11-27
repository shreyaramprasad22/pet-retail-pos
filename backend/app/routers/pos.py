from decimal import Decimal
from datetime import datetime
import uuid
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import List, Optional
from ..database import get_db
from .catalog import get_effective_gst_rate
from ..models import ProductVariant, InventoryStock, StorageLocation, LocationType, Customer, Invoice, InvoiceItem, PaymentMode

router = APIRouter(prefix="/api/v1/pos", tags=["POS & Checkout"])
STORE_STATE_CODE = "KA"

class CartItemIn(BaseModel):
    variant_id: int
    quantity: int

class CheckoutRequest(BaseModel):
    customer_id: Optional[int] = None
    items: List[CartItemIn]
    discount_amount: Decimal = Decimal("0.00")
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

        grand_total = max((subtotal + total_cgst + total_sgst + total_igst) - payload.discount_amount, Decimal("0.00"))
        inv_num = f"INV-{datetime.utcnow().strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
        invoice = Invoice(
            invoice_number=inv_num, customer_id=payload.customer_id, subtotal=subtotal,
            cgst_amount=total_cgst, sgst_amount=total_sgst, igst_amount=total_igst,
            discount_amount=payload.discount_amount, grand_total=grand_total,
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
