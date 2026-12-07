import { prisma } from "@/lib/prisma";
import { PaymentMethod, PaymentType, PaymentVerificationStatus } from "@prisma/client";
import { logActivity } from "./activity.service";
import { PaymentServiceError, recordPayment } from "./payment.service";

export interface SubmitPaymentVerificationInput {
  invoiceId: string;
  userId: string;
  paymentType: "FULL" | "PARTIAL";
  method: PaymentMethod;
  amountPoisha?: number;
  reference?: string;
  guestNote?: string;
  sharedInGroup: boolean;
}

export async function submitPaymentVerificationRequest(
  input: SubmitPaymentVerificationInput
) {
  if (!input.sharedInGroup) {
    throw new PaymentServiceError(
      "Please share your payment screenshot in the group first and confirm the checkbox.",
      400
    );
  }

  const invoice = await prisma.invoice.findUnique({
    where: { id: input.invoiceId },
    select: {
      id: true,
      userId: true,
      invoiceNumber: true,
      totalAmountPoisha: true,
      paidAmountPoisha: true,
    },
  });

  if (!invoice || invoice.userId !== input.userId) {
    throw new PaymentServiceError("Invoice not found.", 404);
  }

  const outstandingPoisha = invoice.totalAmountPoisha - invoice.paidAmountPoisha;
  if (outstandingPoisha <= 0) {
    throw new PaymentServiceError("This invoice is already fully paid.", 409);
  }

  const existingPending = await prisma.paymentVerificationRequest.findFirst({
    where: {
      invoiceId: invoice.id,
      userId: input.userId,
      status: PaymentVerificationStatus.PENDING,
    },
    select: { id: true },
  });

  if (existingPending) {
    throw new PaymentServiceError(
      "A payment verification request is already pending for this invoice.",
      409
    );
  }

  let finalAmountPoisha = outstandingPoisha;
  if (input.paymentType === PaymentType.PARTIAL) {
    const amt = input.amountPoisha ?? 0;
    if (!Number.isInteger(amt) || amt <= 0) {
      throw new PaymentServiceError(
        "Partial payment amount must be greater than zero.",
        400
      );
    }
    if (amt > outstandingPoisha) {
      throw new PaymentServiceError(
        "Payment amount cannot exceed the remaining due balance.",
        400
      );
    }
    finalAmountPoisha = amt;
  }

  const request = await prisma.paymentVerificationRequest.create({
    data: {
      invoiceId: invoice.id,
      userId: input.userId,
      amountPoisha: finalAmountPoisha,
      paymentType: input.paymentType,
      method: input.method,
      reference: input.reference?.trim() || null,
      guestNote: input.guestNote?.trim() || null,
      sharedInGroup: true,
      status: PaymentVerificationStatus.PENDING,
    },
    include: {
      invoice: {
        select: { id: true, invoiceNumber: true, year: true, month: true },
      },
    },
  });

  await logActivity({
    actorId: input.userId,
    targetUserId: input.userId,
    action: "SUBMIT_PAYMENT_VERIFICATION",
    entityType: "PaymentVerificationRequest",
    entityId: request.id,
    newValue: JSON.stringify({
      invoiceNumber: invoice.invoiceNumber,
      paymentType: request.paymentType,
      method: request.method,
      amountPoisha: request.amountPoisha,
      reference: request.reference,
    }),
    reason: request.guestNote,
  });

  return request;
}

export interface ReviewPaymentVerificationInput {
  requestId: string;
  reviewerId: string;
  action: "APPROVE" | "REJECT";
  paymentType?: "FULL" | "PARTIAL";
  amountPoisha?: number;
  method?: PaymentMethod;
  reference?: string;
  reviewNote?: string;
}

export async function reviewPaymentVerificationRequest(
  input: ReviewPaymentVerificationInput
) {
  const existing = await prisma.paymentVerificationRequest.findUnique({
    where: { id: input.requestId },
    include: {
      invoice: { select: { id: true, invoiceNumber: true } },
    },
  });

  if (!existing) {
    throw new PaymentServiceError("Payment verification request not found.", 404);
  }

  if (existing.status !== PaymentVerificationStatus.PENDING) {
    throw new PaymentServiceError(
      `This request has already been ${existing.status.toLowerCase()}.`,
      409
    );
  }

  const trimmedNote = input.reviewNote?.trim() || null;

  if (input.action === "REJECT") {
    const rejected = await prisma.paymentVerificationRequest.update({
      where: { id: existing.id },
      data: {
        status: PaymentVerificationStatus.REJECTED,
        reviewedById: input.reviewerId,
        reviewedAt: new Date(),
        reviewNote: trimmedNote,
      },
    });

    await logActivity({
      actorId: input.reviewerId,
      targetUserId: existing.userId,
      action: "REJECT_PAYMENT_VERIFICATION",
      entityType: "PaymentVerificationRequest",
      entityId: existing.id,
      newValue: JSON.stringify({
        invoiceNumber: existing.invoice.invoiceNumber,
        amountPoisha: existing.amountPoisha,
      }),
      reason: trimmedNote,
    });

    return { request: rejected, payment: null };
  }

  const resolvedType =
    input.paymentType ??
    (existing.paymentType === PaymentType.PARTIAL
      ? PaymentType.PARTIAL
      : PaymentType.FULL);
  const resolvedMethod = input.method ?? existing.method;
  const resolvedReference =
    input.reference !== undefined
      ? input.reference.trim() || undefined
      : existing.reference ?? undefined;
  const resolvedAmount =
    resolvedType === PaymentType.PARTIAL
      ? input.amountPoisha ?? existing.amountPoisha
      : undefined;

  const result = await recordPayment({
    invoiceId: existing.invoiceId,
    recordedById: input.reviewerId,
    paymentType: resolvedType,
    method: resolvedMethod,
    amountPoisha: resolvedAmount,
    reference: resolvedReference,
    note: trimmedNote ?? existing.guestNote ?? undefined,
  });

  const approved = await prisma.paymentVerificationRequest.update({
    where: { id: existing.id },
    data: {
      status: PaymentVerificationStatus.APPROVED,
      paymentType: resolvedType,
      method: resolvedMethod,
      amountPoisha: result.payment.amountPoisha,
      reference: resolvedReference ?? existing.reference,
      reviewedById: input.reviewerId,
      reviewedAt: new Date(),
      reviewNote: trimmedNote,
      recordedPaymentId: result.payment.id,
    },
  });

  return { request: approved, payment: result.payment, invoice: result.invoice };
}
