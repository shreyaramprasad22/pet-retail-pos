from sqlalchemy import text
import os
import threading
import time
import hmac
from fastapi import FastAPI, Request, HTTPException
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from .database import Base, engine, SessionLocal
from .routers import catalog, inventory, pos, customers, reports
from .routers.catalog import sync_gst_policies_from_feed
from .routers.customers import send_due_birthday_emails

Base.metadata.create_all(bind=engine)
with engine.begin() as conn:
    conn.execute(text("ALTER TABLE customers ADD COLUMN IF NOT EXISTS pet_name VARCHAR(100)"))
    conn.execute(text("ALTER TABLE customers ADD COLUMN IF NOT EXISTS pet_birthday DATE"))
    conn.execute(text("ALTER TABLE customers ADD COLUMN IF NOT EXISTS email VARCHAR(150)"))
    conn.execute(text("ALTER TABLE customers ADD COLUMN IF NOT EXISTS last_birthday_wish_year INTEGER"))
app = FastAPI(title="Pet Retail POS API")

cors_origins = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.middleware("http")
async def require_admin_password(request: Request, call_next):
    is_public_invoice_pdf = request.method == "GET" and "/reports/invoice/" in request.url.path and request.url.path.endswith("/pdf")
    if request.method == "OPTIONS" or is_public_invoice_pdf or request.url.path in ("/", "/docs", "/openapi.json", "/redoc", "/api/v1/auth/verify"):
        return await call_next(request)
    admin_pw = os.getenv("ADMIN_PASSWORD", "").strip()
    if admin_pw:
        provided = request.headers.get("X-Admin-Password", "")
        if not hmac.compare_digest(provided, admin_pw):
            return JSONResponse(status_code=401, content={"detail": "Invalid or missing admin password"})
    return await call_next(request)

class AdminVerifyRequest(BaseModel):
    password: str

@app.post("/api/v1/auth/verify")
def verify_admin_password(payload: AdminVerifyRequest):
    admin_pw = os.getenv("ADMIN_PASSWORD", "").strip()
    if not admin_pw:
        return {"authenticated": True, "password_required": False}
    if not hmac.compare_digest(payload.password, admin_pw):
        raise HTTPException(status_code=401, detail="Incorrect admin password")
    return {"authenticated": True, "password_required": True}


app.include_router(catalog.router)
app.include_router(inventory.router)
app.include_router(pos.router)
app.include_router(customers.router)
app.include_router(reports.router)

@app.get("/")
def health_check():
    return {"status": "Pet POS API running"}

def _gst_policy_auto_sync_loop():
    while True:
        db = SessionLocal()
        try:
            sync_gst_policies_from_feed(db)
        except Exception as e:
            print(f"[GST Auto-Sync] Warning: {e}")
        finally:
            db.close()
        time.sleep(86400)

@app.on_event("startup")
def start_gst_policy_sync():
    t = threading.Thread(target=_gst_policy_auto_sync_loop, daemon=True)
    t.start()


def _birthday_email_auto_loop():
    while True:
        db = SessionLocal()
        try:
            days = int(os.getenv("BDAY_REMINDER_DAYS", "7"))
            res = send_due_birthday_emails(db, reminder_days=days)
            print(f"[Birthday Email Auto-Send] {res}")
        except Exception as e:
            print(f"[Birthday Email Auto-Send] Warning: {e}")
        finally:
            db.close()
        time.sleep(86400)

@app.on_event("startup")
def start_birthday_email_worker():
    t = threading.Thread(target=_birthday_email_auto_loop, daemon=True)
    t.start()

from decimal import Decimal
from .database import SessionLocal
from .models import DiscountCoupon

def _seed_default_coupons():
    db = SessionLocal()
    try:
        defaults = [
            {
                "code": "WELCOME10",
                "description": "Welcome 10% Off (up to ₹250) on orders above ₹500",
                "discount_type": "PERCENT",
                "discount_value": Decimal("10.00"),
                "min_order_amount": Decimal("500.00"),
                "max_discount_amount": Decimal("250.00"),
                "is_active": True,
            },
            {
                "code": "PAWBDAY15",
                "description": "Pet Birthday Special - 15% Off (up to ₹300)",
                "discount_type": "PERCENT",
                "discount_value": Decimal("15.00"),
                "min_order_amount": Decimal("0.00"),
                "max_discount_amount": Decimal("300.00"),
                "is_active": True,
            },
        ]
        for item in defaults:
            if not db.query(DiscountCoupon).filter(DiscountCoupon.code == item["code"]).first():
                db.add(DiscountCoupon(**item))
        db.commit()
    finally:
        db.close()

_seed_default_coupons()
