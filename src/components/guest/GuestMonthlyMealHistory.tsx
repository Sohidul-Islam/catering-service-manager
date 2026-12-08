"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  List,
  Utensils,
  Wallet,
  CalendarOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBDT } from "@/lib/money";
import {
  fetchCalendarDeduped,
  getCachedCalendar,
  setCachedCalendar,
} from "@/lib/calendar-cache";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface HistoryDayRecord {
  id: string;
  quantity: number;
  unitPricePoisha: number;
  totalPoisha: number;
}

interface HistoryDay {
  date: string;
  isToday: boolean;
  isWorkingDay: boolean;
  holiday: {
    id: string;
    name: string;
    type: "HOLIDAY" | "OFFICE_CLOSED" | "SPECIAL_WORKING_DAY";
    allowMeals: boolean;
  } | null;
  effectivePricePoisha: number;
  totalMeals: number;
  totalAmountPoisha: number;
  records: HistoryDayRecord[];
}

interface CalendarApiResponse {
  year: number;
  month: number;
  today: string;
  days: HistoryDay[];
}

interface GuestMonthlyMealHistoryProps {
  initialYear: number;
  initialMonth: number;
  /** Increment to refresh the currently selected month after a dashboard meal update. */
  refreshKey?: number;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function formatMonthLabel(year: number, month: number): string {
  return new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

function getWeekdayName(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    weekday: "short",
    timeZone: "UTC",
  });
}

function getFirstWeekdayOfMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
}

export function GuestMonthlyMealHistory({
  initialYear,
  initialMonth,
  refreshKey = 0,
}: GuestMonthlyMealHistoryProps) {
  const [year, setYear] = useState<number>(initialYear);
  const [month, setMonth] = useState<number>(initialMonth);
  const [days, setDays] = useState<HistoryDay[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [viewMode, setViewMode] = useState<"calendar" | "list">("calendar");
  const [mealDaysOnly, setMealDaysOnly] = useState<boolean>(false);

  const isCurrentMonth = year === initialYear && month === initialMonth;

  const loadMonth = useCallback(
    async (targetYear: number, targetMonth: number, force = false) => {
      const cacheKey = `GUEST:${targetYear}-${targetMonth}:ALL`;
      const cached = !force ? getCachedCalendar<CalendarApiResponse>(cacheKey) : null;

      if (cached) {
        setDays(cached.data.days ?? []);
        setLoading(false);
        if (cached.isFresh) return;
      } else {
        setLoading(true);
      }

      try {
        const fetchFn = async (): Promise<CalendarApiResponse> => {
          const res = await fetch(
            `/api/calendar?year=${targetYear}&month=${targetMonth}`,
            { cache: "no-store" }
          );
          const json = await res.json();
          if (!res.ok) {
            throw new Error(json.error || "Failed to load monthly meal history");
          }
          return json as CalendarApiResponse;
        };

        const result = force
          ? await fetchFn()
          : await fetchCalendarDeduped(cacheKey, fetchFn);

        setCachedCalendar(cacheKey, result);
        setDays(result.days ?? []);
      } catch (err) {
        if (!cached) {
          toast.error(
            err instanceof Error ? err.message : "Failed to load monthly meal history"
          );
          setDays([]);
        }
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    void loadMonth(year, month, refreshKey > 0);
  }, [year, month, refreshKey, loadMonth]);

  function handlePrevMonth() {
    if (month === 1) {
      setYear((y) => y - 1);
      setMonth(12);
    } else {
      setMonth((m) => m - 1);
    }
  }

  function handleNextMonth() {
    if (month === 12) {
      setYear((y) => y + 1);
      setMonth(1);
    } else {
      setMonth((m) => m + 1);
    }
  }

  function handleMonthInputChange(value: string) {
    const match = /^(\d{4})-(\d{2})$/.exec(value);
    if (!match) return;
    const nextYear = Number(match[1]);
    const nextMonth = Number(match[2]);
    if (nextYear >= 2000 && nextYear <= 2100 && nextMonth >= 1 && nextMonth <= 12) {
      setYear(nextYear);
      setMonth(nextMonth);
    }
  }

  function handleResetCurrentMonth() {
    setYear(initialYear);
    setMonth(initialMonth);
  }

  const summary = useMemo(() => {
    let totalMeals = 0;
    let totalCostPoisha = 0;
    let mealEnabledDays = 0;
    let noMealWorkingDays = 0;
    let closedDays = 0;

    for (const day of days) {
      const qty = day.totalMeals ?? 0;
      const cost = day.totalAmountPoisha ?? 0;
      totalMeals += qty;
      totalCostPoisha += cost;

      if (qty > 0) {
        mealEnabledDays += 1;
      } else if (!day.isWorkingDay) {
        closedDays += 1;
      } else {
        noMealWorkingDays += 1;
      }
    }

    return {
      totalMeals,
      totalCostPoisha,
      mealEnabledDays,
      noMealWorkingDays,
      closedDays,
    };
  }, [days]);

  const leadingEmptyCells = useMemo(
    () => getFirstWeekdayOfMonth(year, month),
    [year, month]
  );

  const visibleListDays = useMemo(() => {
    if (!mealDaysOnly) return days;
    return days.filter((d) => d.totalMeals > 0);
  }, [days, mealDaysOnly]);

  const monthInputValue = `${year}-${String(month).padStart(2, "0")}`;
  const monthLabel = formatMonthLabel(year, month);

  return (
    <Card aria-label="Monthly Meal History and Summary">
      <CardHeader className="gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <CalendarDays className="h-5 w-5 text-blue-600" aria-hidden="true" />
              Monthly Meal History &amp; Summary
            </CardTitle>
            <CardDescription>
              Daily meal activity, meal counts, and monthly cost breakdown for {monthLabel}
            </CardDescription>
          </div>

          {/* Month Filter & Navigation */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="inline-flex items-center rounded-lg border border-slate-200 bg-white p-0.5"
              role="group"
              aria-label="Month navigation"
            >
              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-8 w-8"
                onClick={handlePrevMonth}
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>

              <input
                type="month"
                value={monthInputValue}
                onChange={(e) => handleMonthInputChange(e.target.value)}
                aria-label="Select month"
                className="h-8 rounded-md bg-transparent px-2 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />

              <Button
                type="button"
                size="icon"
                variant="ghost"
                className="h-8 w-8"
                onClick={handleNextMonth}
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>

            {!isCurrentMonth && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleResetCurrentMonth}
              >
                Current Month
              </Button>
            )}

            <div
              className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5"
              role="tablist"
              aria-label="History view mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "calendar"}
                onClick={() => setViewMode("calendar")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  viewMode === "calendar"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                <CalendarDays className="h-3.5 w-3.5" />
                Calendar
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={viewMode === "list"}
                onClick={() => setViewMode("list")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors",
                  viewMode === "list"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                )}
              >
                <List className="h-3.5 w-3.5" />
                Daily Breakdown
              </button>
            </div>
          </div>
        </div>

        {/* Monthly Summary Strip */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/50 px-4 py-3">
            <div>
              <p className="text-xs font-medium text-slate-600">Total Meals ({monthLabel})</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {loading ? "—" : summary.totalMeals}
              </p>
              <p className="text-xs text-emerald-700">
                {loading
                  ? "Loading..."
                  : `${summary.mealEnabledDays} meal-enabled day${summary.mealEnabledDays === 1 ? "" : "s"}`}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
              <Utensils className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-blue-200 bg-blue-50/50 px-4 py-3">
            <div>
              <p className="text-xs font-medium text-slate-600">Total Meal Cost</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {loading ? "—" : formatBDT(summary.totalCostPoisha)}
              </p>
              <p className="text-xs text-blue-700">
                {loading
                  ? "Calculating..."
                  : summary.totalMeals > 0
                    ? `Avg ${formatBDT(Math.round(summary.totalCostPoisha / summary.totalMeals))}/meal`
                    : "No billable meals"}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
              <Wallet className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <div>
              <p className="text-xs font-medium text-slate-600">Days Without Meals</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {loading ? "—" : summary.noMealWorkingDays + summary.closedDays}
              </p>
              <p className="text-xs text-slate-500">
                {loading
                  ? "Loading..."
                  : `${summary.noMealWorkingDays} OFF • ${summary.closedDays} Closed/Holiday`}
              </p>
            </div>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-200/70 text-slate-600">
              <CalendarOff className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Legend */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Meal Enabled
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
              No Meal (OFF)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full border border-slate-300 bg-slate-100" />
              Weekend / Holiday
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full ring-2 ring-blue-500 bg-white" />
              Today
            </span>
          </div>

          {viewMode === "list" && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-700">
              <input
                type="checkbox"
                checked={mealDaysOnly}
                onChange={(e) => setMealDaysOnly(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              Show meal-enabled days only
            </label>
          )}
        </div>

        {/* Loading State */}
        {loading ? (
          <div className="grid grid-cols-7 gap-2" aria-busy="true">
            {Array.from({ length: 28 }).map((_, idx) => (
              <div
                key={idx}
                className="h-20 animate-pulse rounded-lg border border-slate-100 bg-slate-100"
              />
            ))}
          </div>
        ) : days.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-200 py-10 text-center">
            <p className="text-sm font-medium text-slate-700">
              No meal history available for {monthLabel}.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Try navigating to another month using the month selector above.
            </p>
          </div>
        ) : viewMode === "calendar" ? (
          /* Calendar Grid Representation */
          <div className="overflow-x-auto">
            <div className="min-w-[540px]">
              <div className="mb-2 grid grid-cols-7 gap-2 text-center">
                {WEEKDAYS.map((wd) => (
                  <div
                    key={wd}
                    className="text-[11px] font-semibold uppercase tracking-wide text-slate-500"
                  >
                    {wd}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-2" role="grid" aria-label={`${monthLabel} meal calendar`}>
                {Array.from({ length: leadingEmptyCells }).map((_, idx) => (
                  <div key={`empty-${idx}`} className="h-20 rounded-lg bg-transparent" aria-hidden="true" />
                ))}

                {days.map((day) => {
                  const dayNum = Number(day.date.split("-")[2]);
                  const hasMeals = day.totalMeals > 0;
                  const isClosed = !day.isWorkingDay && !hasMeals;
                  const statusLabel = hasMeals
                    ? `${day.totalMeals} meal${day.totalMeals > 1 ? "s" : ""}, ${formatBDT(day.totalAmountPoisha)}`
                    : isClosed
                      ? day.holiday?.name || "Closed"
                      : "No meal";

                  return (
                    <div
                      key={day.date}
                      role="gridcell"
                      aria-label={`${day.date}: ${statusLabel}`}
                      className={cn(
                        "flex min-h-[82px] flex-col justify-between rounded-lg border p-2 transition-colors",
                        hasMeals
                          ? "border-emerald-200 bg-emerald-50/70"
                          : isClosed
                            ? "border-dashed border-slate-200 bg-slate-50/80 text-slate-400"
                            : "border-slate-200 bg-white",
                        day.isToday && "ring-2 ring-blue-500 ring-offset-1"
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={cn(
                            "text-xs font-bold",
                            day.isToday
                              ? "text-blue-700"
                              : hasMeals
                                ? "text-emerald-950"
                                : isClosed
                                  ? "text-slate-400"
                                  : "text-slate-700"
                          )}
                        >
                          {dayNum}
                        </span>
                        {day.isToday && (
                          <span className="rounded bg-blue-100 px-1 py-0.5 text-[9px] font-semibold text-blue-700">
                            Today
                          </span>
                        )}
                      </div>

                      <div className="mt-1 space-y-0.5">
                        {hasMeals ? (
                          <>
                            <span className="inline-flex items-center rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                              {day.totalMeals} {day.totalMeals === 1 ? "Meal" : "Meals"}
                            </span>
                            <p className="text-[11px] font-medium text-emerald-800">
                              {formatBDT(day.totalAmountPoisha)}
                            </p>
                          </>
                        ) : isClosed ? (
                          <p
                            className="truncate text-[10px] font-medium text-slate-400"
                            title={day.holiday?.name || "Weekend / Closed"}
                          >
                            {day.holiday?.name || "Closed"}
                          </p>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                            OFF
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        ) : (
          /* Daily Breakdown Table / Timeline View */
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Date</th>
                  <th className="px-3 py-2.5 font-semibold">Status</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Meals</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Unit Price</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Daily Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleListDays.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-sm text-slate-500">
                      No meal-enabled days in {monthLabel}.
                    </td>
                  </tr>
                ) : (
                  visibleListDays.map((day) => {
                    const hasMeals = day.totalMeals > 0;
                    const unitPrice =
                      day.records?.[0]?.unitPricePoisha ?? day.effectivePricePoisha;
                    return (
                      <tr
                        key={day.date}
                        className={cn(
                          "transition-colors hover:bg-slate-50/80",
                          day.isToday && "bg-blue-50/40"
                        )}
                      >
                        <td className="px-3 py-2 font-medium text-slate-900">
                          <div className="flex items-center gap-2">
                            <span>{day.date}</span>
                            <span className="text-xs text-slate-500">
                              ({getWeekdayName(day.date)})
                            </span>
                            {day.isToday && (
                              <Badge variant="info" className="text-[10px]">
                                Today
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          {hasMeals ? (
                            <Badge variant="success">Meal ON</Badge>
                          ) : !day.isWorkingDay ? (
                            <Badge variant="muted">
                              {day.holiday?.name || "Closed"}
                            </Badge>
                          ) : (
                            <Badge variant="muted">OFF</Badge>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900">
                          {hasMeals ? day.totalMeals : "—"}
                        </td>
                        <td className="px-3 py-2 text-right text-xs text-slate-500">
                          {hasMeals ? formatBDT(unitPrice) : "—"}
                        </td>
                        <td className="px-3 py-2 text-right font-semibold text-slate-900">
                          {hasMeals ? formatBDT(day.totalAmountPoisha) : "—"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
                <tr>
                  <td colSpan={2} className="px-3 py-2.5 text-xs uppercase text-slate-600">
                    Monthly Total ({monthLabel})
                  </td>
                  <td className="px-3 py-2.5 text-right">{summary.totalMeals}</td>
                  <td className="px-3 py-2.5 text-right text-xs text-slate-500">—</td>
                  <td className="px-3 py-2.5 text-right text-emerald-700">
                    {formatBDT(summary.totalCostPoisha)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
