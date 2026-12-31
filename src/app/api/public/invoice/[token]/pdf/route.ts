import { NextRequest, NextResponse } from "next/server";
import { getPublicInvoiceByToken } from "@/services/public-invoice.service";
import { generateInvoicePdfBuffer } from "@/lib/invoice-pdf-buffer";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  if (!token || token.length < 8) {
    return NextResponse.json({ error: "Invalid invoice link" }, { status: 400 });
  }

  const invoice = await getPublicInvoiceByToken(token);
  if (!invoice) {
    return NextResponse.json(
      { error: "Invoice not found or link has been revoked" },
      { status: 404 }
    );
  }

  const pdfBuffer = generateInvoicePdfBuffer(invoice);
  const safeInvoiceNo = invoice.invoiceNumber.replace(/[^A-Za-z0-9._-]/g, "_");

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="Invoice-${safeInvoiceNo}.pdf"`,
      "Content-Length": String(pdfBuffer.byteLength),
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
