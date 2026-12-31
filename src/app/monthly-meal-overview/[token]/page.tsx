"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  Banknote,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  FileText,
  RefreshCw,
  Search,
  Users,
  Utensils,
} from "lucide-react";
import { PageLoader } from "@/components/ui/loading-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatBDT } from "@/lib/money";

type PaymentStatusFilter = "ALL" | "PAID" | "PARTIALLY_PAID" | "UNPAID" | "NOT_INVOICED";

interface MonthlyOverviewDailyMeal {
  date: string;
  dayOfWeek: string;
  quantity: number;
  unitPricePoisha: number;
  amountPoisha: number;
}

interface MonthlyOverviewGuestRow {
  guestName: string;
  totalMeals: number;
  totalBillPoisha: number;
  paidAmountPoisha: number;
  outstandingPoisha: number;
  paymentStatus: "PAID" | "PARTIALLY_PAID" | "UNPAID" | "NOT_INVOICED";
  invoiceNumber: string | null;
  invoicePath: string | null;
  dailyMeals: MonthlyOverviewDailyMeal[];
}

interface MonthlyMealOverviewResponse {
  organizationName: string;
  timezone: string;
  year: number;
  month: number;
  currentYear: number;
  currentMonth: number;
  monthLabel: string;
  summary: {
    totalGuests: number;
    totalMeals: number;
    totalBillPoisha: number;
    totalPaidPoisha: number;
    totalOutstandingPoisha: number;
    paidCount: number;
    partiallyPaidCount: number;
    unpaidCount: number;
    notInvoicedCount: number;
  };
  guests: MonthlyOverviewGuestRow[];
}

function StatusBadge({ status }: { status: MonthlyOverviewGuestRow["paymentStatus"] }) {
  switch (status) {
    case "PAID":
      return <Badge variant="success">Paid</Badge>;
    case "PARTIALLY_PAID":
      return <Badge variant="warning">Partially Paid</Badge>;
    case "UNPAID":
      return <Badge variant="danger">Unpaid</Badge>;
    case "NOT_INVOICED":
      return <Badge variant="muted">Not Invoiced</Badge>;
  }
}

function parseMonthParams(
  yearStr: string | null,
  monthStr: string | null
): { year: number; month: number } | null {
  if (!yearStr || !monthStr) return null;
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (
    Number.isInteger(year) &&
    Number.isInteger(month) &&
    year >= 2020 &&
    year <= 2100 &&
    month >= 1 &&
    month <= 12
  ) {
    return { year, month };
  }
  return null;
}

function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const totalMonths = year * 12 + (month - 1) + delta;
  return {
    year: Math.floor(totalMonths / 12),
    month: (totalMonths % 12) + 1,
  };
}

function PublicMonthlyMealOverviewContent() {
  const params = useParams<{ token: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = params?.token ?? "";

  const initialPeriod = parseMonthParams(searchParams.get("year"), searchParams.get("month"));
  const [selectedPeriod, setSelectedPeriod] = useState<{ year: number; month: number } | null>(
    initialPeriod
  );

  const [data, setData] = useState<MonthlyMealOverviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<PaymentStatusFilter>("ALL");
  const [expandedGuests, setExpandedGuests] = useState<Record<string, boolean>>({});

  const fetchOverview = useCallback(
    async (period: { year: number; month: number } | null) => {
      const qs = period ? `?year=${period.year}&month=${period.month}` : "";
      const res = await fetch(
        `/api/public/monthly-meal-overview/${encodeURIComponent(token)}${qs}`,
        { cache: "no-store" }
      );
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Unable to load monthly meal overview");
      }
      return json as MonthlyMealOverviewResponse;
    },
    [token]
  );

  async function loadPeriod(period: { year: number; month: number } | null, updateUrl = true) {
    if (!token) return;
    setRefreshing(true);
    setSelectedPeriod(period);
    if (updateUrl) {
      const nextUrl = period
        ? `/monthly-meal-overview/${encodeURIComponent(token)}?year=${period.year}&month=${period.month}`
        : `/monthly-meal-overview/${encodeURIComponent(token)}`;
      router.replace(nextUrl, { scroll: false });
    }
    try {
      const json = await fetchOverview(period);
      setData(json);
      setExpandedGuests({});
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid or expired link");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleRefresh() {
    await loadPeriod(selectedPeriod, false);
  }

  function handleStepMonth(delta: number) {
    if (!data) return;
    const next = shiftMonth(data.year, data.month, delta);
    const isBackToCurrent = next.year === data.currentYear && next.month === data.currentMonth;
    void loadPeriod(isBackToCurrent ? null : next, true);
  }

  function handleCurrentMonth() {
    void loadPeriod(null, true);
  }

  useEffect(() => {
    if (!token) return;
    let active = true;
    fetchOverview(selectedPeriod)
      .then((json) => {
        if (!active) return;
        setData(json);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : "Invalid or expired link");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
    // Initial load only; subsequent month changes use loadPeriod
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const filteredGuests = useMemo(() => {
    if (!data) return [];
    const term = search.trim().toLowerCase();
    return data.guests.filter((g) => {
      if (statusFilter !== "ALL" && g.paymentStatus !== statusFilter) return false;
      if (term && !g.guestName.toLowerCase().includes(term)) return false;
      return true;
    });
  }, [data, search, statusFilter]);

  function toggleExpand(key: string) {
    setExpandedGuests((prev) => ({ ...prev, [key]: !prev[key] }));
  }

  function expandAllVisible() {
    const next: Record<string, boolean> = {};
    for (const g of filteredGuests) {
      next[`${g.guestName}-${g.invoiceNumber ?? "noinv"}`] = true;
    }
    setExpandedGuests((prev) => ({ ...prev, ...next }));
  }

  function collapseAll() {
    setExpandedGuests({});
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <PageLoader
          label="Loading monthly meal overview..."
          description="Fetching guest meal totals, billing, and payment statuses"
        />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="text-red-600">Link Unavailable</CardTitle>
            <CardDescription>{error || "This monthly meal overview link is invalid."}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const filterTabs: { value: PaymentStatusFilter; label: string; count: number }[] = [
    { value: "ALL", label: "All", count: data.summary.totalGuests },
    { value: "PAID", label: "Paid", count: data.summary.paidCount },
    { value: "PARTIALLY_PAID", label: "Partially Paid", count: data.summary.partiallyPaidCount },
    { value: "UNPAID", label: "Unpaid", count: data.summary.unpaidCount },
    { value: "NOT_INVOICED", label: "Not Invoiced", count: data.summary.notInvoicedCount },
  ];

  const isCurrentMonth = data.year === data.currentYear && data.month === data.currentMonth;

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <img
              src="/logo.jpg"
              alt={data.organizationName}
              className="h-12 w-12 rounded-xl object-contain bg-white border border-slate-200 p-0.5 shadow-xs"
            />
            <div>
              <h1 className="text-xl font-bold text-slate-900">
                {data.organizationName} — Monthly Meal Overview
              </h1>
              <p className="text-sm text-slate-500">
                {data.monthLabel} • Guest-wise meals, bills, day-wise breakdown &amp; invoices
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-1 shadow-xs">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => handleStepMonth(-1)}
                disabled={refreshing}
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
                Prev
              </Button>
              <span className="px-2.5 text-xs font-semibold text-slate-800 min-w-[110px] text-center">
                {data.monthLabel}
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => handleStepMonth(1)}
                disabled={refreshing}
                aria-label="Next month"
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            {!isCurrentMonth && (
              <Button
                size="sm"
                variant="outline"
                onClick={handleCurrentMonth}
                disabled={refreshing}
              >
                Current Month
              </Button>
            )}

            <Button
              size="sm"
              variant="outline"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} />
              {refreshing ? "Loading..." : "Refresh"}
            </Button>
          </div>
        </div>

        {/* Summary KPI Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card className="border-blue-200 bg-blue-50/60">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">
                  Total Meals
                </p>
                <Utensils className="h-4 w-4 text-blue-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">{data.summary.totalMeals}</p>
              <p className="mt-1 text-xs text-slate-600 inline-flex items-center gap-1">
                <Users className="h-3.5 w-3.5" />
                {data.summary.totalGuests} {data.summary.totalGuests === 1 ? "guest" : "guests"}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Total Bill
                </p>
                <FileText className="h-4 w-4 text-slate-500" />
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {formatBDT(data.summary.totalBillPoisha)}
              </p>
              <p className="mt-1 text-xs text-slate-500">{data.monthLabel}</p>
            </CardContent>
          </Card>

          <Card className="border-emerald-200 bg-emerald-50/60">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">
                  Total Paid
                </p>
                <Banknote className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-emerald-700">
                {formatBDT(data.summary.totalPaidPoisha)}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {data.summary.paidCount} paid • {data.summary.partiallyPaidCount} partial
              </p>
            </CardContent>
          </Card>

          <Card className="border-amber-200 bg-amber-50/50">
            <CardContent className="p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">
                  Total Due
                </p>
                <Clock className="h-4 w-4 text-amber-600" />
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                {formatBDT(data.summary.totalOutstandingPoisha)}
              </p>
              <p className="mt-1 text-xs text-slate-600">
                {data.summary.unpaidCount} unpaid • {data.summary.notInvoicedCount} not invoiced
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Guest-wise Breakdown Card */}
        <Card>
          <CardHeader className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>{data.monthLabel} — Guest-Wise Meal &amp; Billing Summary</CardTitle>
                <CardDescription>
                  Click any guest row to view their day-by-day meals, or open their generated invoice
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={expandAllVisible}>
                  Expand All
                </Button>
                <Button size="sm" variant="outline" onClick={collapseAll}>
                  Collapse All
                </Button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full sm:w-64">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search guest by name..."
                  className="pl-9"
                />
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {filterTabs.map((tab) => {
                  const active = statusFilter === tab.value;
                  return (
                    <button
                      key={tab.value}
                      type="button"
                      onClick={() => setStatusFilter(tab.value)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors border ${
                        active
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      {tab.label} ({tab.count})
                    </button>
                  );
                })}
              </div>
            </div>
          </CardHeader>

          <CardContent>
            {filteredGuests.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-500">
                No guests match the current filter for {data.monthLabel}.
              </div>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Guest</TableHead>
                    <TableHead className="text-right">Total Meals</TableHead>
                    <TableHead className="text-right">Total Bill</TableHead>
                    <TableHead className="text-right">Paid</TableHead>
                    <TableHead className="text-right">Due</TableHead>
                    <TableHead>Payment Status</TableHead>
                    <TableHead className="text-right">Invoice</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredGuests.map((guest) => {
                    const rowKey = `${guest.guestName}-${guest.invoiceNumber ?? "noinv"}`;
                    const isExpanded = Boolean(expandedGuests[rowKey]);

                    return (
                      <React.Fragment key={rowKey}>
                        <TableRow
                          className="cursor-pointer hover:bg-slate-50/80"
                          onClick={() => toggleExpand(rowKey)}
                        >
                          <TableCell className="font-medium text-slate-900">
                            <div className="flex items-center gap-2">
                              <span className="text-slate-400">
                                {isExpanded ? (
                                  <ChevronDown className="h-4 w-4" />
                                ) : (
                                  <ChevronRight className="h-4 w-4" />
                                )}
                              </span>
                              <div>
                                <p className="font-semibold text-slate-900">{guest.guestName}</p>
                                <p className="text-xs text-slate-500">
                                  {guest.dailyMeals.length}{" "}
                                  {guest.dailyMeals.length === 1 ? "meal day" : "meal days"}
                                </p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="text-right font-semibold text-slate-900">
                            {guest.totalMeals}
                          </TableCell>
                          <TableCell className="text-right font-medium text-slate-900">
                            {formatBDT(guest.totalBillPoisha)}
                          </TableCell>
                          <TableCell className="text-right text-emerald-700 font-medium">
                            {formatBDT(guest.paidAmountPoisha)}
                          </TableCell>
                          <TableCell className="text-right font-semibold text-slate-900">
                            {formatBDT(guest.outstandingPoisha)}
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={guest.paymentStatus} />
                          </TableCell>
                          <TableCell
                            className="text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {guest.invoicePath ? (
                              <a
                                href={guest.invoicePath}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100 transition-colors"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                                {guest.invoiceNumber ? guest.invoiceNumber : "View Invoice"}
                              </a>
                            ) : (
                              <span className="text-xs text-slate-400">—</span>
                            )}
                          </TableCell>
                        </TableRow>

                        {isExpanded && (
                          <TableRow className="bg-slate-50/70 hover:bg-slate-50/70">
                            <TableCell colSpan={7} className="p-4">
                              <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
                                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                                  <span className="text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5">
                                    <CalendarDays className="h-3.5 w-3.5 text-slate-500" />
                                    Day-Wise Meal Details — {guest.guestName}
                                  </span>
                                  {guest.invoicePath && (
                                    <a
                                      href={guest.invoicePath}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-xs font-medium text-blue-600 hover:underline inline-flex items-center gap-1"
                                    >
                                      Open Full Invoice
                                      <ExternalLink className="h-3 w-3" />
                                    </a>
                                  )}
                                </div>

                                {guest.dailyMeals.length === 0 ? (
                                  <div className="p-4 text-xs text-slate-500 text-center">
                                    No daily meal records found for this month.
                                  </div>
                                ) : (
                                  <Table>
                                    <TableHeader>
                                      <TableRow>
                                        <TableHead className="text-xs">Date</TableHead>
                                        <TableHead className="text-xs">Day</TableHead>
                                        <TableHead className="text-xs text-right">Meals</TableHead>
                                        <TableHead className="text-xs text-right">Unit Price</TableHead>
                                        <TableHead className="text-xs text-right">Amount</TableHead>
                                      </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                      {guest.dailyMeals.map((day) => (
                                        <TableRow key={day.date}>
                                          <TableCell className="text-xs font-medium text-slate-800">
                                            {day.date}
                                          </TableCell>
                                          <TableCell className="text-xs text-slate-500">
                                            {day.dayOfWeek}
                                          </TableCell>
                                          <TableCell className="text-xs text-right font-semibold text-slate-900">
                                            {day.quantity}
                                          </TableCell>
                                          <TableCell className="text-xs text-right text-slate-600">
                                            {formatBDT(day.unitPricePoisha)}
                                          </TableCell>
                                          <TableCell className="text-xs text-right font-semibold text-slate-900">
                                            {formatBDT(day.amountPoisha)}
                                          </TableCell>
                                        </TableRow>
                                      ))}
                                    </TableBody>
                                  </Table>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </React.Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

export default function PublicMonthlyMealOverviewPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
          <PageLoader
            label="Loading monthly meal overview..."
            description="Fetching guest meal totals, billing, and payment statuses"
          />
        </div>
      }
    >
      <PublicMonthlyMealOverviewContent />
    </Suspense>
  );
}
