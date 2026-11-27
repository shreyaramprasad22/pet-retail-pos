from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .database import Base, engine
from .routers import catalog, inventory, pos, customers, reports

Base.metadata.create_all(bind=engine)
app = FastAPI(title="Pet Retail POS API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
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


import threading
import time
from .database import SessionLocal
from .routers.catalog import sync_gst_policies_from_feed

def _gst_policy_auto_sync_loop():
    while True:
        db = SessionLocal()
        try:
            sync_gst_policies_from_feed(db)
        except Exception as e:
            print(f"[GST Auto-Sync] Warning: {e}")
        finally:
            db.close()
        time.sleep(86400)  # Re-sync every 24 hours automatically

@app.on_event("startup")
def start_gst_policy_sync():
    t = threading.Thread(target=_gst_policy_auto_sync_loop, daemon=True)
    t.start()
