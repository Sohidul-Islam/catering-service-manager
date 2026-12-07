"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock, Download, ExternalLink, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Input, Label, Select, Textarea } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TablePagination,
  TableRow,
} from "@/components/ui/table";
import { formatBDT, poishaToBdt } from "@/lib/money";
import { downloadInvoicePdf } from "@/lib/pdf-export";
import { TableSkeleton } from "@/components/ui/loading-state";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { filterCodecs } from "@/lib/url-filters";
import { toast } from "sonner";

interface GuestInvoice {
  id: string;
  invoiceNumber: string;
  year: number;
  month: number;
  totalMeals: number;
  totalAmountPoisha: number;
  paidAmountPoisha: number;
  status: "UNPAID" | "PARTIALLY_PAID" | "PAID";
  items: {
    id: string;
    date: string;
    quantity: number;
    unitPricePoisha: number;
    totalAmountPoisha: number;
    isPaid: boolean;
  }[];
}

interface PaymentRequestSummary {
  id: string;
  invoiceId: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  amountPoisha: number;
  paymentType: "FULL" | "PARTIAL" | "SELECTED_DATES";
  reviewNote: string | null;
}

interface PaymentSettings {
  organizationName?: string | null;
  paymentGroupUrl: string | null;
  paymentInstructions: string | null;
}

const PAGE_SIZE = 20;

export default function GuestInvoicesPage() {
  const invoicesSchema = useMemo(
    () => ({
      page: filterCodecs.int(1, { min: 1 }),
    }),
    []
  );

  const {
    filters: { page },
    setFilter,
  } = useUrlFilters(invoicesSchema, { resetKeysOnFilterChange: ["page"] });

  const [invoices, setInvoices] = useState<GuestInvoice[]>([]);
  const [total, setTotal] = useState(0);
  const [selected, setSelected] = useState<GuestInvoice | null>(null);
  const [loading, setLoading] = useState(true);

  const [paymentRequests, setPaymentRequests] = useState<PaymentRequestSummary[]>([]);
  const [guestInfo, setGuestInfo] = useState<{ name: string; email: string } | null>(null);
  const [paymentSettings, setPaymentSettings] = useState<PaymentSettings>({
    organizationName: null,
    paymentGroupUrl: null,
    paymentInstructions: null,
  });

  // Confirm Payment modal state
  const [payInvoice, setPayInvoice] = useState<GuestInvoice | null>(null);
  const [paymentType, setPaymentType] = useState<"FULL" | "PARTIAL">("FULL");
  const [method, setMethod] = useState<"CASH" | "BANK_TRANSFER" | "OTHER">("BANK_TRANSFER");
  const [amountBdt, setAmountBdt] = useState("");
  const [reference, setReference] = useState("");
  const [guestNote, setGuestNote] = useState("");
  const [sharedInGroup, setSharedInGroup] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadPaymentMeta = useCallback(async () => {
    try {
      const [reqRes, setRes, meRes] = await Promise.all([
        fetch("/api/payment-requests"),
        fetch("/api/settings"),
        fetch("/api/auth/me"),
      ]);
      if (reqRes.ok) {
        const reqJson = await reqRes.json();
        setPaymentRequests(reqJson.requests ?? []);
      }
      if (setRes.ok) {
        const setJson = await setRes.json();
        setPaymentSettings({
          organizationName: setJson.settings?.organizationName ?? null,
          paymentGroupUrl: setJson.settings?.paymentGroupUrl ?? null,
          paymentInstructions: setJson.settings?.paymentInstructions ?? null,
        });
      }
      if (meRes.ok) {
        const meJson = await meRes.json();
        if (meJson.user) {
          setGuestInfo({ name: meJson.user.name, email: meJson.user.email });
        }
      }
    } catch {
      // Ignore secondary metadata failures
    }
  }, []);

  useEffect(() => {
    loadPaymentMeta();
  }, [loadPaymentMeta]);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    fetch(`/api/invoices?page=${page}&pageSize=${PAGE_SIZE}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load invoices");
        setInvoices(json.invoices);
        setTotal(json.pagination?.total ?? json.invoices.length);
        if (json.pagination?.page && json.pagination.page !== page) {
          setFilter("page", json.pagination.page);
        }
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        toast.error(err instanceof Error ? err.message : "Failed");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [page, setFilter]);

  const pendingInvoiceIds = useMemo(
    () =>
      new Set(
        paymentRequests
          .filter((r) => r.status === "PENDING")
          .map((r) => r.invoiceId)
      ),
    [paymentRequests]
  );

  function openConfirmPaymentModal(inv: GuestInvoice) {
    const duePoisha = Math.max(0, inv.totalAmountPoisha - inv.paidAmountPoisha);
    setPayInvoice(inv);
    setPaymentType("FULL");
    setMethod("BANK_TRANSFER");
    setAmountBdt(poishaToBdt(duePoisha).toFixed(2));
    setReference("");
    setGuestNote("");
    setSharedInGroup(false);
  }

  async function handleSubmitPaymentConfirmation(e: React.FormEvent) {
    e.preventDefault();
    if (!payInvoice) return;
    if (!sharedInGroup) {
      toast.error("Please share your payment screenshot in the group first and check the confirmation box.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/payment-requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceId: payInvoice.id,
          paymentType,
          method,
          ...(paymentType === "PARTIAL" ? { amountBdt: Number(amountBdt) } : {}),
          reference: reference.trim() || undefined,
          guestNote: guestNote.trim() || undefined,
          sharedInGroup: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to submit payment confirmation");

      toast.success("Payment confirmation submitted for admin verification.");
      setPayInvoice(null);
      await loadPaymentMeta();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-slate-900">My Monthly Invoices</h2>
        <p className="text-sm text-slate-500">View your monthly meal summaries and date-wise bills.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Invoices ({total})</CardTitle>
          <CardDescription>Only your own invoices are visible</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <TableSkeleton rows={4} label="Loading invoices..." />
          ) : invoices.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No invoices generated yet.</p>
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Invoice #</TableHead>
                    <TableHead>Month</TableHead>
                    <TableHead className="text-right">Meals</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead className="text-right">Paid</TableHead>
                    <TableHead className="text-right">Due</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Details</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoices.map((inv) => {
                    const balance = Math.max(0, inv.totalAmountPoisha - inv.paidAmountPoisha);
                    const creditPoisha = Math.max(0, inv.paidAmountPoisha - inv.totalAmountPoisha);
                    return (
                    <TableRow key={inv.id}>
                      <TableCell className="font-mono text-xs font-semibold">
                        {inv.invoiceNumber}
                      </TableCell>
                      <TableCell>
                        {inv.year}-{String(inv.month).padStart(2, "0")}
                      </TableCell>
                      <TableCell className="text-right">{inv.totalMeals}</TableCell>
                      <TableCell className="text-right">{formatBDT(inv.totalAmountPoisha)}</TableCell>
                      <TableCell className="text-right text-emerald-700">
                        {formatBDT(inv.paidAmountPoisha)}
                      </TableCell>
                      <TableCell className="text-right font-semibold">
                        {creditPoisha > 0 ? (
                          <span className="text-blue-700">Credit {formatBDT(creditPoisha)}</span>
                        ) : (
                          <span className="text-red-600">{formatBDT(balance)}</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            inv.status === "PAID"
                              ? "success"
                              : inv.status === "PARTIALLY_PAID"
                              ? "warning"
                              : "danger"
                          }
                        >
                          {inv.status.replace("_", " ")}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          {balance > 0 && (
                            pendingInvoiceIds.has(inv.id) ? (
                              <Badge variant="warning" className="gap-1">
                                <Clock className="h-3 w-3" /> Pending Verification
                              </Badge>
                            ) : (
                              <Button
                                size="sm"
                                onClick={() => openConfirmPaymentModal(inv)}
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" /> Confirm Payment
                              </Button>
                            )
                          )}
                          <Button size="sm" variant="outline" onClick={() => setSelected(inv)}>
                            <Eye className="h-3.5 w-3.5" /> View
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              const ok = downloadInvoicePdf({
                                brandName: paymentSettings.organizationName,
                                invoiceNumber: inv.invoiceNumber,
                                year: inv.year,
                                month: inv.month,
                                status: inv.status,
                                guestName: guestInfo?.name,
                                guestEmail: guestInfo?.email,
                                totalMeals: inv.totalMeals,
                                totalAmountPoisha: inv.totalAmountPoisha,
                                paidAmountPoisha: inv.paidAmountPoisha,
                                items: inv.items,
                              });
                              if (!ok) {
                                toast.error("Please allow pop-ups in your browser to download the PDF.");
                              }
                            }}
                          >
                            <Download className="h-3.5 w-3.5" /> PDF
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              <TablePagination
                page={page}
                pageSize={PAGE_SIZE}
                total={total}
                onPageChange={(nextPage) => setFilter("page", nextPage)}
                disabled={loading}
              />
            </>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Invoice ${selected.invoiceNumber}` : ""}
        maxWidthClass="max-w-2xl"
      >
        {selected && (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead className="text-right">Unit Price</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Paid</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {selected.items
                .filter((i) => i.quantity > 0)
                .map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="font-medium">{i.date}</TableCell>
                    <TableCell className="text-right">{i.quantity}</TableCell>
                    <TableCell className="text-right">{formatBDT(i.unitPricePoisha)}</TableCell>
                    <TableCell className="text-right font-semibold">
                      {formatBDT(i.totalAmountPoisha)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={i.isPaid ? "success" : "muted"}>
                        {i.isPaid ? "Paid" : "Unpaid"}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
            </TableBody>
          </Table>
        )}
        {selected && (
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-3 mt-4">
            <Button variant="outline" onClick={() => setSelected(null)}>
              Close
            </Button>
            <Button
              onClick={() => {
                const ok = downloadInvoicePdf({
                  brandName: paymentSettings.organizationName,
                  invoiceNumber: selected.invoiceNumber,
                  year: selected.year,
                  month: selected.month,
                  status: selected.status,
                  guestName: guestInfo?.name,
                  guestEmail: guestInfo?.email,
                  totalMeals: selected.totalMeals,
                  totalAmountPoisha: selected.totalAmountPoisha,
                  paidAmountPoisha: selected.paidAmountPoisha,
                  items: selected.items,
                });
                if (!ok) {
                  toast.error("Please allow pop-ups in your browser to download the PDF.");
                }
              }}
            >
              <Download className="h-4 w-4" /> Download PDF
            </Button>
          </div>
        )}
      </Dialog>

      <Dialog
        open={Boolean(payInvoice)}
        onClose={() => setPayInvoice(null)}
        title={payInvoice ? `Confirm Payment — ${payInvoice.invoiceNumber}` : ""}
        description="Send your payment, share the screenshot in our payment group, then submit details below for admin verification."
        maxWidthClass="max-w-lg"
      >
        {payInvoice && (() => {
          const duePoisha = Math.max(0, payInvoice.totalAmountPoisha - payInvoice.paidAmountPoisha);
          return (
            <form onSubmit={handleSubmitPaymentConfirmation} className="space-y-4">
              {/* Step 1: Payment Info & Group Screenshot Link */}
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-blue-900">
                    Step 1: Share Screenshot in Payment Group
                  </span>
                  <span className="text-xs font-semibold text-slate-700">
                    Due: {formatBDT(duePoisha)}
                  </span>
                </div>
                {paymentSettings.paymentInstructions && (
                  <p className="text-xs text-slate-700 whitespace-pre-line bg-white/80 rounded border border-blue-100 p-2">
                    {paymentSettings.paymentInstructions}
                  </p>
                )}
                <p className="text-xs text-slate-600">
                  Share your payment screenshot directly in the group — <strong>no image upload needed here.</strong>
                </p>
                {paymentSettings.paymentGroupUrl && (
                  <div>
                    <a
                      href={paymentSettings.paymentGroupUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Open Payment Group
                    </a>
                  </div>
                )}
              </div>

              {/* Step 2: Claim Payment Details */}
              <div className="space-y-3">
                <p className="text-xs font-bold uppercase tracking-wide text-slate-700">
                  Step 2: Confirm Paid Amount &amp; Method
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="gp-type">Payment Type</Label>
                    <Select
                      id="gp-type"
                      value={paymentType}
                      onChange={(e) => {
                        const val = e.target.value as "FULL" | "PARTIAL";
                        setPaymentType(val);
                        if (val === "FULL") {
                          setAmountBdt(poishaToBdt(duePoisha).toFixed(2));
                        }
                      }}
                      className="mt-1"
                    >
                      <option value="FULL">Full Payment ({formatBDT(duePoisha)})</option>
                      <option value="PARTIAL">Partial Payment</option>
                    </Select>
                  </div>

                  <div>
                    <Label htmlFor="gp-method">Payment Method</Label>
                    <Select
                      id="gp-method"
                      value={method}
                      onChange={(e) =>
                        setMethod(e.target.value as "CASH" | "BANK_TRANSFER" | "OTHER")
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
                    <Label htmlFor="gp-amount">
                      Amount Paid (BDT)
                    </Label>
                    <Input
                      id="gp-amount"
                      type="number"
                      step="0.01"
                      min="0.01"
                      max={poishaToBdt(duePoisha)}
                      required
                      readOnly={paymentType === "FULL"}
                      value={amountBdt}
                      onChange={(e) => setAmountBdt(e.target.value)}
                      className={`mt-1 ${paymentType === "FULL" ? "bg-slate-50 text-slate-600" : ""}`}
                    />
                  </div>
                  <div>
                    <Label htmlFor="gp-ref">Transaction ID / Reference (optional)</Label>
                    <Input
                      id="gp-ref"
                      value={reference}
                      onChange={(e) => setReference(e.target.value)}
                      placeholder="e.g. TXN12345"
                      className="mt-1"
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="gp-note">Note for Admin (optional)</Label>
                  <Textarea
                    id="gp-note"
                    rows={2}
                    value={guestNote}
                    onChange={(e) => setGuestNote(e.target.value)}
                    placeholder="e.g. Sent via bKash and posted screenshot in group"
                    className="mt-1"
                  />
                </div>

                <label className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sharedInGroup}
                    onChange={(e) => setSharedInGroup(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300"
                  />
                  <span className="text-xs font-medium text-slate-800">
                    I have shared the payment screenshot in the group
                  </span>
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="outline" onClick={() => setPayInvoice(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting || !sharedInGroup}>
                  {submitting ? "Submitting..." : "Submit for Verification"}
                </Button>
              </div>
            </form>
          );
        })()}
      </Dialog>
    </div>
  );
}
