"use client";

import React, { useEffect, useState } from "react";
import { Download, Eye } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatBDT } from "@/lib/money";
import { downloadPaymentReceiptPdf } from "@/lib/pdf-export";
import { TableSkeleton } from "@/components/ui/loading-state";
import { toast } from "sonner";

interface GuestPayment {
  id: string;
  amountPoisha: number;
  method: string;
  paymentType: string;
  reference: string | null;
  note: string | null;
  paidAt: string;
  invoice: { invoiceNumber: string };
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

interface GuestPaymentRequest {
  id: string;
  amountPoisha: number;
  method: string;
  paymentType: string;
  reference: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED";
  reviewNote: string | null;
  createdAt: string;
  invoice: { invoiceNumber: string };
}

export default function GuestPaymentsPage() {
  const [payments, setPayments] = useState<GuestPayment[]>([]);
  const [requests, setRequests] = useState<GuestPaymentRequest[]>([]);
  const [brandName, setBrandName] = useState<string>("");
  const [guestInfo, setGuestInfo] = useState<{ name: string; email: string } | null>(null);
  const [receiptTarget, setReceiptTarget] = useState<GuestPayment | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([
      fetch("/api/payments"),
      fetch("/api/payment-requests"),
      fetch("/api/settings"),
      fetch("/api/auth/me"),
    ])
      .then(async ([payRes, reqRes, setRes, meRes]) => {
        const payJson = await payRes.json();
        if (!payRes.ok) throw new Error(payJson.error || "Failed to load payments");
        setPayments(payJson.payments);

        if (reqRes.ok) {
          const reqJson = await reqRes.json();
          setRequests(reqJson.requests ?? []);
        }
        if (setRes.ok) {
          const setJson = await setRes.json();
          setBrandName(setJson.settings?.organizationName ?? "");
        }
        if (meRes.ok) {
          const meJson = await meRes.json();
          if (meJson.user) {
            setGuestInfo({ name: meJson.user.name, email: meJson.user.email });
          }
        }
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : "Failed"))
      .finally(() => setLoading(false));
  }, []);

  function handleDownloadReceipt(payment: GuestPayment) {
    const ok = downloadPaymentReceiptPdf({
      brandName,
      invoiceNumber: payment.invoice.invoiceNumber,
      paidAt: payment.paidAt,
      guestName: guestInfo?.name,
      guestEmail: guestInfo?.email,
      amountPoisha: payment.amountPoisha,
      paymentType: payment.paymentType,
      method: payment.method,
      reference: payment.reference,
      note: payment.note,
      allocations: payment.allocations,
    });
    if (!ok) {
      toast.error("Please allow pop-ups in your browser to download the PDF.");
    }
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-slate-900">My Payment History</h2>
        <p className="text-sm text-slate-500">All payments recorded for your meal invoices.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Payment Verification Requests ({requests.length})</CardTitle>
          <CardDescription>
            Status of payment confirmations you submitted after sharing screenshots in the group
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <TableSkeleton rows={3} label="Loading verification requests..." />
          ) : requests.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">
              No payment verification requests submitted yet. Go to My Invoices to confirm a payment.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Submitted</TableHead>
                  <TableHead>Invoice</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Admin Message</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {requests.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-xs">
                      {new Date(r.createdAt).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{r.invoice.invoiceNumber}</TableCell>
                    <TableCell>
                      <Badge variant="info">{r.paymentType.replace("_", " ")}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">{r.method.replace("_", " ")}</TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          r.status === "APPROVED"
                            ? "success"
                            : r.status === "REJECTED"
                            ? "danger"
                            : "warning"
                        }
                      >
                        {r.status === "PENDING"
                          ? "Pending Verification"
                          : r.status === "APPROVED"
                          ? "Approved"
                          : "Rejected"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-xs text-slate-600 max-w-xs">
                      {r.reviewNote || "—"}
                    </TableCell>
                    <TableCell className="text-right font-semibold text-slate-900">
                      {formatBDT(r.amountPoisha)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recorded Payments ({payments.length})</CardTitle>
          <CardDescription>Includes full, partial, and selected-date allocations</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <TableSkeleton rows={4} label="Loading payments..." />
          ) : payments.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No payments recorded yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Invoice</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right">Receipt</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="text-xs">
                      {new Date(p.paidAt).toLocaleDateString()}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{p.invoice.invoiceNumber}</TableCell>
                    <TableCell>
                      <Badge variant="info">{p.paymentType.replace("_", " ")}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">{p.method.replace("_", " ")}</TableCell>
                    <TableCell className="text-xs text-slate-500">{p.reference || "—"}</TableCell>
                    <TableCell className="text-right font-bold text-emerald-700">
                      {formatBDT(p.amountPoisha)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Button size="sm" variant="outline" onClick={() => setReceiptTarget(p)}>
                          <Eye className="h-3.5 w-3.5" /> View Receipt
                        </Button>
                        <Button size="sm" onClick={() => handleDownloadReceipt(p)}>
                          <Download className="h-3.5 w-3.5" /> Download PDF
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

      <Dialog
        open={Boolean(receiptTarget)}
        onClose={() => setReceiptTarget(null)}
        title={receiptTarget ? `Payment Receipt — ${receiptTarget.invoice.invoiceNumber}` : ""}
        description={
          receiptTarget
            ? `Paid on ${new Date(receiptTarget.paidAt).toLocaleDateString()}`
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
              <Button onClick={() => handleDownloadReceipt(receiptTarget)}>
                <Download className="h-4 w-4" /> Download PDF
              </Button>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
