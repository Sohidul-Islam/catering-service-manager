import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/services/auth.service";
import { deletePayment } from "@/services/payment.service";
import { handleApiError } from "@/lib/api-utils";

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin();
    const { id } = await context.params;

    const deleted = await deletePayment(id, admin.id);
    if (!deleted) {
      return NextResponse.json({ error: "Payment not found" }, { status: 404 });
    }

    return NextResponse.json({
      deleted: true,
      paymentId: deleted.id,
      invoiceNumber: deleted.invoiceNumber,
      invoice: deleted.invoice,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
