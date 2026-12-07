import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/services/auth.service";
import { reviewPaymentVerificationRequest } from "@/services/payment-verification.service";
import { bdtToPoisha } from "@/lib/money";
import { handleApiError } from "@/lib/api-utils";
import { PaymentMethod } from "@prisma/client";

const reviewSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
  paymentType: z.enum(["FULL", "PARTIAL"]).optional(),
  amountBdt: z.number().positive().optional(),
  method: z.nativeEnum(PaymentMethod).optional(),
  reference: z.string().max(120).optional(),
  reviewNote: z.string().max(500).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin();
    const { id } = await context.params;
    const body = await req.json();
    const data = reviewSchema.parse(body);

    const result = await reviewPaymentVerificationRequest({
      requestId: id,
      reviewerId: admin.id,
      action: data.action,
      paymentType: data.paymentType,
      amountPoisha:
        data.paymentType === "PARTIAL" && data.amountBdt !== undefined
          ? bdtToPoisha(data.amountBdt)
          : undefined,
      method: data.method,
      reference: data.reference,
      reviewNote: data.reviewNote,
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
