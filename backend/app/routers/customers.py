import requests
from datetime import date
import os
import smtplib
from email.message import EmailMessage
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional
from ..database import get_db
from decimal import Decimal
import random
import string
from ..models import Customer, Invoice, DiscountCoupon

router = APIRouter(prefix="/api/v1/customers", tags=["Customers"])

class CustomerCreate(BaseModel):
    name: str
    phone: str
    email: Optional[str] = None
    state_code: str = "KA"
    pet_name: Optional[str] = None
    pet_birthday: Optional[date] = None
    pet_notes: Optional[str] = None

@router.get("/")
def list_customers(db: Session = Depends(get_db)):
    return db.query(Customer).all()

@router.post("/")
def create_customer(payload: CustomerCreate, db: Session = Depends(get_db)):
    customer = Customer(**payload.model_dump())
    db.add(customer)
    db.commit()
    db.refresh(customer)
    return customer

class CustomerUpdate(BaseModel):
    name: Optional[str] = None
    phone: Optional[str] = None
    email: Optional[str] = None
    state_code: Optional[str] = None
    pet_name: Optional[str] = None
    pet_birthday: Optional[date] = None
    pet_notes: Optional[str] = None

@router.patch("/{customer_id}")
def update_customer(customer_id: int, payload: CustomerUpdate, db: Session = Depends(get_db)):
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(customer, field, value)
    db.commit()
    db.refresh(customer)
    return customer

@router.delete("/{customer_id}")
def delete_customer(customer_id: int, db: Session = Depends(get_db)):
    customer = db.query(Customer).filter(Customer.id == customer_id).first()
    if not customer:
        raise HTTPException(status_code=404, detail="Customer not found")
    db.query(Invoice).filter(Invoice.customer_id == customer_id).update({"customer_id": None})
    db.delete(customer)
    db.commit()
    return {"deleted": customer_id}

def _days_until_birthday(bday: date, today: date) -> int:
    try:
        next_bday = date(today.year, bday.month, bday.day)
    except ValueError:
        next_bday = date(today.year, 2, 28)
    if next_bday < today:
        try:
            next_bday = date(today.year + 1, bday.month, bday.day)
        except ValueError:
            next_bday = date(today.year + 1, 2, 28)
    return (next_bday - today).days

def send_due_birthday_emails(db: Session, reminder_days: int = 7) -> dict:
    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com").strip()
    smtp_port = int(os.getenv("SMTP_PORT", "587"))
    smtp_user = os.getenv("SMTP_USER", "").strip()
    smtp_pass = os.getenv("SMTP_PASS", "").strip()
    store_name = os.getenv("STORE_NAME", "Wagtire Global LLP").strip()

    if not smtp_user or not smtp_pass:
        return {"sent": 0, "skipped": 0, "configured": False, "message": "SMTP_USER / SMTP_PASS not configured on server"}

    today = date.today()
    candidates = db.query(Customer).filter(
        Customer.email.isnot(None),
        Customer.email != "",
        Customer.pet_birthday.isnot(None),
    ).all()

    due = []
    for c in candidates:
        if c.last_birthday_wish_year == today.year:
            continue
        days_left = _days_until_birthday(c.pet_birthday, today)
        if days_left <= reminder_days:
            due.append((c, days_left))

    if not due:
        return {"sent": 0, "skipped": len(candidates), "configured": True, "message": "No new birthday emails due today"}

    sent_count = 0
    brevo_api_key = os.getenv("BREVO_API_KEY")
    if not brevo_api_key:
        raise RuntimeError("BREVO_API_KEY is not configured")

    sender_email = smtp_user or "info@yourswaggly.com"
    store_name = "YoursWaggly"
    for c, days_left in due:
        pet_label = c.pet_name or "your furry friend"
        when_str = "today" if days_left == 0 else ("tomorrow" if days_left == 1 else f"in {days_left} days")
        subject = f"Happy Birthday to {pet_label} from {store_name}!"
        body = (
            f"Hi {c.name},\n\n"
            f"Wishing {pet_label} a very Happy Birthday ({when_str}) from all of us at {store_name}!\n"
            f"Drop by our store this week for a complimentary birthday treat and special loyalty surprise.\n\n"
            f"Warm wags,\nTeam {store_name}"
        )
        resp = requests.post(
            "https://api.brevo.com/v3/smtp/email",
            headers={
                "accept": "application/json",
                "api-key": brevo_api_key,
                "content-type": "application/json",
            },
            json={
                "sender": {"name": store_name, "email": sender_email},
                "to": [{"email": c.email.strip(), "name": c.name}],
                "subject": subject,
                "textContent": body,
            },
            timeout=15,
        )
        if resp.status_code not in (200, 201, 202):
            raise RuntimeError(f"Brevo API error ({resp.status_code}): {resp.text}")
        c.last_birthday_wish_year = today.year
        sent_count += 1

    db.commit()
    return {"sent": sent_count, "configured": True, "message": f"Sent {sent_count} birthday email(s)"}

@router.post("/send-birthday-emails")
def trigger_birthday_emails(reminder_days: int = 7, db: Session = Depends(get_db)):
    try:
        return send_due_birthday_emails(db, reminder_days=reminder_days)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Email send failed: {str(e)}")


class CouponCreate(BaseModel):
    code: Optional[str] = None
    description: Optional[str] = None
    discount_type: str = "PERCENT"  # PERCENT or FLAT
    discount_value: Decimal
    min_order_amount: Decimal = Decimal("0.00")
    max_discount_amount: Optional[Decimal] = None
    valid_until: Optional[date] = None
    usage_limit: Optional[int] = None

class CouponValidateRequest(BaseModel):
    code: str
    subtotal: Decimal
    tax_amount: Decimal = Decimal("0.00")

def _generate_coupon_code(db: Session, prefix: str = "WAG") -> str:
    for _ in range(20):
        suffix = "".join(random.choices(string.ascii_uppercase + string.digits, k=5))
        candidate = f"{prefix}-{suffix}"
        if not db.query(DiscountCoupon).filter(DiscountCoupon.code == candidate).first():
            return candidate
    return f"{prefix}-{random.randint(10000, 99999)}"

@router.get("/coupons")
def list_coupons(db: Session = Depends(get_db)):
    return db.query(DiscountCoupon).order_by(DiscountCoupon.id.desc()).all()

@router.post("/coupons")
def create_coupon(payload: CouponCreate, db: Session = Depends(get_db)):
    dtype = payload.discount_type.upper().strip()
    if dtype not in ("PERCENT", "FLAT"):
        raise HTTPException(status_code=400, detail="Discount type must be PERCENT or FLAT")
    if payload.discount_value <= 0:
        raise HTTPException(status_code=400, detail="Discount value must be greater than 0")
    if dtype == "PERCENT" and payload.discount_value > 100:
        raise HTTPException(status_code=400, detail="Percentage discount cannot exceed 100%")

    raw_code = (payload.code or "").strip().upper()
    code = raw_code if raw_code else _generate_coupon_code(db)
    if db.query(DiscountCoupon).filter(DiscountCoupon.code == code).first():
        raise HTTPException(status_code=400, detail=f"Coupon code '{code}' already exists")

    coupon = DiscountCoupon(
        code=code,
        description=payload.description,
        discount_type=dtype,
        discount_value=payload.discount_value,
        min_order_amount=payload.min_order_amount or Decimal("0.00"),
        max_discount_amount=payload.max_discount_amount,
        valid_until=payload.valid_until,
        usage_limit=payload.usage_limit,
        is_active=True,
    )
    db.add(coupon)
    db.commit()
    db.refresh(coupon)
    return coupon

@router.patch("/coupons/{coupon_id}/toggle")
def toggle_coupon(coupon_id: int, db: Session = Depends(get_db)):
    coupon = db.query(DiscountCoupon).filter(DiscountCoupon.id == coupon_id).first()
    if not coupon:
        raise HTTPException(status_code=404, detail="Coupon not found")
    coupon.is_active = not coupon.is_active
    db.commit()
    db.refresh(coupon)
    return coupon

@router.delete("/coupons/{coupon_id}")
def delete_coupon(coupon_id: int, db: Session = Depends(get_db)):
    coupon = db.query(DiscountCoupon).filter(DiscountCoupon.id == coupon_id).first()
    if not coupon:
        raise HTTPException(status_code=404, detail="Coupon not found")
    db.delete(coupon)
    db.commit()
    return {"deleted": coupon_id}

@router.post("/coupons/validate")
def validate_coupon(payload: CouponValidateRequest, db: Session = Depends(get_db)):
    code = payload.code.strip().upper()
    coupon = db.query(DiscountCoupon).filter(DiscountCoupon.code == code).first()
    if not coupon:
        raise HTTPException(status_code=404, detail="Invalid coupon code")
    if not coupon.is_active:
        raise HTTPException(status_code=400, detail="This coupon is currently inactive")
    if coupon.valid_until and coupon.valid_until < date.today():
        raise HTTPException(status_code=400, detail=f"Coupon expired on {coupon.valid_until}")
    if coupon.usage_limit is not None and coupon.used_count >= coupon.usage_limit:
        raise HTTPException(status_code=400, detail="Coupon usage limit has been reached")

    bill_base = payload.subtotal + payload.tax_amount
    if payload.subtotal < coupon.min_order_amount:
        raise HTTPException(
            status_code=400,
            detail=f"Minimum subtotal of ₹{coupon.min_order_amount} required for {coupon.code}",
        )

    if coupon.discount_type == "PERCENT":
        raw_disc = (payload.subtotal * coupon.discount_value) / Decimal("100.00")
        if coupon.max_discount_amount is not None and raw_disc > coupon.max_discount_amount:
            raw_disc = coupon.max_discount_amount
    else:
        raw_disc = coupon.discount_value

    discount_amount = min(round(raw_disc, 2), bill_base)
    return {
        "valid": True,
        "code": coupon.code,
        "description": coupon.description,
        "discount_type": coupon.discount_type,
        "discount_value": float(coupon.discount_value),
        "discount_amount": float(discount_amount),
    }
