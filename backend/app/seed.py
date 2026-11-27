from decimal import Decimal
from .database import SessionLocal, Base, engine
from .models import Product, ProductVariant, StorageLocation, LocationType, InventoryStock, Customer

Base.metadata.create_all(bind=engine)
db = SessionLocal()

if not db.query(Product).first():
    floor_bin = StorageLocation(location_type=LocationType.SHOP_FLOOR, aisle="A1", rack="R1", bin_code="B01")
    wh_bin = StorageLocation(location_type=LocationType.WAREHOUSE, aisle="W2", rack="R4", bin_code="B12")
    db.add_all([floor_bin, wh_bin])
    db.flush()

    sample_catalog = [
        ("Royal Canin Puppy", "Dog Food", "Royal Canin", "2309", Decimal("18.00"), "RC-MED-3KG", "Medium Puppy Dry Food (3kg)", Decimal("2450.00")),
        ("Whiskas Kitten", "Cat Food", "Whiskas", "2309", Decimal("18.00"), "WH-KIT-1KG", "Kitten in Dry Food (1.1kg)", Decimal("480.00")),
        ("Whiskas Gravy Pouch", "Cat Food", "Whiskas", "2309", Decimal("18.00"), "WH-GRV-85G", "Wet Food Gravy - Tuna (85g)", Decimal("55.00")),
        ("M-PETS Enrichment Toy", "Toys", "M-PETS", "3926", Decimal("18.00"), "MP-TOY-01", "Interactive Chew & Treat Ball", Decimal("699.00")),
    ]

    for name, cat, brand, hsn, gst, sku, v_name, price in sample_catalog:
        p = Product(name=name, category=cat, brand=brand, hsn_code=hsn, gst_rate=gst)
        db.add(p)
        db.flush()
        v = ProductVariant(product_id=p.id, sku=sku, variant_name=v_name, unit_price=price)
        db.add(v)
        db.flush()
        db.add(InventoryStock(variant_id=v.id, location_id=floor_bin.id, quantity=15, reorder_level=5))
        db.add(InventoryStock(variant_id=v.id, location_id=wh_bin.id, quantity=50, reorder_level=10))

    db.add(Customer(name="Ananya Rao", phone="9876543210", state_code="KA", loyalty_points=120, pet_notes="Golden Retriever - 8 months"))
    db.commit()
    print("Seed data inserted successfully!")

db.close()
