import csv
import io
from decimal import Decimal
from fastapi import APIRouter, Depends, UploadFile, File, HTTPException
from sqlalchemy.orm import Session
from pydantic import BaseModel
from ..database import get_db
from ..models import Product, ProductVariant, InventoryStock, StorageLocation, LocationType, InvoiceItem

router = APIRouter(prefix="/api/v1/catalog", tags=["Catalog"])

class BulkDeleteIn(BaseModel):
    variant_ids: list[int]

class ProductCreateIn(BaseModel):
    product_name: str
    category: str
    brand: str
    hsn_code: str
    gst_rate: Decimal
    sku: str
    variant_name: str
    unit_price: Decimal
    shop_floor_qty: int = 10
    warehouse_qty: int = 50
    has_expiry: bool = True

def _get_or_create_default_bins(db: Session):
    floor_bin = db.query(StorageLocation).filter(StorageLocation.location_type == LocationType.SHOP_FLOOR).first()
    if not floor_bin:
        floor_bin = StorageLocation(location_type=LocationType.SHOP_FLOOR, aisle="A1", rack="R1", bin_code="B01")
        db.add(floor_bin)
    wh_bin = db.query(StorageLocation).filter(StorageLocation.location_type == LocationType.WAREHOUSE).first()
    if not wh_bin:
        wh_bin = StorageLocation(location_type=LocationType.WAREHOUSE, aisle="W1", rack="R1", bin_code="B01")
        db.add(wh_bin)
    db.flush()
    return floor_bin, wh_bin

@router.get("/items")
def list_pos_items(db: Session = Depends(get_db)):
    variants = db.query(ProductVariant).all()
    results = []
    for v in variants:
        shop_stock = (
            db.query(InventoryStock)
            .join(StorageLocation)
            .filter(InventoryStock.variant_id == v.id, StorageLocation.location_type == LocationType.SHOP_FLOOR)
            .first()
        )
        results.append({
            "variant_id": v.id,
            "sku": v.sku,
            "product_name": v.product.name,
            "variant_name": v.variant_name,
            "category": v.product.category,
            "brand": v.product.brand,
            "hsn_code": v.product.hsn_code,
            "gst_rate": float(get_effective_gst_rate(db, v.product.hsn_code, v.product.gst_rate)),
            "unit_price": float(v.unit_price),
            "shop_floor_stock": shop_stock.quantity if shop_stock else 0,
            "batch_number": (getattr(shop_stock, "batch_number", None) or "") if shop_stock else "",
            "expiry_date": (getattr(shop_stock, "expiry_date", None) or "") if (shop_stock and getattr(v, "has_expiry", True)) else "",
            "expiry_alert_days": v.expiry_alert_days,
            "has_expiry": getattr(v, "has_expiry", True),
        })
    return results

@router.post("/items")
def create_catalog_item(payload: ProductCreateIn, db: Session = Depends(get_db)):
    if db.query(ProductVariant).filter(ProductVariant.sku == payload.sku).first():
        raise HTTPException(status_code=400, detail=f"SKU '{payload.sku}' already exists.")

    floor_bin, wh_bin = _get_or_create_default_bins(db)

    product = db.query(Product).filter(Product.name == payload.product_name, Product.brand == payload.brand).first()
    if not product:
        product = Product(
            name=payload.product_name,
            category=payload.category,
            brand=payload.brand,
            hsn_code=payload.hsn_code,
            gst_rate=payload.gst_rate,
        )
        db.add(product)
        db.flush()

    variant = ProductVariant(
        product_id=product.id,
        sku=payload.sku,
        variant_name=payload.variant_name,
        unit_price=payload.unit_price,
        has_expiry=payload.has_expiry,
    )
    db.add(variant)
    db.flush()

    db.add(InventoryStock(variant_id=variant.id, location_id=floor_bin.id, quantity=payload.shop_floor_qty, reorder_level=5))
    db.add(InventoryStock(variant_id=variant.id, location_id=wh_bin.id, quantity=payload.warehouse_qty, reorder_level=10))
    db.commit()
    return {"status": "created", "sku": variant.sku}

@router.post("/items/bulk-delete")
def bulk_delete_catalog_items(payload: BulkDeleteIn, db: Session = Depends(get_db)):
    deleted_count = 0
    skipped_invoiced = 0
    for vid in payload.variant_ids:
        variant = db.query(ProductVariant).filter(ProductVariant.id == vid).first()
        if not variant:
            continue
        if db.query(InvoiceItem).filter(InvoiceItem.variant_id == vid).first():
            skipped_invoiced += 1
            continue
        parent_id = variant.product_id
        db.query(InventoryStock).filter(InventoryStock.variant_id == vid).delete()
        db.delete(variant)
        db.flush()
        if db.query(ProductVariant).filter(ProductVariant.product_id == parent_id).count() == 0:
            db.query(Product).filter(Product.id == parent_id).delete()
        deleted_count += 1
    db.commit()
    return {"status": "completed", "deleted": deleted_count, "skipped_invoiced": skipped_invoiced}

@router.delete("/items/{variant_id}")
def delete_catalog_item(variant_id: int, db: Session = Depends(get_db)):
    variant = db.query(ProductVariant).filter(ProductVariant.id == variant_id).first()
    if not variant:
        raise HTTPException(status_code=404, detail="Product variant not found.")

    if db.query(InvoiceItem).filter(InvoiceItem.variant_id == variant_id).first():
        raise HTTPException(
            status_code=400,
            detail="Cannot delete this product because it appears on past invoices."
        )

    parent_id = variant.product_id
    db.query(InventoryStock).filter(InventoryStock.variant_id == variant_id).delete()
    db.delete(variant)
    db.flush()

    remaining_variants = db.query(ProductVariant).filter(ProductVariant.product_id == parent_id).count()
    if remaining_variants == 0:
        db.query(Product).filter(Product.id == parent_id).delete()

    db.commit()
    return {"status": "deleted", "variant_id": variant_id}

@router.post("/bulk-upload")
async def bulk_upload_csv(file: UploadFile = File(...), db: Session = Depends(get_db)):
    content = await file.read()
    reader = csv.DictReader(io.StringIO(content.decode("utf-8-sig")))
    floor_bin, wh_bin = _get_or_create_default_bins(db)

    added, updated = 0, 0
    for row in reader:
        sku = row["sku"].strip()
        existing_variant = db.query(ProductVariant).filter(ProductVariant.sku == sku).first()
        if existing_variant:
            existing_variant.variant_name = row["variant_name"].strip()
            existing_variant.unit_price = Decimal(row["unit_price"].strip())
            floor_stock = db.query(InventoryStock).filter(
                InventoryStock.variant_id == existing_variant.id,
                InventoryStock.location_id == floor_bin.id
            ).first()
            wh_stock = db.query(InventoryStock).filter(
                InventoryStock.variant_id == existing_variant.id,
                InventoryStock.location_id == wh_bin.id
            ).first()
            if floor_stock and row.get("shop_floor_qty"):
                floor_stock.quantity = int(row["shop_floor_qty"])
            if wh_stock and row.get("warehouse_qty"):
                wh_stock.quantity = int(row["warehouse_qty"])
            updated += 1
            continue

        product = db.query(Product).filter(
            Product.name == row["product_name"].strip(),
            Product.brand == row["brand"].strip()
        ).first()
        if not product:
            product = Product(
                name=row["product_name"].strip(),
                category=row["category"].strip(),
                brand=row["brand"].strip(),
                hsn_code=row["hsn_code"].strip(),
                gst_rate=Decimal(row["gst_rate"].strip()),
            )
            db.add(product)
            db.flush()

        variant = ProductVariant(
            product_id=product.id,
            sku=sku,
            variant_name=row["variant_name"].strip(),
            unit_price=Decimal(row["unit_price"].strip()),
        )
        db.add(variant)
        db.flush()

        db.add(InventoryStock(variant_id=variant.id, location_id=floor_bin.id, quantity=int(row.get("shop_floor_qty") or 10), reorder_level=5))
        db.add(InventoryStock(variant_id=variant.id, location_id=wh_bin.id, quantity=int(row.get("warehouse_qty") or 50), reorder_level=10))
        added += 1

    db.commit()
    return {"status": "completed", "added": added, "skipped_duplicates": updated}


from datetime import date
from ..models import HSNTaxRule

class HSNRuleIn(BaseModel):
    hsn_code: str
    description: str = ""
    gst_rate: Decimal
    effective_from: str

def get_effective_gst_rate(db: Session, hsn_code: str, fallback_rate: Decimal) -> Decimal:
    today_str = date.today().isoformat()
    rule = (
        db.query(HSNTaxRule)
        .filter(HSNTaxRule.hsn_code == str(hsn_code).strip(), HSNTaxRule.effective_from <= today_str)
        .order_by(HSNTaxRule.effective_from.desc(), HSNTaxRule.id.desc())
        .first()
    )
    return Decimal(str(rule.gst_rate)) if rule else Decimal(str(fallback_rate))

@router.get("/hsn-rules")
def list_hsn_rules(db: Session = Depends(get_db)):
    rules = db.query(HSNTaxRule).order_by(HSNTaxRule.hsn_code.asc(), HSNTaxRule.effective_from.desc()).all()
    if not rules:
        # Auto-seed from existing catalog HSNs so client starts with live rules
        seen = {}
        for p in db.query(Product).all():
            if p.hsn_code and p.hsn_code not in seen:
                seen[p.hsn_code] = p
        for hsn, p in seen.items():
            db.add(HSNTaxRule(hsn_code=hsn, description=f"{p.category} ({p.brand})", gst_rate=p.gst_rate, effective_from="2025-01-01"))
        db.commit()
        rules = db.query(HSNTaxRule).order_by(HSNTaxRule.hsn_code.asc(), HSNTaxRule.effective_from.desc()).all()
    return [
        {
            "id": r.id,
            "hsn_code": r.hsn_code,
            "description": r.description or "",
            "gst_rate": float(r.gst_rate),
            "effective_from": r.effective_from,
        }
        for r in rules
    ]

@router.post("/hsn-rules")
def upsert_hsn_rule(payload: HSNRuleIn, db: Session = Depends(get_db)):
    hsn = payload.hsn_code.strip()
    existing = (
        db.query(HSNTaxRule)
        .filter(HSNTaxRule.hsn_code == hsn, HSNTaxRule.effective_from == payload.effective_from.strip())
        .first()
    )
    if existing:
        existing.gst_rate = payload.gst_rate
        if payload.description:
            existing.description = payload.description.strip()
    else:
        db.add(HSNTaxRule(
            hsn_code=hsn,
            description=payload.description.strip(),
            gst_rate=payload.gst_rate,
            effective_from=payload.effective_from.strip()
        ))
    db.commit()
    return {"status": "saved", "hsn_code": hsn, "gst_rate": float(payload.gst_rate), "effective_from": payload.effective_from}

@router.delete("/hsn-rules/{rule_id}")
def delete_hsn_rule(rule_id: int, db: Session = Depends(get_db)):
    rule = db.query(HSNTaxRule).filter(HSNTaxRule.id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=404, detail="HSN rule not found")
    db.delete(rule)
    db.commit()
    return {"status": "deleted"}


import os
import urllib.request
import json
from datetime import datetime

GST_POLICY_FEED_URL = os.getenv("GST_POLICY_FEED_URL", "")
LAST_GST_SYNC = {"timestamp": None, "source": "Built-in CBIC Pet Retail Rules", "updated_count": 0}

DEFAULT_CBIC_PET_SLABS = [
    {"hsn_code": "2309", "description": "Dog & Cat Food (Preparations used in animal feeding)", "gst_rate": 18, "effective_from": "2025-01-01"},
    {"hsn_code": "3307", "description": "Pet Shampoos, Grooming & Deodorizing Preparations", "gst_rate": 18, "effective_from": "2025-01-01"},
    {"hsn_code": "4201", "description": "Saddlery, Harnesses, Collars & Leashes", "gst_rate": 12, "effective_from": "2025-01-01"},
    {"hsn_code": "3924", "description": "Plastic Pet Bowls, Feeders & Litter Trays", "gst_rate": 18, "effective_from": "2025-01-01"},
    {"hsn_code": "9503", "description": "Pet Chew Toys & Interactive Play Items", "gst_rate": 12, "effective_from": "2025-01-01"},
    {"hsn_code": "3004", "description": "Veterinary Medicaments & Supplements", "gst_rate": 12, "effective_from": "2025-01-01"},
]

def sync_gst_policies_from_feed(db: Session):
    slabs = DEFAULT_CBIC_PET_SLABS
    source_label = "CBIC Pet Retail Policy Master"

    if GST_POLICY_FEED_URL:
        try:
            req = urllib.request.Request(GST_POLICY_FEED_URL, headers={"User-Agent": "WagtireGlobalLLP-POS/1.0"})
            with urllib.request.urlopen(req, timeout=8) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                if isinstance(data, list) and data:
                    slabs = data
                    source_label = f"Remote Policy Feed ({GST_POLICY_FEED_URL})"
        except Exception as e:
            source_label = f"Cached Policy Master (Feed unreachable: {e})"

    updated = 0
    for item in slabs:
        hsn = str(item.get("hsn_code", "")).strip()
        eff = str(item.get("effective_from", "2025-01-01")).strip()
        rate = Decimal(str(item.get("gst_rate", 18)))
        desc = str(item.get("description", "")).strip()
        if not hsn:
            continue

        existing = (
            db.query(HSNTaxRule)
            .filter(HSNTaxRule.hsn_code == hsn, HSNTaxRule.effective_from == eff)
            .first()
        )
        if existing:
            if Decimal(str(existing.gst_rate)) != rate or (desc and existing.description != desc):
                existing.gst_rate = rate
                if desc:
                    existing.description = desc
                updated += 1
        else:
            db.add(HSNTaxRule(hsn_code=hsn, description=desc, gst_rate=rate, effective_from=eff))
            updated += 1

    db.commit()
    LAST_GST_SYNC["timestamp"] = datetime.utcnow().strftime("%Y-%m-%d %H:%M UTC")
    LAST_GST_SYNC["source"] = source_label
    LAST_GST_SYNC["updated_count"] = updated
    return LAST_GST_SYNC

@router.post("/hsn-rules/sync")
def trigger_gst_policy_sync(db: Session = Depends(get_db)):
    return sync_gst_policies_from_feed(db)

@router.get("/hsn-rules/sync-status")
def get_gst_sync_status():
    return LAST_GST_SYNC
