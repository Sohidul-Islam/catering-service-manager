-- AlterTable
ALTER TABLE "OrganizationSettings" ADD COLUMN "paymentGroupUrl" TEXT;
ALTER TABLE "OrganizationSettings" ADD COLUMN "paymentInstructions" TEXT;

-- CreateTable
CREATE TABLE "PaymentVerificationRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "amountPoisha" INTEGER NOT NULL,
    "paymentType" TEXT NOT NULL DEFAULT 'FULL',
    "method" TEXT NOT NULL DEFAULT 'BANK_TRANSFER',
    "reference" TEXT,
    "guestNote" TEXT,
    "sharedInGroup" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reviewedById" TEXT,
    "reviewedAt" DATETIME,
    "reviewNote" TEXT,
    "recordedPaymentId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PaymentVerificationRequest_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PaymentVerificationRequest_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PaymentVerificationRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PaymentVerificationRequest_recordedPaymentId_fkey" FOREIGN KEY ("recordedPaymentId") REFERENCES "Payment" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentVerificationRequest_recordedPaymentId_key" ON "PaymentVerificationRequest"("recordedPaymentId");

-- CreateIndex
CREATE INDEX "PaymentVerificationRequest_status_idx" ON "PaymentVerificationRequest"("status");

-- CreateIndex
CREATE INDEX "PaymentVerificationRequest_invoiceId_idx" ON "PaymentVerificationRequest"("invoiceId");

-- CreateIndex
CREATE INDEX "PaymentVerificationRequest_userId_idx" ON "PaymentVerificationRequest"("userId");
