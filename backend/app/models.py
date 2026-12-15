from datetime import datetime
from sqlalchemy import Date, Column, Integer, String, Boolean, Numeric, ForeignKey, DateTime, Enum, Text
from sqlalchemy.orm import relationship
from .database import Base
import enum

class LocationType(str, enum.Enum):
    SHOP_FLOOR = "SHOP_FLOOR"
    WAREHOUSE = "WAREHOUSE"

class PaymentMode(str, enum.Enum):
    UPI = "UPI"
    CASH = "CASH"
    CARD = "CARD"

class Product(Base):
    __tablename__ = "products"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(150), nullable=False)
    category = Column(String(80), nullable=False)
    brand = Column(String(80), nullable=False)
    hsn_code = Column(String(20), nullable=False)
    gst_rate = Column(Numeric(5, 2), nullable=False)
    variants = relationship("ProductVariant", back_populates="product")

class ProductVariant(Base):
    __tablename__ = "product_variants"
    id = Column(Integer, primary_key=True, index=True)
    product_id = Column(Integer, ForeignKey("products.id"), nullable=False)
    sku = Column(String(50), unique=True, index=True, nullable=False)
    variant_name = Column(String(150), nullable=False)
    unit_price = Column(Numeric(10, 2), nullable=False)
    expiry_alert_days = Column(Integer, nullable=True)
    has_expiry = Column(Boolean, default=True, nullable=False)
    product = relationship("Product", back_populates="variants")
    stocks = relationship("InventoryStock", back_populates="variant")

class StorageLocation(Base):
    __tablename__ = "storage_locations"
    id = Column(Integer, primary_key=True, index=True)
    location_type = Column(Enum(LocationType), nullable=False)
    aisle = Column(String(20), nullable=False)
    rack = Column(String(20), nullable=False)
    bin_code = Column(String(20), nullable=False)

class InventoryStock(Base):
    __tablename__ = "inventory_stock"
    id = Column(Integer, primary_key=True, index=True)
    variant_id = Column(Integer, ForeignKey("product_variants.id"), nullable=False)
    location_id = Column(Integer, ForeignKey("storage_locations.id"), nullable=False)
    quantity = Column(Integer, default=0, nullable=False)
    reorder_level = Column(Integer, default=5, nullable=False)
    batch_number = Column(String, nullable=True)
    expiry_date = Column(String, nullable=True)
    variant = relationship("ProductVariant", back_populates="stocks")
    location = relationship("StorageLocation")

class Customer(Base):
    __tablename__ = "customers"
    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(120), nullable=False)
    phone = Column(String(15), unique=True, index=True, nullable=False)
    state_code = Column(String(5), default="KA")
    loyalty_points = Column(Integer, default=0)
    lifetime_value = Column(Numeric(12, 2), default=0.00)
    pet_name = Column(String(100), nullable=True)
    pet_birthday = Column(Date, nullable=True)
    pet_notes = Column(Text, nullable=True)
    email = Column(String(150), nullable=True)
    last_birthday_wish_year = Column(Integer, nullable=True)

class Invoice(Base):
    __tablename__ = "invoices"
    id = Column(Integer, primary_key=True, index=True)
    invoice_number = Column(String(30), unique=True, nullable=False)
    customer_id = Column(Integer, ForeignKey("customers.id"), nullable=True)
    subtotal = Column(Numeric(10, 2), nullable=False)
    cgst_amount = Column(Numeric(10, 2), default=0.00)
    sgst_amount = Column(Numeric(10, 2), default=0.00)
    igst_amount = Column(Numeric(10, 2), default=0.00)
    discount_amount = Column(Numeric(10, 2), default=0.00)
    grand_total = Column(Numeric(10, 2), nullable=False)
    payment_mode = Column(Enum(PaymentMode), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    items = relationship("InvoiceItem", back_populates="invoice")

class InvoiceItem(Base):
    __tablename__ = "invoice_items"
    id = Column(Integer, primary_key=True, index=True)
    invoice_id = Column(Integer, ForeignKey("invoices.id"), nullable=False)
    variant_id = Column(Integer, ForeignKey("product_variants.id"), nullable=False)
    quantity = Column(Integer, nullable=False)
    unit_price = Column(Numeric(10, 2), nullable=False)
    gst_rate = Column(Numeric(5, 2), nullable=False)
    line_total = Column(Numeric(10, 2), nullable=False)
    invoice = relationship("Invoice", back_populates="items")


class HSNTaxRule(Base):
    __tablename__ = "hsn_tax_rules"
    id = Column(Integer, primary_key=True, index=True)
    hsn_code = Column(String(20), index=True, nullable=False)
    description = Column(String(150), nullable=True)
    gst_rate = Column(Numeric(5, 2), nullable=False)
    effective_from = Column(String(20), nullable=False)  # YYYY-MM-DD


class DiscountCoupon(Base):
    __tablename__ = "discount_coupons"
    id = Column(Integer, primary_key=True, index=True)
    code = Column(String(40), unique=True, index=True, nullable=False)
    description = Column(String(150), nullable=True)
    discount_type = Column(String(20), default="PERCENT", nullable=False)  # PERCENT or FLAT
    discount_value = Column(Numeric(10, 2), nullable=False)
    min_order_amount = Column(Numeric(10, 2), default=0.00, nullable=False)
    max_discount_amount = Column(Numeric(10, 2), nullable=True)
    valid_until = Column(Date, nullable=True)
    usage_limit = Column(Integer, nullable=True)
    used_count = Column(Integer, default=0, nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
