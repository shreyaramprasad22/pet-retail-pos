from datetime import date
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
