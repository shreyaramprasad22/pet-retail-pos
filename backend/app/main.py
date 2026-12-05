from sqlalchemy import text
import os
import threading
import time
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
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
