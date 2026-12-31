/**
 * Zero-dependency A4 PDF 1.4 generator for monthly meal invoices.
 * Uses standard Type1 fonts (Helvetica / Helvetica-Bold) so it works reliably
 * in Node.js and serverless environments without native binaries or font files.
 */

export interface InvoicePdfData {
  organizationName?: string | null;
  invoiceNumber: string;
  year: number;
  month: number;
  status: string;
  totalMeals: number;
  totalAmountPoisha: number;
  paidAmountPoisha: number;
  outstandingPoisha: number;
  creditPoisha: number;
  participationStart?: string | null;
  participationEnd?: string | null;
  generatedAt: string;
  guest: {
    name: string;
    email: string;
  };
  items: {
    date: string;
    quantity: number;
    unitPricePoisha: number;
    totalAmountPoisha: number;
    paidAmountPoisha: number;
    isPaid: boolean;
  }[];
  payments?: {
    paidAt: string;
    amountPoisha: number;
    method: string;
    paymentType?: string;
    reference?: string | null;
    allocatedDates?: string[];
  }[];
}

const PAGE_WIDTH = 595.28; // A4 width in pt
const PAGE_HEIGHT = 841.89; // A4 height in pt
const MARGIN_X = 42;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_X * 2;
const BOTTOM_MARGIN = 52;

function sanitizeAscii(input: string): string {
  // Replace common Unicode characters with clean ASCII equivalents for WinAnsi Type1 fonts
  return input
    .replace(/\u09F3/g, "BDT ")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2022/g, "-")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pdfEscape(input: string): string {
  return sanitizeAscii(input)
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function formatPdfBDT(poisha: number): string {
  const bdt = poisha / 100;
  const hasFraction = poisha % 100 !== 0;
  const formatted = bdt.toLocaleString("en-US", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return `BDT ${formatted}`;
}

function formatMonthLabel(year: number, month: number): string {
  const d = new Date(Date.UTC(year, month - 1, 1));
  return d.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatDateLabel(dateStr: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
      month: "short",
      day: "2-digit",
      year: "numeric",
      timeZone: "UTC",
    });
  }
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

function estimateTextWidth(text: string, fontSize: number, bold = false): number {
  const clean = sanitizeAscii(text);
  const factor = bold ? 0.56 : 0.52;
  return clean.length * fontSize * factor;
}

function truncateText(text: string, maxWidth: number, fontSize: number, bold = false): string {
  const clean = sanitizeAscii(text);
  if (estimateTextWidth(clean, fontSize, bold) <= maxWidth) return clean;
  const avgChar = fontSize * (bold ? 0.56 : 0.52);
  const maxChars = Math.max(4, Math.floor(maxWidth / avgChar) - 3);
  return `${clean.slice(0, maxChars)}...`;
}

class PdfCanvas {
  private pages: string[][] = [[]];
  private pageIndex = 0;

  private push(op: string) {
    this.pages[this.pageIndex].push(op);
  }

  newPage() {
    this.pages.push([]);
    this.pageIndex = this.pages.length - 1;
  }

  get pageCount() {
    return this.pages.length;
  }

  setPage(index: number) {
    this.pageIndex = index;
  }

  private toPdfY(topY: number): number {
    return PAGE_HEIGHT - topY;
  }

  fillRect(x: number, topY: number, w: number, h: number, rgb: [number, number, number]) {
    const [r, g, b] = rgb;
    const pdfY = this.toPdfY(topY + h);
    this.push(
      `q ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg ${x.toFixed(2)} ${pdfY.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f Q`
    );
  }

  strokeRect(
    x: number,
    topY: number,
    w: number,
    h: number,
    rgb: [number, number, number],
    lineWidth = 0.75
  ) {
    const [r, g, b] = rgb;
    const pdfY = this.toPdfY(topY + h);
    this.push(
      `q ${lineWidth.toFixed(2)} w ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG ${x.toFixed(2)} ${pdfY.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re S Q`
    );
  }

  line(
    x1: number,
    topY1: number,
    x2: number,
    topY2: number,
    rgb: [number, number, number],
    lineWidth = 0.75
  ) {
    const [r, g, b] = rgb;
    this.push(
      `q ${lineWidth.toFixed(2)} w ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG ${x1.toFixed(2)} ${this.toPdfY(topY1).toFixed(2)} m ${x2.toFixed(2)} ${this.toPdfY(topY2).toFixed(2)} l S Q`
    );
  }

  text(
    str: string,
    x: number,
    topY: number,
    opts: {
      size?: number;
      bold?: boolean;
      color?: [number, number, number];
      align?: "left" | "right";
      maxWidth?: number;
    } = {}
  ) {
    const size = opts.size ?? 10;
    const bold = opts.bold ?? false;
    const [r, g, b] = opts.color ?? [0.06, 0.09, 0.16];
    const fontKey = bold ? "F2" : "F1";
    const display = opts.maxWidth ? truncateText(str, opts.maxWidth, size, bold) : sanitizeAscii(str);
    const escaped = pdfEscape(display);

    let drawX = x;
    if (opts.align === "right") {
      drawX = x - estimateTextWidth(display, size, bold);
    }

    const pdfY = this.toPdfY(topY + size * 0.8);
    this.push(
      `BT /${fontKey} ${size.toFixed(1)} Tf ${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} rg 1 0 0 1 ${drawX.toFixed(2)} ${pdfY.toFixed(2)} Tm (${escaped}) Tj ET`
    );
  }

  build(): Buffer {
    // Object layout:
    // 1: Catalog
    // 2: Pages
    // 3: Font F1 (Helvetica)
    // 4: Font F2 (Helvetica-Bold)
    // For each page i (0..n-1):
    //   pageObj = 5 + i * 2
    //   contentObj = 6 + i * 2
    const objects: string[] = [];
    const pageObjIds: number[] = [];

    for (let i = 0; i < this.pages.length; i++) {
      pageObjIds.push(5 + i * 2);
    }

    objects.push(`1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n`);
    objects.push(
      `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageObjIds.length} >>\nendobj\n`
    );
    objects.push(
      `3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n`
    );
    objects.push(
      `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n`
    );

    for (let i = 0; i < this.pages.length; i++) {
      const pageObjId = 5 + i * 2;
      const contentObjId = 6 + i * 2;
      const stream = this.pages[i].join("\n");
      const streamLength = Buffer.byteLength(stream, "latin1");

      objects.push(
        `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH.toFixed(2)} ${PAGE_HEIGHT.toFixed(2)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
      );
      objects.push(
        `${contentObjId} 0 obj\n<< /Length ${streamLength} >>\nstream\n${stream}\nendstream\nendobj\n`
      );
    }

    const chunks: Buffer[] = [];
    const offsets: number[] = [0];
    let currentOffset = 0;

    const header = Buffer.from("%PDF-1.4\n%\xFF\xFF\xFF\xFF\n", "latin1");
    chunks.push(header);
    currentOffset += header.length;

    for (const obj of objects) {
      offsets.push(currentOffset);
      const buf = Buffer.from(obj, "latin1");
      chunks.push(buf);
      currentOffset += buf.length;
    }

    const xrefOffset = currentOffset;
    const xrefLines = [`xref`, `0 ${objects.length + 1}`, `0000000000 65535 f `];
    for (let i = 1; i <= objects.length; i++) {
      xrefLines.push(`${String(offsets[i]).padStart(10, "0")} 00000 n `);
    }
    const trailer = [
      ...xrefLines,
      `trailer`,
      `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
      `startxref`,
      String(xrefOffset),
      `%%EOF`,
      ``,
    ].join("\n");

    chunks.push(Buffer.from(trailer, "latin1"));
    return Buffer.concat(chunks);
  }
}

export function generateInvoicePdfBuffer(data: InvoicePdfData): Buffer {
  const canvas = new PdfCanvas();

  const SLATE_900: [number, number, number] = [0.059, 0.09, 0.165];
  const SLATE_700: [number, number, number] = [0.2, 0.255, 0.333];
  const SLATE_500: [number, number, number] = [0.392, 0.455, 0.545];
  const SLATE_200: [number, number, number] = [0.886, 0.91, 0.941];
  const SLATE_100: [number, number, number] = [0.945, 0.961, 0.976];
  const SLATE_50: [number, number, number] = [0.973, 0.98, 0.988];
  const WHITE: [number, number, number] = [1, 1, 1];
  const EMERALD_700: [number, number, number] = [0.016, 0.471, 0.341];
  const EMERALD_50: [number, number, number] = [0.925, 0.992, 0.961];
  const RED_600: [number, number, number] = [0.863, 0.149, 0.149];
  const RED_50: [number, number, number] = [0.996, 0.949, 0.949];
  const BLUE_700: [number, number, number] = [0.114, 0.306, 0.847];
  const BLUE_50: [number, number, number] = [0.937, 0.965, 1];
  const AMBER_700: [number, number, number] = [0.706, 0.325, 0.035];

  const brand = data.organizationName?.trim() || "Office Meal Management";
  const billingPeriod = formatMonthLabel(data.year, data.month);
  const generatedLabel = formatDateLabel(data.generatedAt);
  const statusLabel = data.status.replace(/_/g, " ");

  let y = 36;

  // Header Banner
  const headerHeight = 76;
  canvas.fillRect(MARGIN_X, y, CONTENT_WIDTH, headerHeight, SLATE_900);
  canvas.text(brand, MARGIN_X + 18, y + 16, {
    size: 15,
    bold: true,
    color: WHITE,
    maxWidth: 300,
  });
  canvas.text("Monthly Meal Invoice", MARGIN_X + 18, y + 38, {
    size: 9.5,
    color: [0.796, 0.835, 0.882],
  });
  canvas.text(`Invoice #${data.invoiceNumber}`, MARGIN_X + CONTENT_WIDTH - 18, y + 16, {
    size: 13,
    bold: true,
    color: WHITE,
    align: "right",
  });
  canvas.text(billingPeriod, MARGIN_X + CONTENT_WIDTH - 18, y + 36, {
    size: 9.5,
    color: [0.886, 0.91, 0.941],
    align: "right",
  });

  const statusColor =
    data.status === "PAID"
      ? [0.431, 0.906, 0.718] as [number, number, number]
      : data.status === "PARTIALLY_PAID"
      ? [0.988, 0.827, 0.302] as [number, number, number]
      : [0.988, 0.647, 0.647] as [number, number, number];
  canvas.text(`STATUS: ${statusLabel}`, MARGIN_X + CONTENT_WIDTH - 18, y + 52, {
    size: 8.5,
    bold: true,
    color: statusColor,
    align: "right",
  });

  y += headerHeight + 18;

  // Billed To & Meta
  canvas.text("BILLED TO", MARGIN_X, y, { size: 8, bold: true, color: SLATE_500 });
  canvas.text("INVOICE DETAILS", MARGIN_X + CONTENT_WIDTH, y, {
    size: 8,
    bold: true,
    color: SLATE_500,
    align: "right",
  });
  y += 14;

  canvas.text(data.guest.name, MARGIN_X, y, {
    size: 12,
    bold: true,
    color: SLATE_900,
    maxWidth: 260,
  });
  canvas.text(`Generated: ${generatedLabel}`, MARGIN_X + CONTENT_WIDTH, y, {
    size: 9.5,
    color: SLATE_700,
    align: "right",
  });
  y += 16;

  canvas.text(data.guest.email, MARGIN_X, y, {
    size: 9.5,
    color: SLATE_500,
    maxWidth: 260,
  });
  if (data.participationStart && data.participationEnd) {
    canvas.text(
      `Period: ${formatDateLabel(data.participationStart)} - ${formatDateLabel(data.participationEnd)}`,
      MARGIN_X + CONTENT_WIDTH,
      y,
      { size: 8.5, color: SLATE_500, align: "right" }
    );
  }
  y += 22;

  canvas.line(MARGIN_X, y, MARGIN_X + CONTENT_WIDTH, y, SLATE_200);
  y += 14;

  // Summary Cards (4 columns)
  const cardGap = 10;
  const cardW = (CONTENT_WIDTH - cardGap * 3) / 4;
  const cardH = 50;

  const cards: {
    label: string;
    value: string;
    bg: [number, number, number];
    border: [number, number, number];
    valColor: [number, number, number];
  }[] = [
    {
      label: "TOTAL MEALS",
      value: String(data.totalMeals),
      bg: SLATE_50,
      border: SLATE_200,
      valColor: SLATE_900,
    },
    {
      label: "TOTAL AMOUNT",
      value: formatPdfBDT(data.totalAmountPoisha),
      bg: SLATE_50,
      border: SLATE_200,
      valColor: SLATE_900,
    },
    {
      label: "PAID",
      value: formatPdfBDT(data.paidAmountPoisha),
      bg: EMERALD_50,
      border: [0.655, 0.953, 0.816],
      valColor: EMERALD_700,
    },
    data.creditPoisha > 0
      ? {
          label: "OVERPAID CREDIT",
          value: formatPdfBDT(data.creditPoisha),
          bg: BLUE_50,
          border: [0.749, 0.859, 0.996],
          valColor: BLUE_700,
        }
      : {
          label: "BALANCE DUE",
          value: formatPdfBDT(data.outstandingPoisha),
          bg: RED_50,
          border: [0.996, 0.792, 0.792],
          valColor: RED_600,
        },
  ];

  cards.forEach((card, idx) => {
    const cx = MARGIN_X + idx * (cardW + cardGap);
    canvas.fillRect(cx, y, cardW, cardH, card.bg);
    canvas.strokeRect(cx, y, cardW, cardH, card.border, 0.75);
    canvas.text(card.label, cx + 10, y + 10, {
      size: 7.5,
      bold: true,
      color: SLATE_500,
    });
    canvas.text(card.value, cx + 10, y + 26, {
      size: 12,
      bold: true,
      color: card.valColor,
      maxWidth: cardW - 18,
    });
  });

  y += cardH + 22;

  const ensureSpace = (needed: number, onNewPage?: () => void) => {
    if (y + needed > PAGE_HEIGHT - BOTTOM_MARGIN) {
      canvas.newPage();
      y = 42;
      if (onNewPage) onNewPage();
    }
  };

  // Meal Details Table
  const colDate = MARGIN_X + 10;
  const colQty = MARGIN_X + 225;
  const colUnit = MARGIN_X + 320;
  const colTotal = MARGIN_X + 425;
  const colStatus = MARGIN_X + CONTENT_WIDTH - 10;

  const drawMealTableHeader = () => {
    canvas.fillRect(MARGIN_X, y, CONTENT_WIDTH, 22, SLATE_100);
    canvas.strokeRect(MARGIN_X, y, CONTENT_WIDTH, 22, SLATE_200, 0.6);
    canvas.text("DATE", colDate, y + 7, { size: 8, bold: true, color: SLATE_700 });
    canvas.text("QTY", colQty, y + 7, { size: 8, bold: true, color: SLATE_700, align: "right" });
    canvas.text("UNIT PRICE", colUnit, y + 7, { size: 8, bold: true, color: SLATE_700, align: "right" });
    canvas.text("TOTAL", colTotal, y + 7, { size: 8, bold: true, color: SLATE_700, align: "right" });
    canvas.text("STATUS", colStatus, y + 7, { size: 8, bold: true, color: SLATE_700, align: "right" });
    y += 22;
  };

  canvas.text("MEAL DETAILS", MARGIN_X, y, { size: 9.5, bold: true, color: SLATE_900 });
  y += 16;
  drawMealTableHeader();

  const payableItems = data.items.filter((item) => item.quantity > 0);
  if (payableItems.length === 0) {
    canvas.text("No meals billed for this period.", MARGIN_X + 10, y + 10, {
      size: 9,
      color: SLATE_500,
    });
    y += 28;
  } else {
    for (let i = 0; i < payableItems.length; i++) {
      const item = payableItems[i];
      ensureSpace(24, () => {
        canvas.text("MEAL DETAILS (CONTINUED)", MARGIN_X, y, {
          size: 9.5,
          bold: true,
          color: SLATE_900,
        });
        y += 16;
        drawMealTableHeader();
      });

      const rowH = 21;
      if (i % 2 === 1) {
        canvas.fillRect(MARGIN_X, y, CONTENT_WIDTH, rowH, SLATE_50);
      }
      canvas.line(MARGIN_X, y + rowH, MARGIN_X + CONTENT_WIDTH, y + rowH, SLATE_200, 0.5);

      canvas.text(formatDateLabel(item.date), colDate, y + 6, {
        size: 9,
        bold: true,
        color: SLATE_900,
      });
      canvas.text(String(item.quantity), colQty, y + 6, {
        size: 9,
        color: SLATE_700,
        align: "right",
      });
      canvas.text(formatPdfBDT(item.unitPricePoisha), colUnit, y + 6, {
        size: 9,
        color: SLATE_700,
        align: "right",
      });
      canvas.text(formatPdfBDT(item.totalAmountPoisha), colTotal, y + 6, {
        size: 9,
        bold: true,
        color: SLATE_900,
        align: "right",
      });
      canvas.text(item.isPaid ? "PAID" : "UNPAID", colStatus, y + 6, {
        size: 8,
        bold: true,
        color: item.isPaid ? EMERALD_700 : AMBER_700,
        align: "right",
      });

      y += rowH;
    }
  }

  // Payment History (if any)
  const payments = data.payments ?? [];
  if (payments.length > 0) {
    y += 18;
    ensureSpace(64);
    canvas.text("PAYMENT HISTORY", MARGIN_X, y, { size: 9.5, bold: true, color: SLATE_900 });
    y += 16;

    const pDate = MARGIN_X + 10;
    const pAmount = MARGIN_X + 185;
    const pMethod = MARGIN_X + 225;
    const pRef = MARGIN_X + 340;

    const drawPayHeader = () => {
      canvas.fillRect(MARGIN_X, y, CONTENT_WIDTH, 22, SLATE_100);
      canvas.strokeRect(MARGIN_X, y, CONTENT_WIDTH, 22, SLATE_200, 0.6);
      canvas.text("PAYMENT DATE", pDate, y + 7, { size: 8, bold: true, color: SLATE_700 });
      canvas.text("AMOUNT", pAmount, y + 7, { size: 8, bold: true, color: SLATE_700, align: "right" });
      canvas.text("METHOD", pMethod, y + 7, { size: 8, bold: true, color: SLATE_700 });
      canvas.text("REFERENCE", pRef, y + 7, { size: 8, bold: true, color: SLATE_700 });
      y += 22;
    };

    drawPayHeader();

    for (let i = 0; i < payments.length; i++) {
      const p = payments[i];
      ensureSpace(24, () => {
        canvas.text("PAYMENT HISTORY (CONTINUED)", MARGIN_X, y, {
          size: 9.5,
          bold: true,
          color: SLATE_900,
        });
        y += 16;
        drawPayHeader();
      });

      const rowH = 21;
      if (i % 2 === 1) {
        canvas.fillRect(MARGIN_X, y, CONTENT_WIDTH, rowH, SLATE_50);
      }
      canvas.line(MARGIN_X, y + rowH, MARGIN_X + CONTENT_WIDTH, y + rowH, SLATE_200, 0.5);

      canvas.text(formatDateLabel(p.paidAt), pDate, y + 6, { size: 9, color: SLATE_900 });
      canvas.text(formatPdfBDT(p.amountPoisha), pAmount, y + 6, {
        size: 9,
        bold: true,
        color: EMERALD_700,
        align: "right",
      });
      canvas.text(p.method.replace(/_/g, " "), pMethod, y + 6, {
        size: 9,
        color: SLATE_700,
        maxWidth: 105,
      });
      canvas.text(p.reference || "-", pRef, y + 6, {
        size: 9,
        color: SLATE_500,
        maxWidth: MARGIN_X + CONTENT_WIDTH - pRef - 10,
      });

      y += rowH;
    }
  }

  // Totals Footer Box
  y += 20;
  ensureSpace(80);
  const summaryX = MARGIN_X + CONTENT_WIDTH - 220;
  const summaryW = 220;
  canvas.fillRect(summaryX, y, summaryW, 66, SLATE_50);
  canvas.strokeRect(summaryX, y, summaryW, 66, SLATE_200, 0.75);

  canvas.text("Total Amount:", summaryX + 12, y + 10, { size: 9, color: SLATE_500 });
  canvas.text(formatPdfBDT(data.totalAmountPoisha), summaryX + summaryW - 12, y + 10, {
    size: 9.5,
    bold: true,
    color: SLATE_900,
    align: "right",
  });

  canvas.text("Total Paid:", summaryX + 12, y + 27, { size: 9, color: SLATE_500 });
  canvas.text(formatPdfBDT(data.paidAmountPoisha), summaryX + summaryW - 12, y + 27, {
    size: 9.5,
    bold: true,
    color: EMERALD_700,
    align: "right",
  });

  canvas.line(summaryX + 10, y + 43, summaryX + summaryW - 10, y + 43, SLATE_200, 0.75);

  if (data.creditPoisha > 0) {
    canvas.text("Overpaid Credit:", summaryX + 12, y + 48, {
      size: 10,
      bold: true,
      color: SLATE_900,
    });
    canvas.text(formatPdfBDT(data.creditPoisha), summaryX + summaryW - 12, y + 48, {
      size: 10.5,
      bold: true,
      color: BLUE_700,
      align: "right",
    });
  } else {
    canvas.text("Outstanding Due:", summaryX + 12, y + 48, {
      size: 10,
      bold: true,
      color: SLATE_900,
    });
    canvas.text(formatPdfBDT(data.outstandingPoisha), summaryX + summaryW - 12, y + 48, {
      size: 10.5,
      bold: true,
      color: RED_600,
      align: "right",
    });
  }

  // Page footers across all pages
  const totalPages = canvas.pageCount;
  for (let p = 0; p < totalPages; p++) {
    canvas.setPage(p);
    const footerY = PAGE_HEIGHT - 30;
    canvas.line(MARGIN_X, footerY - 8, MARGIN_X + CONTENT_WIDTH, footerY - 8, SLATE_200, 0.5);
    canvas.text(`${brand} - Invoice ${data.invoiceNumber}`, MARGIN_X, footerY, {
      size: 8,
      color: SLATE_500,
    });
    canvas.text(`Page ${p + 1} of ${totalPages}`, MARGIN_X + CONTENT_WIDTH, footerY, {
      size: 8,
      color: SLATE_500,
      align: "right",
    });
  }

  return canvas.build();
}
