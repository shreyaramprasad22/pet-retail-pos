from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import Optional
from ..database import get_db
from ..models import InventoryStock, StorageLocation, LocationType

router = APIRouter(prefix="/api/v1/inventory", tags=["Inventory"])

class TransferRequest(BaseModel):
    variant_id: int
    quantity: int = 5

class ReceiveStockRequest(BaseModel):
    stock_id: int
    quantity: int
    batch_number: Optional[str] = None
    expiry_date: Optional[str] = None
    expiry_alert_days: Optional[int] = None

@router.get("/")
def list_inventory(db: Session = Depends(get_db)):
    stocks = db.query(InventoryStock).all()
    result = []
    for s in stocks:
        loc_type = s.location.location_type.value if hasattr(s.location.location_type, "value") else str(s.location.location_type)
        result.append({
            "id": s.id,
            "variant_id": s.variant_id,
            "sku": s.variant.sku if s.variant else "",
            "variant_name": s.variant.variant_name if s.variant else "",
            "location_type": loc_type,
            "bin": f"{s.location.aisle}-{s.location.rack}-{s.location.bin_code}" if s.location else "",
            "quantity": s.quantity,
            "reorder_level": s.reorder_level,
            "batch_number": getattr(s, "batch_number", None) or "",
            "expiry_date": getattr(s, "expiry_date", None) or "",
            "expiry_alert_days": s.variant.expiry_alert_days if s.variant else None,
            "has_expiry": getattr(s.variant, "has_expiry", True) if s.variant else True,
        })
    return result

@router.post("/transfer-to-floor")
def transfer_to_floor(req: TransferRequest, db: Session = Depends(get_db)):
    wh_stock = (
        db.query(InventoryStock)
        .join(StorageLocation)
        .filter(InventoryStock.variant_id == req.variant_id, StorageLocation.location_type == LocationType.WAREHOUSE)
        .first()
    )
    floor_stock = (
        db.query(InventoryStock)
        .join(StorageLocation)
        .filter(InventoryStock.variant_id == req.variant_id, StorageLocation.location_type == LocationType.SHOP_FLOOR)
        .first()
    )
    if not wh_stock or wh_stock.quantity < req.quantity:
        raise HTTPException(status_code=400, detail="Insufficient warehouse stock for transfer.")
    if not floor_stock:
        raise HTTPException(status_code=404, detail="Shop floor bin not configured for this SKU.")

    wh_stock.quantity -= req.quantity
    floor_stock.quantity += req.quantity
    if getattr(wh_stock, "batch_number", None) and not getattr(floor_stock, "batch_number", None):
        floor_stock.batch_number = wh_stock.batch_number
    if getattr(wh_stock, "expiry_date", None) and not getattr(floor_stock, "expiry_date", None):
        floor_stock.expiry_date = wh_stock.expiry_date
    db.commit()
    return {"status": "transferred", "transferred_qty": req.quantity}

@router.post("/receive-stock")
def receive_supplier_stock(req: ReceiveStockRequest, db: Session = Depends(get_db)):
    if req.quantity <= 0:
        raise HTTPException(status_code=400, detail="Received quantity must be greater than zero.")
    stock = db.query(InventoryStock).filter(InventoryStock.id == req.stock_id).first()
    if not stock:
        raise HTTPException(status_code=404, detail="Inventory stock record not found.")

    stock.quantity += req.quantity
    if req.batch_number is not None and req.batch_number.strip():
        stock.batch_number = req.batch_number.strip()
    if req.expiry_date is not None and req.expiry_date.strip():
        stock.expiry_date = req.expiry_date.strip()
    if req.expiry_alert_days is not None and stock.variant:
        stock.variant.expiry_alert_days = req.expiry_alert_days if req.expiry_alert_days > 0 else None
    db.commit()
    return {"status": "received", "new_quantity": stock.quantity}

class VariantAlertRequest(BaseModel):
    expiry_alert_days: Optional[int] = None
    has_expiry: Optional[bool] = None

@router.patch("/variant/{variant_id}/expiry-alert")
def update_variant_expiry_alert(variant_id: int, req: VariantAlertRequest, db: Session = Depends(get_db)):
    from ..models import ProductVariant
    variant = db.query(ProductVariant).filter(ProductVariant.id == variant_id).first()
    if not variant:
        raise HTTPException(status_code=404, detail="Variant not found")
    if req.has_expiry is not None:
        variant.has_expiry = req.has_expiry
        if not req.has_expiry:
            variant.expiry_alert_days = None
    else:
        variant.expiry_alert_days = req.expiry_alert_days if (req.expiry_alert_days and req.expiry_alert_days > 0) else None
    db.commit()
    return {"status": "updated", "expiry_alert_days": variant.expiry_alert_days}


class SetSplitRequest(BaseModel):
    variant_id: int
    shop_qty: int
    warehouse_qty: int

@router.post("/set-split")
def set_inventory_split(req: SetSplitRequest, db: Session = Depends(get_db)):
    if req.shop_qty < 0 or req.warehouse_qty < 0:
        raise HTTPException(status_code=400, detail="Quantities cannot be negative.")
    floor_stock = (
        db.query(InventoryStock)
        .join(StorageLocation)
        .filter(InventoryStock.variant_id == req.variant_id, StorageLocation.location_type == LocationType.SHOP_FLOOR)
        .first()
    )
    wh_stock = (
        db.query(InventoryStock)
        .join(StorageLocation)
        .filter(InventoryStock.variant_id == req.variant_id, StorageLocation.location_type == LocationType.WAREHOUSE)
        .first()
    )
    if floor_stock:
        floor_stock.quantity = req.shop_qty
    if wh_stock:
        wh_stock.quantity = req.warehouse_qty
    db.commit()
    return {"status": "updated", "shop_qty": req.shop_qty, "warehouse_qty": req.warehouse_qty}
