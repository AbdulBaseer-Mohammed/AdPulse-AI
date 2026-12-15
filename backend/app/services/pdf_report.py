import uuid
from datetime import datetime, timezone
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.core.config import get_settings


def build_executive_pdf_report(
    *,
    organization_id: uuid.UUID,
    organization_name: str,
    title: str,
    overview: dict,
    predictions: list[dict],
    recommendations: list[dict],
) -> str:
    settings = get_settings()
    org_dir = settings.reports_path / str(organization_id)
    org_dir.mkdir(parents=True, exist_ok=True)
    filename = f"report_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:6]}.pdf"
    file_path = org_dir / filename

    doc = SimpleDocTemplate(str(file_path), pagesize=letter, rightMargin=40, leftMargin=40, topMargin=40, bottomMargin=40)
    styles = getSampleStyleSheet()
    elements = []

    elements.append(Paragraph(f"<b>{title}</b>", styles["Title"]))
    elements.append(Paragraph(f"Organization: {organization_name} | Generated UTC: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M')}", styles["Normal"]))
    elements.append(Spacer(1, 14))

    kpis = overview.get("kpis", {})
    data_label = "Includes Synthetic Demo Data" if kpis.get("has_demo_data") else "Imported / Internal Data"
    elements.append(Paragraph(f"<b>1. Aggregate-Sum KPI Summary</b> ({data_label})", styles["Heading2"]))
    kpi_table_data = [
        ["Metric", "Value", "Metric", "Value"],
        ["Impressions", f"{kpis.get('impressions', 0):,}", "Clicks", f"{kpis.get('clicks', 0):,}"],
        ["Spend", f"${kpis.get('spend', 0):,.2f}", "Conversions", f"{kpis.get('conversions', 0):,}"],
        ["CTR", f"{kpis.get('ctr', 0):.2f}%", "CPC", f"${kpis.get('cpc', 0):.2f}"],
        ["CPA", f"${kpis.get('cpa', 0):.2f}", "ROAS", f"{kpis.get('roas', 0):.2f}x"],
    ]
    t = Table(kpi_table_data, colWidths=[110, 140, 110, 140])
    t.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(t)
    elements.append(Spacer(1, 14))

    elements.append(Paragraph("<b>2. Top Campaigns (Historical Actuals)</b>", styles["Heading2"]))
    top_camps = overview.get("top_campaigns", [])[:5]
    if top_camps:
        camp_rows = [["Campaign", "Platform", "Spend", "Conv.", "CTR", "ROAS"]]
        for c in top_camps:
            camp_rows.append([
                str(c["name"])[:32],
                str(c["platform"]),
                f"${c['spend']:,.2f}",
                str(c["conversions"]),
                f"{c['ctr']:.2f}%",
                f"{c['roas']:.2f}x",
            ])
        ct = Table(camp_rows, colWidths=[170, 75, 75, 55, 60, 65])
        ct.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#312e81")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                    ("PADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        elements.append(ct)
    else:
        elements.append(Paragraph("No campaign performance rows available for this period.", styles["Normal"]))
    elements.append(Spacer(1, 14))

    elements.append(Paragraph("<b>3. 7-Day ML Predictions (Separated from Historicals)</b>", styles["Heading2"]))
    if predictions:
        pred_rows = [["Forecast Date", "Predicted CTR", "Predicted Conv.", "Predicted ROAS", "Mode"]]
        for p in predictions[:7]:
            pred_rows.append([
                p["forecast_date"],
                f"{p['predicted_ctr']:.2f}%" if p["predicted_ctr"] is not None else "N/A",
                f"{p['predicted_conversions']:.1f}" if p["predicted_conversions"] is not None else "N/A",
                f"{p['predicted_roas']:.2f}x" if p["predicted_roas"] is not None else "N/A",
                "Baseline" if p.get("is_baseline_fallback") else "ML Model",
            ])
        pt = Table(pred_rows, colWidths=[100, 100, 100, 100, 100])
        pt.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f766e")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                    ("PADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        elements.append(pt)
    else:
        elements.append(Paragraph("No 7-day forecasts generated yet.", styles["Normal"]))
    elements.append(Spacer(1, 14))

    elements.append(Paragraph("<b>4. AI Optimization Recommendations (Human-Approved Only)</b>", styles["Heading2"]))
    if recommendations:
        for r in recommendations[:5]:
            elements.append(
                Paragraph(
                    f"• <b>[{r['priority'].upper()} | {r['status']}] {r['problem']}</b>: {r['suggested_action']}",
                    styles["Normal"],
                )
            )
            elements.append(Spacer(1, 4))
    else:
        elements.append(Paragraph("No active optimization recommendations.", styles["Normal"]))

    elements.append(Spacer(1, 14))
    elements.append(
        Paragraph(
            "<i>Data & Governance Note: All KPIs are computed from aggregate sums. Forecasts are advisory estimates "
            "and campaigns are internal tracking records (not live ad network publications).</i>",
            styles["Normal"],
        )
    )

    doc.build(elements)
    return str(file_path)
