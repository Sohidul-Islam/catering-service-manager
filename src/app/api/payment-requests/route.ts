import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireAuth } from "@/services/auth.service";
import { logActivity } from "@/services/activity.service";
import { submitPaymentVerificationRequest } from "@/services/payment-verification.service";
import { bdtToPoisha } from "@/lib/money";
import { handleApiError } from "@/lib/api-utils";
import { PaymentMethod, PaymentVerificationStatus, UserRole } from "@prisma/client";

const bulkDeleteRequestsSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(200),
});

const createRequestSchema = z.object({
  invoiceId: z.string().min(1),
  paymentType: z.enum(["FULL", "PARTIAL"]),
  method: z.nativeEnum(PaymentMethod).default(PaymentMethod.BANK_TRANSFER),
  amountBdt: z.number().positive().optional(),
  reference: z.string().max(120).optional(),
  guestNote: z.string().max(500).optional(),
  sharedInGroup: z.literal(true),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    const url = new URL(req.url);
    const statusParam = url.searchParams.get("status");
    const statusFilter =
      statusParam && statusParam in PaymentVerificationStatus
        ? (statusParam as PaymentVerificationStatus)
        : undefined;

    const requests = await prisma.paymentVerificationRequest.findMany({
      where: {
        ...(user.role === UserRole.GUEST ? { userId: user.id } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
        invoice: {
          select: {
            id: true,
            invoiceNumber: true,
            year: true,
            month: true,
            totalAmountPoisha: true,
            paidAmountPoisha: true,
            status: true,
          },
        },
        reviewedBy: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ requests });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = await req.json();
    const data = createRequestSchema.parse(body);

    const request = await submitPaymentVerificationRequest({
      invoiceId: data.invoiceId,
      userId: user.id,
      paymentType: data.paymentType,
      method: data.method,
      amountPoisha:
        data.paymentType === "PARTIAL" && data.amountBdt !== undefined
          ? bdtToPoisha(data.amountBdt)
          : undefined,
      reference: data.reference,
      guestNote: data.guestNote,
      sharedInGroup: data.sharedInGroup,
    });

    return NextResponse.json({ request }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = await req.json();
    const { ids } = bulkDeleteRequestsSchema.parse(body);

    const uniqueIds = Array.from(new Set(ids));
    const result = await prisma.paymentVerificationRequest.deleteMany({
      where: { id: { in: uniqueIds } },
    });

    await logActivity({
      actorId: admin.id,
      action: "DELETE_PAYMENT_VERIFICATION",
      entityType: "PaymentVerificationRequest",
      entityId: uniqueIds.join(","),
      newValue: JSON.stringify({
        deletedCount: result.count,
        ids: uniqueIds,
      }),
    });

    return NextResponse.json({ deletedCount: result.count });
  } catch (error) {
    return handleApiError(error);
  }
}
