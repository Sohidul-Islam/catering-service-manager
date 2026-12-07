import { formatBDT } from "@/lib/money";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function openPrintDocument(title: string, bodyHtml: string): boolean {
  if (typeof window === "undefined") return false;
  const win = window.open("", "_blank", "width=920,height=720");
  if (!win) return false;

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { size: A4; margin: 16mm; }
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      color: #0f172a;
      margin: 0;
      padding: 24px;
      background: #ffffff;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .sheet { max-width: 780px; margin: 0 auto; }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid #0f172a;
      padding-bottom: 14px;
      margin-bottom: 18px;
    }
    .brand { font-size: 20px; font-weight: 800; color: #0f172a; letter-spacing: -0.02em; }
    .brand-sub { font-size: 11px; color: #64748b; margin-top: 2px; }
    .doc-meta { text-align: right; }
    .doc-badge {
      display: inline-block;
      background: #0f172a;
      color: #ffffff;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.06em;
      padding: 4px 10px;
      border-radius: 4px;
      text-transform: uppercase;
    }
    .doc-number { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; font-weight: 700; margin-top: 6px; }
    .doc-date { font-size: 11px; color: #475569; margin-top: 2px; }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 12px 14px;
      margin-bottom: 14px;
    }
    .summary-label { font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: #64748b; margin-bottom: 3px; }
    .summary-val { font-size: 13px; font-weight: 700; color: #0f172a; }
    .summary-val.highlight { color: #047857; font-size: 15px; }
    .summary-val.due { color: #dc2626; font-size: 15px; }
    .info-box {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 10px 14px;
      margin-bottom: 14px;
      font-size: 12px;
    }
    .note-box {
      background: #eff6ff;
      border: 1px solid #bfdbfe;
      border-radius: 6px;
      padding: 9px 12px;
      font-size: 12px;
      color: #1e3a8a;
      margin-bottom: 14px;
    }
    h3 { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; color: #334155; margin: 14px 0 8px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; }
    th {
      text-align: left;
      background: #f1f5f9;
      color: #334155;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.03em;
      padding: 8px 10px;
      border-bottom: 1px solid #cbd5e1;
    }
    td { padding: 7px 10px; border-bottom: 1px solid #e2e8f0; color: #0f172a; }
    .right { text-align: right; }
    .bold { font-weight: 700; }
    .paid-text { color: #047857; font-weight: 700; }
    .pill {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 700;
      text-transform: uppercase;
    }
    .pill-paid { background: #dcfce7; color: #166534; }
    .pill-unpaid { background: #fee2e2; color: #991b1b; }
    .pill-partial { background: #fef3c7; color: #92400e; }
    .footer {
      margin-top: 24px;
      padding-top: 10px;
      border-top: 1px dashed #cbd5e1;
      font-size: 11px;
      color: #64748b;
      display: flex;
      justify-content: space-between;
    }
    @media print {
      body { padding: 0; }
    }
  </style>
</head>
<body>
  <div class="sheet">
    ${bodyHtml}
  </div>
  <script>
    window.addEventListener("load", function () {
      setTimeout(function () {
        window.focus();
        window.print();
      }, 150);
    });
  </script>
</body>
</html>`;

  win.document.open();
  win.document.write(html);
  win.document.close();
  return true;
}

export interface ReceiptPdfParams {
  brandName?: string | null;
  invoiceNumber: string;
  paidAt: string;
  guestName?: string | null;
  guestEmail?: string | null;
  amountPoisha: number;
  paymentType: string;
  method: string;
  reference?: string | null;
  note?: string | null;
  allocations: {
    amountPoisha: number;
    invoiceItem: {
      date: string;
      quantity?: number;
      unitPricePoisha?: number;
    } | null;
  }[];
}

export function downloadPaymentReceiptPdf(params: ReceiptPdfParams): boolean {
  const brand = params.brandName?.trim() || "Office Meal Service";
  const paidDate = new Date(params.paidAt).toLocaleDateString();
  const rowsHtml =
    params.allocations.length === 0
      ? `<tr>
          <td colspan="3">General Invoice Balance</td>
          <td class="right paid-text">${escapeHtml(formatBDT(params.amountPoisha))}</td>
        </tr>`
      : params.allocations
          .map(
            (a) => `<tr>
              <td class="bold">${escapeHtml(a.invoiceItem?.date || "Invoice Balance")}</td>
              <td class="right">${a.invoiceItem?.quantity ?? "—"}</td>
              <td class="right">${
                a.invoiceItem?.unitPricePoisha !== undefined
                  ? escapeHtml(formatBDT(a.invoiceItem.unitPricePoisha))
                  : "—"
              }</td>
              <td class="right paid-text">${escapeHtml(formatBDT(a.amountPoisha))}</td>
            </tr>`
          )
          .join("");

  const bodyHtml = `
    <div class="header">
      <div>
        <div class="brand">${escapeHtml(brand)}</div>
        <div class="brand-sub">Official Payment Receipt</div>
      </div>
      <div class="doc-meta">
        <span class="doc-badge">Payment Receipt</span>
        <div class="doc-number">${escapeHtml(params.invoiceNumber)}</div>
        <div class="doc-date">Paid Date: ${escapeHtml(paidDate)}</div>
      </div>
    </div>

    ${
      params.guestName || params.guestEmail
        ? `<div class="info-box">
            <div><strong>Guest:</strong> ${escapeHtml(params.guestName || "Guest")}</div>
            <div>${params.guestEmail ? escapeHtml(params.guestEmail) : ""}</div>
          </div>`
        : ""
    }

    <div class="summary-grid">
      <div>
        <div class="summary-label">Total Paid</div>
        <div class="summary-val highlight">${escapeHtml(formatBDT(params.amountPoisha))}</div>
      </div>
      <div>
        <div class="summary-label">Payment Type</div>
        <div class="summary-val">${escapeHtml(params.paymentType.replaceAll("_", " "))}</div>
      </div>
      <div>
        <div class="summary-label">Method</div>
        <div class="summary-val">${escapeHtml(params.method.replaceAll("_", " "))}</div>
      </div>
      <div>
        <div class="summary-label">Reference</div>
        <div class="summary-val">${escapeHtml(params.reference || "—")}</div>
      </div>
    </div>

    ${
      params.note
        ? `<div class="note-box"><strong>Note:</strong> ${escapeHtml(params.note)}</div>`
        : ""
    }

    <h3>Paid Meal Dates &amp; Price Breakdown</h3>
    <table>
      <thead>
        <tr>
          <th>Meal Date</th>
          <th class="right">Qty</th>
          <th class="right">Meal Price</th>
          <th class="right">Paid Amount</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="footer">
      <span>${escapeHtml(brand)}</span>
      <span>Generated on ${escapeHtml(new Date().toLocaleDateString())}</span>
    </div>
  `;

  return openPrintDocument(`Receipt-${params.invoiceNumber}`, bodyHtml);
}

export interface InvoicePdfParams {
  brandName?: string | null;
  invoiceNumber: string;
  year: number;
  month: number;
  status: string;
  guestName?: string | null;
  guestEmail?: string | null;
  totalMeals: number;
  totalAmountPoisha: number;
  paidAmountPoisha: number;
  items: {
    date: string;
    quantity: number;
    unitPricePoisha: number;
    totalAmountPoisha: number;
    isPaid: boolean;
  }[];
}

export function downloadInvoicePdf(params: InvoicePdfParams): boolean {
  const brand = params.brandName?.trim() || "Office Meal Service";
  const period = `${params.year}-${String(params.month).padStart(2, "0")}`;
  const duePoisha = Math.max(0, params.totalAmountPoisha - params.paidAmountPoisha);
  const creditPoisha = Math.max(0, params.paidAmountPoisha - params.totalAmountPoisha);
  const statusClass =
    params.status === "PAID"
      ? "pill-paid"
      : params.status === "PARTIALLY_PAID"
      ? "pill-partial"
      : "pill-unpaid";

  const payableItems = params.items.filter((i) => i.quantity > 0);
  const rowsHtml =
    payableItems.length === 0
      ? `<tr><td colspan="5">No meal records for this billing period.</td></tr>`
      : payableItems
          .map(
            (i) => `<tr>
              <td class="bold">${escapeHtml(i.date)}</td>
              <td class="right">${i.quantity}</td>
              <td class="right">${escapeHtml(formatBDT(i.unitPricePoisha))}</td>
              <td class="right bold">${escapeHtml(formatBDT(i.totalAmountPoisha))}</td>
              <td><span class="pill ${i.isPaid ? "pill-paid" : "pill-unpaid"}">${
              i.isPaid ? "Paid" : "Unpaid"
            }</span></td>
            </tr>`
          )
          .join("");

  const bodyHtml = `
    <div class="header">
      <div>
        <div class="brand">${escapeHtml(brand)}</div>
        <div class="brand-sub">Monthly Meal Invoice</div>
      </div>
      <div class="doc-meta">
        <span class="doc-badge">Monthly Invoice</span>
        <div class="doc-number">${escapeHtml(params.invoiceNumber)}</div>
        <div class="doc-date">Billing Month: ${escapeHtml(period)} • <span class="pill ${statusClass}">${escapeHtml(
    params.status.replaceAll("_", " ")
  )}</span></div>
      </div>
    </div>

    ${
      params.guestName || params.guestEmail
        ? `<div class="info-box">
            <div><strong>Billed To:</strong> ${escapeHtml(params.guestName || "Guest")}</div>
            <div>${params.guestEmail ? escapeHtml(params.guestEmail) : ""}</div>
          </div>`
        : ""
    }

    <div class="summary-grid">
      <div>
        <div class="summary-label">Total Meals</div>
        <div class="summary-val">${params.totalMeals}</div>
      </div>
      <div>
        <div class="summary-label">Total Bill</div>
        <div class="summary-val">${escapeHtml(formatBDT(params.totalAmountPoisha))}</div>
      </div>
      <div>
        <div class="summary-label">Amount Paid</div>
        <div class="summary-val highlight">${escapeHtml(formatBDT(params.paidAmountPoisha))}</div>
      </div>
      <div>
        <div class="summary-label">${creditPoisha > 0 ? "Credit Balance" : "Balance Due"}</div>
        <div class="summary-val ${creditPoisha > 0 ? "highlight" : "due"}">${escapeHtml(
    formatBDT(creditPoisha > 0 ? creditPoisha : duePoisha)
  )}</div>
      </div>
    </div>

    <h3>Date-wise Meal Breakdown</h3>
    <table>
      <thead>
        <tr>
          <th>Date</th>
          <th class="right">Qty</th>
          <th class="right">Unit Price</th>
          <th class="right">Total</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
      </tbody>
    </table>

    <div class="footer">
      <span>${escapeHtml(brand)}</span>
      <span>Generated on ${escapeHtml(new Date().toLocaleDateString())}</span>
    </div>
  `;

  return openPrintDocument(`Invoice-${params.invoiceNumber}`, bodyHtml);
}
