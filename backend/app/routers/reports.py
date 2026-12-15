import csv
import io
from fastapi.responses import StreamingResponse
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func
from ..database import get_db
from ..models import Invoice, InvoiceItem, ProductVariant, InventoryStock, StorageLocation, LocationType, Customer

router = APIRouter(prefix="/api/v1/reports", tags=["Reports"])

@router.get("/summary")
def get_sales_summary(db: Session = Depends(get_db)):
    invoices = db.query(Invoice).order_by(Invoice.created_at.desc()).all()
    total_revenue = sum(float(inv.grand_total) for inv in invoices)

    tender_rows = (
        db.query(Invoice.payment_mode, func.sum(Invoice.grand_total))
        .group_by(Invoice.payment_mode)
        .all()
    )
    tender_breakdown = {mode: float(total) for mode, total in tender_rows}

    recent_invoices = [
        {
            "id": inv.id,
            "invoice_number": inv.invoice_number,
            "payment_mode": inv.payment_mode,
            "grand_total": float(inv.grand_total),
            "created_at": inv.created_at.strftime("%Y-%m-%d %H:%M:%S") if inv.created_at else "",
        }
        for inv in invoices
    ]

    return {
        "total_revenue": total_revenue,
        "tender_breakdown": tender_breakdown,
        "recent_invoices": recent_invoices,
    }

@router.delete("/invoices/{invoice_id}")
def delete_invoice(invoice_id: int, db: Session = Depends(get_db)):
    invoice = db.query(Invoice).filter(Invoice.id == invoice_id).first()
    if not invoice:
        raise HTTPException(status_code=404, detail="Invoice not found.")

    # 1. Restore shop-floor inventory for each sold item
    line_items = db.query(InvoiceItem).filter(InvoiceItem.invoice_id == invoice_id).all()
    for item in line_items:
        floor_stock = (
            db.query(InventoryStock)
            .join(StorageLocation)
            .filter(
                InventoryStock.variant_id == item.variant_id,
                StorageLocation.location_type == LocationType.SHOP_FLOOR,
            )
            .first()
        )
        if floor_stock:
            floor_stock.quantity += item.quantity

    # 2. Reverse customer loyalty points and lifetime spend if attached
    if invoice.customer_id:
        customer = db.query(Customer).filter(Customer.id == invoice.customer_id).first()
        if customer:
            earned_points = int(float(invoice.grand_total) // 100)
            customer.loyalty_points = max(0, customer.loyalty_points - earned_points)
            customer.lifetime_value = max(Decimal("0.00"), customer.lifetime_value - invoice.grand_total)

    # 3. Delete line items and invoice record
    db.query(InvoiceItem).filter(InvoiceItem.invoice_id == invoice_id).delete()
    db.delete(invoice)
    db.commit()
    return {"status": "deleted", "invoice_id": invoice_id}


@router.get("/export-csv")
def export_sales_csv(db: Session = Depends(get_db)):
    invoices = db.query(Invoice).order_by(Invoice.created_at.desc()).all()
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "Invoice Number", "Date (UTC)", "Customer Name", "Customer Phone",
        "Payment Mode", "Subtotal (Excl GST)", "CGST", "SGST", "Total GST", "Grand Total"
    ])
    for inv in invoices:
        cust = db.query(Customer).filter(Customer.id == inv.customer_id).first() if inv.customer_id else None
        subtotal = float(getattr(inv, "subtotal", 0) or 0)
        cgst = float(getattr(inv, "cgst_amount", 0) or 0)
        sgst = float(getattr(inv, "sgst_amount", 0) or 0)
        igst = float(getattr(inv, "igst_amount", 0) or 0)
        grand = float(inv.grand_total or 0)
        pm = inv.payment_mode.value if hasattr(inv.payment_mode, "value") else str(inv.payment_mode)
        writer.writerow([
            inv.invoice_number,
            str(inv.created_at),
            cust.name if cust else "Walk-in Customer",
            cust.phone if cust else "N/A",
            pm,
            f"{subtotal:.2f}",
            f"{cgst:.2f}",
            f"{sgst:.2f}",
            f"{(cgst + sgst + igst):.2f}",
            f"{grand:.2f}",
        ])
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=wagtire_global_llp_gst_sales_report.csv"},
    )


from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

@router.get("/invoice/{invoice_number}/pdf")
def download_invoice_pdf(invoice_number: str, db: Session = Depends(get_db)):
    inv = db.query(Invoice).filter(Invoice.invoice_number == invoice_number).first()
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")

    buffer = io.BytesIO()
    c = canvas.Canvas(buffer, pagesize=A4)
    width, height = A4

    # Store Header
    c.setFont("Helvetica-Bold", 18)
    c.drawString(40, height - 50, "Wagtire Global LLP")
    c.setFont("Helvetica", 9)
    c.drawString(40, height - 65, "Tax Invoice (GST Compliant) | Bengaluru, Karnataka (State Code: 29)")
    c.drawString(40, height - 78, "GSTIN: 29AABCY1234F1Z5 | Phone: +91-80-4123-4567")

    # Invoice Meta
    c.setFont("Helvetica-Bold", 10)
    c.drawRightString(width - 40, height - 50, f"INVOICE: {inv.invoice_number}")
    c.setFont("Helvetica", 9)
    c.drawRightString(width - 40, height - 65, f"Date: {inv.created_at.strftime('%Y-%m-%d %H:%M UTC')}")
    pm = inv.payment_mode.value if hasattr(inv.payment_mode, "value") else str(inv.payment_mode)
    c.drawRightString(width - 40, height - 78, f"Payment Mode: {pm}")

    c.line(40, height - 92, width - 40, height - 92)

    # Customer Details
    cust = db.query(Customer).filter(Customer.id == inv.customer_id).first() if inv.customer_id else None
    c.setFont("Helvetica-Bold", 10)
    c.drawString(40, height - 112, "Billed To:")
    c.setFont("Helvetica", 9)
    if cust:
        c.drawString(100, height - 112, f"{cust.name} ({cust.phone}) | State: {cust.state_code}")
    else:
        c.drawString(100, height - 112, "Walk-in Retail Customer (State: KA)")

    # Table Header
    y = height - 145
    c.setFillColorRGB(0.95, 0.96, 0.98)
    c.rect(40, y - 5, width - 80, 20, fill=1, stroke=0)
    c.setFillColorRGB(0, 0, 0)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(45, y + 2, "SKU / Product Variant")
    c.drawString(290, y + 2, "HSN")
    c.drawRightString(355, y + 2, "Qty")
    c.drawRightString(425, y + 2, "Rate")
    c.drawRightString(475, y + 2, "GST%")
    c.drawRightString(width - 45, y + 2, "Total")

    # Line Items
    y -= 22
    c.setFont("Helvetica", 9)
    for item in inv.items:
        v = db.query(ProductVariant).filter(ProductVariant.id == item.variant_id).first()
        label = f"{v.sku} - {v.variant_name}" if v else f"Variant #{item.variant_id}"
        hsn = (v.product.hsn_code if (v and v.product) else "2309")
        c.drawString(45, y, label[:44])
        c.drawString(290, y, str(hsn))
        c.drawRightString(355, y, str(item.quantity))
        c.drawRightString(425, y, f"{float(item.unit_price):.2f}")
        c.drawRightString(475, y, f"{float(item.gst_rate):.0f}%")
        c.drawRightString(width - 45, y, f"{float(item.line_total):.2f}")
        y -= 18

    c.line(40, y + 5, width - 40, y + 5)
    y -= 18

    # Totals & GST Split
    c.setFont("Helvetica", 9)
    totals = [
        ("Taxable Subtotal:", f"Rs. {float(inv.subtotal):.2f}"),
        ("CGST:", f"Rs. {float(inv.cgst_amount):.2f}"),
        ("SGST:", f"Rs. {float(inv.sgst_amount):.2f}"),
        ("IGST:", f"Rs. {float(inv.igst_amount):.2f}"),
        ("Discount:", f"- Rs. {float(inv.discount_amount):.2f}"),
    ]
    for label, val in totals:
        c.drawRightString(465, y, label)
        c.drawRightString(width - 45, y, val)
        y -= 15

    c.setFont("Helvetica-Bold", 11)
    c.drawRightString(465, y - 4, "Grand Total:")
    c.drawRightString(width - 45, y - 4, f"Rs. {float(inv.grand_total):.2f}")

    c.setFont("Helvetica-Oblique", 8)
    c.drawString(40, 50, "Thank you for shopping at Wagtire Global LLP! Computer-generated GST Tax Invoice.")

    c.save()
    buffer.seek(0)
    return StreamingResponse(
        buffer,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={inv.invoice_number}.pdf"},
    )
