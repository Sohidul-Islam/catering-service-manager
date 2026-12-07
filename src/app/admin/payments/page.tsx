"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock, Download, ExternalLink, Eye, Mail, Plus, RotateCcw, Search, ShieldCheck, Trash2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog, Dialog } from "@/components/ui/dialog";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { EmailPreviewData, EmailPreviewModal } from "@/components/email/EmailPreviewModal";
import { formatBDT, poishaToBdt } from "@/lib/money";
import { downloadPaymentReceiptPdf } from "@/lib/pdf-export";
import { toast } from "sonner";
import { TableSkeleton } from "@/components/ui/loading-state";
import { invalidateDashboardCache } from "@/lib/dashboard-cache";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { filterCodecs } from "@/lib/url-filters";

interface PaymentRow {
  id: string;
  amountPoisha: number;
  method: "CASH" | "BANK_TRANSFER" | "OTHER";
  paymentType: "FULL" | "PARTIAL" | "SELECTED_DATES";
  reference: string | null;
  note: string | null;
  paidAt: string;
  user: { id: string; name: string; email: string };
  invoice: { id: string; invoiceNumber: string; year: number; month: number };
  allocations: {
    id: string;
    amountPoisha: number;
    invoiceItem: {
      id: string;
      date: string;
      quantity?: number;
      unitPricePoisha?: number;
      totalAmountPoisha?: number;
    } | null;
  }[];
}

interface UnpaidInvoice {
  id: string;
  invoiceNumber: string;
  year: number;
  month: number;
  totalAmountPoisha: number;
  paidAmountPoisha: number;
  status: string;
  user: { id: string; name: string; email: string };
  items: {
    id: string;
    date: string;
    quantity: number;
    totalAmountPoisha: number;
    paidAmountPoisha: number;
    isPaid: boolean;
  }[];
}

interface VerificationRequestRow {
  id: string;
  invoiceId: string;
  amountPoisha: number;
  method: "CASH" | "BANK_TRANSFER" | "OTHER";
  paymentType: "FULL" | "PARTIAL" | "SELECTED_DATES";
  reference: string | null;
  guestNote: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reviewNote: string | null;
  createdAt: string;
  reviewedAt: string | null;
  user: { id: string; name: string; email: string };
  invoice: {
    id: string;
    invoiceNumber: string;
    year: number;
    month: number;
    totalAmountPoisha: number;
    paidAmountPoisha: number;
    status: string;
  };
  reviewedBy: { id: string; name: string } | null;
}

export default function AdminPaymentsPage() {
  const paymentsSchema = useMemo(
    () => ({
      search: filterCodecs.string(""),
      method: filterCodecs.enum(["", "CASH", "BANK_TRANSFER", "OTHER"] as const, ""),
      type: filterCodecs.enum(["", "FULL", "PARTIAL", "SELECTED_DATES"] as const, ""),
    }),
    []
  );

  const {
    filters: { search, method: methodFilter, type: typeFilter },
    setFilter,
    resetFilters,
    hasActiveFilters,
  } = useUrlFilters(paymentsSchema);

  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [invoices, setInvoices] = useState<UnpaidInvoice[]>([]);
  const [verificationRequests, setVerificationRequests] = useState<VerificationRequestRow[]>([]);
  const [paymentGroupUrl, setPaymentGroupUrl] = useState<string | null>(null);
  const [brandName, setBrandName] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);

  // Verify guest payment modal state
  const [verifyTarget, setVerifyTarget] = useState<VerificationRequestRow | null>(null);
  const [verifyType, setVerifyType] = useState<"FULL" | "PARTIAL">("FULL");
  const [verifyMethod, setVerifyMethod] = useState<"CASH" | "BANK_TRANSFER" | "OTHER">("BANK_TRANSFER");
  const [verifyAmountBdt, setVerifyAmountBdt] = useState("");
  const [verifyReference, setVerifyReference] = useState("");
  const [verifyNote, setVerifyNote] = useState("");
  const [verifying, setVerifying] = useState(false);

  // Payment form
  const [selectedInvoiceId, setSelectedInvoiceId] = useState("");
  const [paymentType, setPaymentType] = useState<"FULL" | "PARTIAL" | "SELECTED_DATES">("FULL");
  const [method, setMethod] = useState<"CASH" | "BANK_TRANSFER" | "OTHER">("CASH");
  const [amountBdt, setAmountBdt] = useState("");
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Payment confirmation email preview
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [sendingEmail, setSendingEmail] = useState(false);
  const [previewData, setPreviewData] = useState<EmailPreviewData | null>(null);
  const [emailPaymentId, setEmailPaymentId] = useState<string | null>(null);

  // Void payment state
  const [deleteTarget, setDeleteTarget] = useState<PaymentRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Bulk delete payment history & verification requests
  const [selectedPaymentIds, setSelectedPaymentIds] = useState<string[]>([]);
  const [bulkDeletePaymentsOpen, setBulkDeletePaymentsOpen] = useState(false);
  const [bulkDeletingPayments, setBulkDeletingPayments] = useState(false);

  const [selectedRequestIds, setSelectedRequestIds] = useState<string[]>([]);
  const [deleteRequestTarget, setDeleteRequestTarget] = useState<VerificationRequestRow | null>(null);
  const [bulkDeleteRequestsOpen, setBulkDeleteRequestsOpen] = useState(false);
  const [bulkDeletingRequests, setBulkDeletingRequests] = useState(false);
  const [receiptTarget, setReceiptTarget] = useState<PaymentRow | null>(null);

  async function openReceiptPreview(paymentId: string) {
    setEmailPaymentId(paymentId);
    setPreviewOpen(true);
    setPreviewLoading(true);
    try {
      const res = await fetch("/api/emails/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailType: "PAYMENT_CONFIRMATION", paymentId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Preview failed");
      setPreviewData(json.preview);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Preview failed");
      setPreviewOpen(false);
    } finally {
      setPreviewLoading(false);
    }
  }

  async function handleSendReceipt() {
    if (!emailPaymentId) return;
    setSendingEmail(true);
    try {
      const res = await fetch("/api/emails/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ emailType: "PAYMENT_CONFIRMATION", paymentId: emailPaymentId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Send failed");
      toast.success("Payment confirmation email sent");
      setPreviewOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Email send failed");
    } finally {
      setSendingEmail(false);
    }
  }

  async function loadData() {
    setLoading(true);
    try {
      const [payRes, invRes, reqRes, setRes] = await Promise.all([
        fetch("/api/payments"),
        fetch("/api/invoices"),
        fetch("/api/payment-requests"),
        fetch("/api/settings"),
      ]);
      const payJson = await payRes.json();
      const invJson = await invRes.json();
      if (!payRes.ok) throw new Error(payJson.error || "Failed to load payments");
      if (!invRes.ok) throw new Error(invJson.error || "Failed to load invoices");

      setPayments(payJson.payments);
      if (reqRes.ok) {
        const reqJson = await reqRes.json();
        setVerificationRequests(reqJson.requests ?? []);
      }
      if (setRes.ok) {
        const setJson = await setRes.json();
        setPaymentGroupUrl(setJson.settings?.paymentGroupUrl ?? null);
        setBrandName(setJson.settings?.organizationName ?? "");
      }
      const openInvoices = (invJson.invoices as UnpaidInvoice[]).filter(
        (i) => i.totalAmountPoisha - i.paidAmountPoisha > 0
      );
      setInvoices(openInvoices);
      setSelectedInvoiceId((prev) => {
        if (openInvoices.length === 0) return "";
        if (prev && openInvoices.some((i) => i.id === prev)) return prev;
        return openInvoices[0].id;
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load data");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  const currentInvoice = invoices.find((i) => i.id === selectedInvoiceId) ?? null;
  const outstandingPoisha = currentInvoice
    ? Math.max(0, currentInvoice.totalAmountPoisha - currentInvoice.paidAmountPoisha)
    : 0;

  const unpaidItems = (currentInvoice?.items ?? []).filter(
    (item) => item.totalAmountPoisha - item.paidAmountPoisha > 0
  );

  const selectedDatesTotalPoisha = unpaidItems
    .filter((i) => selectedItemIds.includes(i.id))
    .reduce((s, i) => s + (i.totalAmountPoisha - i.paidAmountPoisha), 0);

  function toggleItem(id: string) {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!currentInvoice) return;
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        invoiceId: currentInvoice.id,
        paymentType,
        method,
        reference: reference.trim() || undefined,
        note: note.trim() || undefined,
      };
      if (paymentType === "PARTIAL") {
        payload.amountBdt = Number(amountBdt);
      } else if (paymentType === "SELECTED_DATES") {
        payload.invoiceItemIds = selectedItemIds;
      }

      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to record payment");

      toast.success("Payment recorded & allocated");
      setModalOpen(false);
      setAmountBdt("");
      setSelectedItemIds([]);
      setReference("");
      setNote("");
      invalidateDashboardCache();
      loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to record payment");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeletePayment() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/payments/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to void payment");
      toast.success("Payment voided and invoice balance updated");
      setDeleteTarget(null);
      invalidateDashboardCache();
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to void payment");
    } finally {
      setDeleting(false);
    }
  }

  function openVerifyModal(reqRow: VerificationRequestRow) {
    setVerifyTarget(reqRow);
    setVerifyType(reqRow.paymentType === "PARTIAL" ? "PARTIAL" : "FULL");
    setVerifyMethod(reqRow.method);
    setVerifyAmountBdt(poishaToBdt(reqRow.amountPoisha).toFixed(2));
    setVerifyReference(reqRow.reference ?? "");
    setVerifyNote("");
  }

  async function handleReviewRequest(action: "APPROVE" | "REJECT") {
    if (!verifyTarget) return;
    setVerifying(true);
    try {
      const payload: Record<string, unknown> = {
        action,
        reviewNote: verifyNote.trim() || undefined,
      };
      if (action === "APPROVE") {
        payload.paymentType = verifyType;
        payload.method = verifyMethod;
        payload.reference = verifyReference.trim() || undefined;
        if (verifyType === "PARTIAL") {
          payload.amountBdt = Number(verifyAmountBdt);
        }
      }

      const res = await fetch(`/api/payment-requests/${verifyTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Review action failed");

      toast.success(
        action === "APPROVE"
          ? "Payment approved and recorded on invoice."
          : "Payment verification request rejected."
      );
      setVerifyTarget(null);
      invalidateDashboardCache();
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Review failed");
    } finally {
      setVerifying(false);
    }
  }

  const pendingRequestCount = useMemo(
    () => verificationRequests.filter((r) => r.status === "PENDING").length,
    [verificationRequests]
  );

  function togglePaymentSelect(id: string) {
    setSelectedPaymentIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleAllFilteredPayments(filtered: PaymentRow[]) {
    const visibleIds = filtered.map((p) => p.id);
    const allSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedPaymentIds.includes(id));
    if (allSelected) {
      setSelectedPaymentIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedPaymentIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  }

  function toggleRequestSelect(id: string) {
    setSelectedRequestIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function toggleAllRequests() {
    const allIds = verificationRequests.map((r) => r.id);
    const allSelected =
      allIds.length > 0 && allIds.every((id) => selectedRequestIds.includes(id));
    setSelectedRequestIds(allSelected ? [] : allIds);
  }

  async function handleBulkDeletePayments() {
    if (selectedPaymentIds.length === 0) return;
    setBulkDeletingPayments(true);
    try {
      const res = await fetch("/api/payments", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: selectedPaymentIds }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to delete selected payments");
      toast.success(`Deleted ${json.deletedCount} payment(s) and updated invoice balances`);
      setSelectedPaymentIds([]);
      setBulkDeletePaymentsOpen(false);
      invalidateDashboardCache();
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete selected payments");
    } finally {
      setBulkDeletingPayments(false);
    }
  }

  async function handleDeleteRequests(ids: string[]) {
    if (ids.length === 0) return;
    setBulkDeletingRequests(true);
    try {
      const res = await fetch("/api/payment-requests", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to delete verification requests");
      toast.success(`Deleted ${json.deletedCount} verification request(s)`);
      setSelectedRequestIds((prev) => prev.filter((id) => !ids.includes(id)));
      setDeleteRequestTarget(null);
      setBulkDeleteRequestsOpen(false);
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete verification requests");
    } finally {
      setBulkDeletingRequests(false);
    }
  }

  const filteredPayments = useMemo(() => {
    const q = search.trim().toLowerCase();
    return payments.filter((p) => {
      if (methodFilter && p.method !== methodFilter) return false;
      if (typeFilter && p.paymentType !== typeFilter) return false;
      if (q) {
        const matches =
          p.user.name.toLowerCase().includes(q) ||
          p.user.email.toLowerCase().includes(q) ||
          p.invoice.invoiceNumber.toLowerCase().includes(q) ||
          (p.reference?.toLowerCase().includes(q) ?? false);
        if (!matches) return false;
      }
      return true;
    });
  }, [payments, search, methodFilter, typeFilter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Payments & Allocations</h2>
          <p className="text-sm text-slate-500">
            Supports full monthly payments, partial payments, and selected-date payments.
          </p>
        </div>
        <Button onClick={() => setModalOpen(true)} disabled={invoices.length === 0}>
          <Plus className="h-4 w-4" /> Record Payment
        </Button>
      </div>

      {/* Guest Payment Verification Requests */}
      <Card>
        <CardHeader className="flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <CardTitle>Guest Payment Verifications</CardTitle>
              {pendingRequestCount > 0 && (
                <Badge variant="warning" className="gap-1">
                  <Clock className="h-3 w-3" /> {pendingRequestCount} Pending
                </Badge>
              )}
            </div>
            <CardDescription>
              Check the group screenshot and your cash-in, then approve as Full or Partial payment
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {selectedRequestIds.length > 0 && (
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setBulkDeleteRequestsOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete Selected ({selectedRequestIds.length})
              </Button>
            )}
            {paymentGroupUrl && (
              <a
                href={paymentGroupUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 transition-colors"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Open Payment Group
              </a>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <TableSkeleton rows={3} label="Loading payment verifications..." />
          ) : verificationRequests.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">
              No guest payment verification requests yet.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all verification requests"
                      checked={
                        verificationRequests.length > 0 &&
                        verificationRequests.every((r) => selectedRequestIds.includes(r.id))
                      }
                      onChange={toggleAllRequests}
                      className="h-4 w-4 rounded border-slate-300 cursor-pointer"
                    />
                  </TableHead>
                  <TableHead>Submitted</TableHead>
                  <TableHead>Guest</TableHead>
                  <TableHead>Invoice</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>Reference / Note</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Claimed</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {verificationRequests.map((reqRow) => (
                  <TableRow key={reqRow.id}>
                    <TableCell>
                      <input
                        type="checkbox"
                        aria-label={`Select verification request for ${reqRow.invoice.invoiceNumber}`}
                        checked={selectedRequestIds.includes(reqRow.id)}
                        onChange={() => toggleRequestSelect(reqRow.id)}
                        className="h-4 w-4 rounded border-slate-300 cursor-pointer"
                      />
                    </TableCell>
                    <TableCell className="text-xs">
                      {new Date(reqRow.createdAt).toLocaleDateString()}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/admin/guests/${reqRow.user.id}`}
                        className="font-medium text-slate-900 hover:text-blue-600 hover:underline"
                      >
                        {reqRow.user.name}
                      </Link>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{reqRow.invoice.invoiceNumber}</TableCell>
                    <TableCell>
                      <Badge variant="info">{reqRow.paymentType.replace("_", " ")}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">{reqRow.method.replace("_", " ")}</TableCell>
                    <TableCell className="text-xs text-slate-600 max-w-xs">
                      <div>{reqRow.reference || "—"}</div>
                      {reqRow.guestNote && (
                        <div className="text-[11px] text-slate-500 truncate">{reqRow.guestNote}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          reqRow.status === "APPROVED"
                            ? "success"
                            : reqRow.status === "REJECTED"
                            ? "danger"
                            : "warning"
                        }
                      >
                        {reqRow.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-bold text-slate-900">
                      {formatBDT(reqRow.amountPoisha)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {reqRow.status === "PENDING" ? (
                          <Button size="sm" onClick={() => openVerifyModal(reqRow)}>
                            <ShieldCheck className="h-3.5 w-3.5" /> Verify
                          </Button>
                        ) : (
                          <span className="text-xs text-slate-400 mr-1">
                            {reqRow.reviewedBy?.name || "Reviewed"}
                          </span>
                        )}
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200"
                          title="Delete Verification Request"
                          onClick={() => setDeleteRequestTarget(reqRow)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <CardTitle>
              Payment History ({filteredPayments.length}
              {filteredPayments.length !== payments.length ? ` of ${payments.length}` : ""})
            </CardTitle>
            <CardDescription>Complete audit trail of all received payments and date allocations</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {selectedPaymentIds.length > 0 && (
              <Button
                size="sm"
                variant="destructive"
                onClick={() => setBulkDeletePaymentsOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete Selected ({selectedPaymentIds.length})
              </Button>
            )}
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={search}
                onChange={(e) => setFilter("search", e.target.value)}
                placeholder="Search guest, invoice, ref..."
                className="pl-8 w-52 h-9 text-xs"
              />
            </div>
            <Select
              className="w-36 h-9 text-xs"
              value={methodFilter}
              onChange={(e) =>
                setFilter("method", e.target.value as "" | "CASH" | "BANK_TRANSFER" | "OTHER")
              }
            >
              <option value="">All Methods</option>
              <option value="CASH">Cash</option>
              <option value="BANK_TRANSFER">Bank Transfer</option>
              <option value="OTHER">Other</option>
            </Select>
            <Select
              className="w-36 h-9 text-xs"
              value={typeFilter}
              onChange={(e) =>
                setFilter("type", e.target.value as "" | "FULL" | "PARTIAL" | "SELECTED_DATES")
              }
            >
              <option value="">All Types</option>
              <option value="FULL">Full</option>
              <option value="PARTIAL">Partial</option>
              <option value="SELECTED_DATES">Selected Dates</option>
            </Select>
            {hasActiveFilters && (
              <Button size="sm" variant="ghost" onClick={resetFilters}>
                <RotateCcw className="h-3.5 w-3.5" /> Reset
              </Button>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <TableSkeleton rows={5} label="Loading payments..." />
          ) : filteredPayments.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              {payments.length === 0
                ? "No payments recorded yet."
                : "No payments match your filters."}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all visible payments"
                      checked={
                        filteredPayments.length > 0 &&
                        filteredPayments.every((p) => selectedPaymentIds.includes(p.id))
                      }
                      onChange={() => toggleAllFilteredPayments(filteredPayments)}
                      className="h-4 w-4 rounded border-slate-300 cursor-pointer"
                    />
                  </TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Guest</TableHead>
                  <TableHead>Invoice</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPayments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <input
                        type="checkbox"
                        aria-label={`Select payment for ${p.invoice.invoiceNumber}`}
                        checked={selectedPaymentIds.includes(p.id)}
                        onChange={() => togglePaymentSelect(p.id)}
                        className="h-4 w-4 rounded border-slate-300 cursor-pointer"
                      />
                    </TableCell>
                    <TableCell className="text-xs">
                      {new Date(p.paidAt).toLocaleDateString()}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/admin/guests/${p.user.id}`}
                        className="font-medium text-slate-900 hover:text-blue-600 hover:underline"
                      >
                        {p.user.name}
                      </Link>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{p.invoice.invoiceNumber}</TableCell>
                    <TableCell>
                      <Badge variant="info">{p.paymentType.replace("_", " ")}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">{p.method.replace("_", " ")}</TableCell>
                    <TableCell className="text-right font-bold text-emerald-700">
                      {formatBDT(p.amountPoisha)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setReceiptTarget(p)}
                        >
                          <Eye className="h-3.5 w-3.5" /> View Receipt
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openReceiptPreview(p.id)}
                        >
                          <Mail className="h-3.5 w-3.5" /> Send Receipt
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-red-600 hover:text-red-700 hover:bg-red-50 border-red-200"
                          title="Void Payment"
                          onClick={() => setDeleteTarget(p)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Record Payment Modal */}
      <Dialog
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Record Payment"
        description="Select an unpaid or partially paid invoice and choose how to allocate the payment."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleRecordPayment} className="space-y-4">
          <div>
            <Label htmlFor="p-invoice">Invoice</Label>
            <Select
              id="p-invoice"
              value={selectedInvoiceId}
              onChange={(e) => {
                setSelectedInvoiceId(e.target.value);
                setSelectedItemIds([]);
              }}
              className="mt-1"
            >
              {invoices.map((inv) => (
                <option key={inv.id} value={inv.id}>
                  {inv.invoiceNumber} — {inv.user.name} (Due:{" "}
                  {formatBDT(inv.totalAmountPoisha - inv.paidAmountPoisha)})
                </option>
              ))}
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="p-type">Payment Mode</Label>
              <Select
                id="p-type"
                value={paymentType}
                onChange={(e) =>
                  setPaymentType(e.target.value as "FULL" | "PARTIAL" | "SELECTED_DATES")
                }
                className="mt-1"
              >
                <option value="FULL">Full Payment ({formatBDT(outstandingPoisha)})</option>
                <option value="PARTIAL">Partial Amount</option>
                <option value="SELECTED_DATES">Selected Meal Dates</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="p-method">Payment Method</Label>
              <Select
                id="p-method"
                value={method}
                onChange={(e) =>
                  setMethod(e.target.value as "CASH" | "BANK_TRANSFER" | "OTHER")
                }
                className="mt-1"
              >
                <option value="CASH">Cash</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="OTHER">Other</option>
              </Select>
            </div>
          </div>

          {paymentType === "PARTIAL" && (
            <div>
              <Label htmlFor="p-amount">
                Amount (BDT) • Max {poishaToBdt(outstandingPoisha).toFixed(2)}
              </Label>
              <Input
                id="p-amount"
                type="number"
                step="0.01"
                min="0.01"
                max={poishaToBdt(outstandingPoisha)}
                required
                value={amountBdt}
                onChange={(e) => setAmountBdt(e.target.value)}
                className="mt-1"
              />
            </div>
          )}

          {paymentType === "SELECTED_DATES" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Select Unpaid Meal Dates</Label>
                <span className="text-xs font-semibold text-blue-700">
                  Selected Total: {formatBDT(selectedDatesTotalPoisha)}
                </span>
              </div>
              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                {unpaidItems.length === 0 ? (
                  <p className="p-3 text-xs text-slate-500">No unpaid individual dates remaining.</p>
                ) : (
                  unpaidItems.map((item) => {
                    const rem = item.totalAmountPoisha - item.paidAmountPoisha;
                    const checked = selectedItemIds.includes(item.id);
                    return (
                      <label
                        key={item.id}
                        className="flex items-center justify-between px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleItem(item.id)}
                          />
                          <span className="font-medium text-slate-900">{item.date}</span>
                          <span className="text-slate-500">({item.quantity} meal)</span>
                        </span>
                        <span className="font-semibold text-slate-800">{formatBDT(rem)}</span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="p-ref">Reference (optional)</Label>
              <Input
                id="p-ref"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="TXN ID / Receipt #"
                className="mt-1"
              />
            </div>
            <div>
              <Label htmlFor="p-note">Note (optional)</Label>
              <Textarea
                id="p-note"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="mt-1 min-h-[38px]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? "Recording..." : "Confirm Payment"}
            </Button>
          </div>
        </form>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDeletePayment}
        title="Void Payment"
        description={
          deleteTarget
            ? `Void payment of ${formatBDT(deleteTarget.amountPoisha)} for ${deleteTarget.user.name} on invoice ${deleteTarget.invoice.invoiceNumber}? This will reverse item allocations and recalculate the invoice balance.`
            : ""
        }
        confirmLabel="Void Payment"
        variant="destructive"
        loading={deleting}
      />

      <ConfirmDialog
        open={bulkDeletePaymentsOpen}
        onClose={() => setBulkDeletePaymentsOpen(false)}
        onConfirm={handleBulkDeletePayments}
        title={`Delete ${selectedPaymentIds.length} Selected Payment(s)`}
        description={`Permanently delete ${selectedPaymentIds.length} selected payment record(s)? Item allocations will be reversed and parent invoice balances will be recalculated.`}
        confirmLabel="Delete Selected"
        variant="destructive"
        loading={bulkDeletingPayments}
      />

      <ConfirmDialog
        open={Boolean(deleteRequestTarget)}
        onClose={() => setDeleteRequestTarget(null)}
        onConfirm={() => deleteRequestTarget && handleDeleteRequests([deleteRequestTarget.id])}
        title="Delete Verification Request"
        description={
          deleteRequestTarget
            ? `Delete payment verification request for ${deleteRequestTarget.user.name} (${deleteRequestTarget.invoice.invoiceNumber})? Note: If this request was already approved, any recorded payment remains in Payment History unless deleted there.`
            : ""
        }
        confirmLabel="Delete Request"
        variant="destructive"
        loading={bulkDeletingRequests}
      />

      <ConfirmDialog
        open={bulkDeleteRequestsOpen}
        onClose={() => setBulkDeleteRequestsOpen(false)}
        onConfirm={() => handleDeleteRequests(selectedRequestIds)}
        title={`Delete ${selectedRequestIds.length} Verification Request(s)`}
        description={`Delete ${selectedRequestIds.length} selected verification request(s)? Approved payment records in Payment History are untouched unless deleted separately.`}
        confirmLabel="Delete Selected"
        variant="destructive"
        loading={bulkDeletingRequests}
      />

      <EmailPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        preview={previewData}
        loading={previewLoading}
        sending={sendingEmail}
        onConfirmSend={handleSendReceipt}
      />

      {/* Verify Guest Payment Dialog */}
      <Dialog
        open={Boolean(verifyTarget)}
        onClose={() => setVerifyTarget(null)}
        title={
          verifyTarget
            ? `Verify Payment — ${verifyTarget.invoice.invoiceNumber}`
            : ""
        }
        description="Check the screenshot in your group and confirm cash-in before recording as Full or Partial payment."
        maxWidthClass="max-w-lg"
      >
        {verifyTarget && (() => {
          const invoiceDuePoisha = Math.max(
            0,
            verifyTarget.invoice.totalAmountPoisha - verifyTarget.invoice.paidAmountPoisha
          );
          return (
            <div className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">
                    Guest: {verifyTarget.user.name} ({verifyTarget.user.email})
                  </span>
                  {paymentGroupUrl && (
                    <a
                      href={paymentGroupUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" /> Check Group Screenshot
                    </a>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2 text-slate-600">
                  <div>Invoice Due: <strong className="text-slate-900">{formatBDT(invoiceDuePoisha)}</strong></div>
                  <div>Guest Claimed: <strong className="text-slate-900">{formatBDT(verifyTarget.amountPoisha)}</strong></div>
                </div>
                {verifyTarget.guestNote && (
                  <p className="text-slate-700 bg-white rounded border border-slate-200 p-2">
                    Guest Note: {verifyTarget.guestNote}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="vp-type">Record As</Label>
                  <Select
                    id="vp-type"
                    value={verifyType}
                    onChange={(e) => {
                      const val = e.target.value as "FULL" | "PARTIAL";
                      setVerifyType(val);
                      if (val === "FULL") {
                        setVerifyAmountBdt(poishaToBdt(invoiceDuePoisha).toFixed(2));
                      }
                    }}
                    className="mt-1"
                  >
                    <option value="FULL">Full Payment ({formatBDT(invoiceDuePoisha)})</option>
                    <option value="PARTIAL">Partial Payment</option>
                  </Select>
                </div>

                <div>
                  <Label htmlFor="vp-method">Confirmed Method</Label>
                  <Select
                    id="vp-method"
                    value={verifyMethod}
                    onChange={(e) =>
                      setVerifyMethod(e.target.value as "CASH" | "BANK_TRANSFER" | "OTHER")
                    }
                    className="mt-1"
                  >
                    <option value="BANK_TRANSFER">Bank / Mobile Transfer</option>
                    <option value="CASH">Cash</option>
                    <option value="OTHER">Other</option>
                  </Select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="vp-amount">
                    Verified Amount (BDT)
                  </Label>
                  <Input
                    id="vp-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    max={poishaToBdt(invoiceDuePoisha)}
                    required
                    readOnly={verifyType === "FULL"}
                    value={verifyAmountBdt}
                    onChange={(e) => setVerifyAmountBdt(e.target.value)}
                    className={`mt-1 ${verifyType === "FULL" ? "bg-slate-50 text-slate-600" : ""}`}
                  />
                </div>
                <div>
                  <Label htmlFor="vp-ref">Reference / TXN ID</Label>
                  <Input
                    id="vp-ref"
                    value={verifyReference}
                    onChange={(e) => setVerifyReference(e.target.value)}
                    placeholder="TXN ID / Receipt #"
                    className="mt-1"
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="vp-note">Message to Guest / Note</Label>
                <Textarea
                  id="vp-note"
                  rows={2}
                  value={verifyNote}
                  onChange={(e) => setVerifyNote(e.target.value)}
                  placeholder="e.g. Verified bKash cash-in and approved."
                  className="mt-1"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setVerifyTarget(null)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="text-red-600 border-red-200 hover:bg-red-50"
                  disabled={verifying}
                  onClick={() => handleReviewRequest("REJECT")}
                >
                  <XCircle className="h-4 w-4" /> Reject
                </Button>
                <Button
                  type="button"
                  disabled={verifying}
                  onClick={() => handleReviewRequest("APPROVE")}
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {verifying ? "Processing..." : "Approve & Record Payment"}
                </Button>
              </div>
            </div>
          );
        })()}
      </Dialog>

      {/* View Payment Receipt Dialog */}
      <Dialog
        open={Boolean(receiptTarget)}
        onClose={() => setReceiptTarget(null)}
        title={receiptTarget ? `Payment Receipt — ${receiptTarget.invoice.invoiceNumber}` : ""}
        description={
          receiptTarget
            ? `${receiptTarget.user.name} (${receiptTarget.user.email}) • Paid on ${new Date(
                receiptTarget.paidAt
              ).toLocaleDateString()}`
            : ""
        }
        maxWidthClass="max-w-2xl"
      >
        {receiptTarget && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-lg bg-slate-50 p-3 border border-slate-200 text-xs">
              <div>
                <p className="text-slate-500">Total Paid</p>
                <p className="font-bold text-sm text-emerald-700">
                  {formatBDT(receiptTarget.amountPoisha)}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Type</p>
                <p className="font-semibold text-slate-900">
                  {receiptTarget.paymentType.replace("_", " ")}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Method</p>
                <p className="font-semibold text-slate-900">
                  {receiptTarget.method.replace("_", " ")}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Reference</p>
                <p className="font-semibold text-slate-900">{receiptTarget.reference || "—"}</p>
              </div>
            </div>

            {receiptTarget.note && (
              <p className="text-xs text-slate-700 bg-blue-50/70 border border-blue-100 rounded-md p-2.5">
                <strong>Note:</strong> {receiptTarget.note}
              </p>
            )}

            <div>
              <p className="text-xs font-semibold text-slate-700 mb-2">
                Paid Meal Dates &amp; Price Breakdown
              </p>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Meal Date</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Meal Price</TableHead>
                    <TableHead className="text-right">Paid Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {receiptTarget.allocations.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={3} className="text-xs text-slate-600">
                        General Invoice Balance
                      </TableCell>
                      <TableCell className="text-right font-semibold text-emerald-700">
                        {formatBDT(receiptTarget.amountPoisha)}
                      </TableCell>
                    </TableRow>
                  ) : (
                    receiptTarget.allocations.map((alloc) => (
                      <TableRow key={alloc.id}>
                        <TableCell className="text-xs font-medium text-slate-900">
                          {alloc.invoiceItem?.date || "Invoice Balance"}
                        </TableCell>
                        <TableCell className="text-right text-xs">
                          {alloc.invoiceItem?.quantity ?? "—"}
                        </TableCell>
                        <TableCell className="text-right text-xs">
                          {alloc.invoiceItem?.unitPricePoisha !== undefined
                            ? formatBDT(alloc.invoiceItem.unitPricePoisha)
                            : "—"}
                        </TableCell>
                        <TableCell className="text-right font-semibold text-emerald-700">
                          {formatBDT(alloc.amountPoisha)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
              <Button variant="outline" onClick={() => setReceiptTarget(null)}>
                Close
              </Button>
              <Button
                onClick={() => {
                  const ok = downloadPaymentReceiptPdf({
                    brandName,
                    invoiceNumber: receiptTarget.invoice.invoiceNumber,
                    paidAt: receiptTarget.paidAt,
                    guestName: receiptTarget.user.name,
                    guestEmail: receiptTarget.user.email,
                    amountPoisha: receiptTarget.amountPoisha,
                    paymentType: receiptTarget.paymentType,
                    method: receiptTarget.method,
                    reference: receiptTarget.reference,
                    note: receiptTarget.note,
                    allocations: receiptTarget.allocations,
                  });
                  if (!ok) {
                    toast.error("Please allow pop-ups in your browser to download the PDF.");
                  }
                }}
              >
                <Download className="h-4 w-4" /> Download PDF
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
