from datetime import date
import os
import smtplib
from email.message import EmailMessage
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional
from ..database import get_db
from ..models import Customer, Invoice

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
    with smtplib.SMTP(smtp_host, smtp_port, timeout=20) as server:
        server.starttls()
        server.login(smtp_user, smtp_pass)
        for c, days_left in due:
            pet_label = c.pet_name or "your furry friend"
            when_str = "today" if days_left == 0 else ("tomorrow" if days_left == 1 else f"in {days_left} days")
            msg = EmailMessage()
            msg["Subject"] = f"Happy Birthday to {pet_label} from {store_name}!"
            msg["From"] = f"{store_name} <{smtp_user}>"
            msg["To"] = c.email.strip()
            msg.set_content(
                f"Hi {c.name},\n\n"
                f"Wishing {pet_label} a very Happy Birthday ({when_str}) from all of us at {store_name}!\n"
                f"Drop by our store this week for a complimentary birthday treat and special loyalty surprise.\n\n"
                f"Warm wags,\nTeam {store_name}"
            )
            server.send_message(msg)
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
