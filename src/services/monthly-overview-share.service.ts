import crypto from "crypto";
import { InvoiceStatus, UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { getDateRange, getDayOfWeek, getMonthDateRange, getNowInTimezone } from "@/lib/timezone";
import {
  cleanupClosedDayRecords,
  ensureMonthSchedule,
  getSettings,
  isWorkingDay,
} from "./schedule.service";
import {
  isCurrentOrNextMonth,
  resolveRequestedMonth,
  VendorShareError,
} from "./vendor-share.service";

const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export type MonthlyOverviewPaymentStatus = InvoiceStatus | "NOT_INVOICED";

export interface MonthlyOverviewDailyMeal {
  date: string;
  dayOfWeek: string;
  quantity: number;
  unitPricePoisha: number;
  amountPoisha: number;
}

export interface MonthlyOverviewGuestRow {
  guestName: string;
  totalMeals: number;
  totalBillPoisha: number;
  paidAmountPoisha: number;
  outstandingPoisha: number;
  paymentStatus: MonthlyOverviewPaymentStatus;
  invoiceNumber: string | null;
  invoicePath: string | null;
  dailyMeals: MonthlyOverviewDailyMeal[];
}

export interface PublicMonthlyMealOverview {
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

export function buildMonthlyOverviewShareUrl(token: string, origin?: string): string {
  const base = (origin || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3001").replace(
    /\/$/,
    ""
  );
  return `${base}/monthly-meal-overview/${token}`;
}

export async function getPublicMonthlyMealOverview(
  rawToken: string,
  requestedYear?: number,
  requestedMonth?: number
): Promise<PublicMonthlyMealOverview> {
  const normalizedToken = rawToken.trim().toUpperCase();
  if (!normalizedToken || normalizedToken.length < 3 || normalizedToken.length > 6) {
    throw new VendorShareError("Invalid monthly overview link token.", 404);
  }

  const [record, settings] = await Promise.all([
    prisma.vendorShareToken.findUnique({ where: { token: normalizedToken } }),
    getSettings(),
  ]);

  if (!record || record.revokedAt) {
    throw new VendorShareError("This monthly meal overview link is invalid or has been revoked.", 404);
  }

  const now = getNowInTimezone(settings.timezone);
  const { year, month } = resolveRequestedMonth(
    now.year,
    now.month,
    requestedYear,
    requestedMonth
  );

  if (isCurrentOrNextMonth(year, month, now.year, now.month)) {
    await ensureMonthSchedule(year, month, null, false, settings);
  }

  const monthDates = getMonthDateRange(year, month);
  const startDate = monthDates[0];
  const endDate = monthDates[monthDates.length - 1];

  const holidays = await prisma.holiday.findMany({
    where: { date: { gte: startDate, lte: endDate } },
  });
  const holidayMap = new Map(holidays.map((h) => [h.date, h]));
  const closedDates = getDateRange(startDate, endDate).filter(
    (d) => !isWorkingDay(d, settings, holidayMap)
  );
  await cleanupClosedDayRecords(closedDates);

  const [mealRecords, invoices] = await Promise.all([
    prisma.mealRecord.findMany({
      where: {
        date: { gte: startDate, lte: endDate },
        quantity: { gt: 0 },
        user: { role: UserRole.GUEST },
      },
      include: {
        user: { select: { id: true, name: true } },
      },
      orderBy: [{ date: "asc" }],
    }),
    prisma.invoice.findMany({
      where: { year, month },
      include: {
        user: { select: { id: true, name: true } },
        publicTokens: {
          where: { revokedAt: null },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    }),
  ]);

  // Ensure every generated invoice has an active public link token
  const invoicePublicTokenByInvoiceId = new Map<string, string>();
  const missingTokenInvoices = invoices.filter((inv) => inv.publicTokens.length === 0);

  for (const inv of invoices) {
    if (inv.publicTokens[0]?.token) {
      invoicePublicTokenByInvoiceId.set(inv.id, inv.publicTokens[0].token);
    }
  }

  if (missingTokenInvoices.length > 0) {
    const createdTokens = await Promise.all(
      missingTokenInvoices.map((inv) =>
        prisma.publicInvoiceToken.create({
          data: {
            invoiceId: inv.id,
            token: crypto.randomBytes(24).toString("hex"),
          },
        })
      )
    );
    for (const created of createdTokens) {
      invoicePublicTokenByInvoiceId.set(created.invoiceId, created.token);
    }
  }

  const dailyMealsByUser = new Map<string, MonthlyOverviewDailyMeal[]>();
  const guestNameByUser = new Map<string, string>();

  for (const rec of mealRecords) {
    guestNameByUser.set(rec.userId, rec.user.name);
    const list = dailyMealsByUser.get(rec.userId) ?? [];
    const dow = getDayOfWeek(rec.date);
    list.push({
      date: rec.date,
      dayOfWeek: WEEKDAY_NAMES[dow] ?? "",
      quantity: rec.quantity,
      unitPricePoisha: rec.unitPricePoisha,
      amountPoisha: rec.quantity * rec.unitPricePoisha,
    });
    dailyMealsByUser.set(rec.userId, list);
  }

  const invoiceByUser = new Map<string, (typeof invoices)[number]>();
  for (const inv of invoices) {
    guestNameByUser.set(inv.userId, inv.user.name);
    invoiceByUser.set(inv.userId, inv);
  }

  let totalMeals = 0;
  let totalBillPoisha = 0;
  let totalPaidPoisha = 0;
  let totalOutstandingPoisha = 0;
  let paidCount = 0;
  let partiallyPaidCount = 0;
  let unpaidCount = 0;
  let notInvoicedCount = 0;

  const guests: MonthlyOverviewGuestRow[] = Array.from(guestNameByUser.entries())
    .map(([userId, guestName]) => {
      const dailyMeals = dailyMealsByUser.get(userId) ?? [];
      const invoice = invoiceByUser.get(userId);

      const mealQtySum = dailyMeals.reduce((acc, item) => acc + item.quantity, 0);
      const mealAmountSum = dailyMeals.reduce((acc, item) => acc + item.amountPoisha, 0);

      const guestTotalMeals = invoice ? invoice.totalMeals : mealQtySum;
      const guestTotalBillPoisha = invoice ? invoice.totalAmountPoisha : mealAmountSum;
      const guestPaidAmountPoisha = invoice ? invoice.paidAmountPoisha : 0;
      const guestOutstandingPoisha = Math.max(0, guestTotalBillPoisha - guestPaidAmountPoisha);
      const paymentStatus: MonthlyOverviewPaymentStatus = invoice
        ? invoice.status
        : "NOT_INVOICED";

      const publicToken = invoice ? invoicePublicTokenByInvoiceId.get(invoice.id) ?? null : null;

      totalMeals += guestTotalMeals;
      totalBillPoisha += guestTotalBillPoisha;
      totalPaidPoisha += guestPaidAmountPoisha;
      totalOutstandingPoisha += guestOutstandingPoisha;

      if (paymentStatus === "PAID") paidCount += 1;
      else if (paymentStatus === "PARTIALLY_PAID") partiallyPaidCount += 1;
      else if (paymentStatus === "UNPAID") unpaidCount += 1;
      else notInvoicedCount += 1;

      return {
        guestName,
        totalMeals: guestTotalMeals,
        totalBillPoisha: guestTotalBillPoisha,
        paidAmountPoisha: guestPaidAmountPoisha,
        outstandingPoisha: guestOutstandingPoisha,
        paymentStatus,
        invoiceNumber: invoice?.invoiceNumber ?? null,
        invoicePath: publicToken ? `/invoice/${publicToken}` : null,
        dailyMeals,
      };
    })
    .sort((a, b) => a.guestName.localeCompare(b.guestName));

  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  return {
    organizationName: settings.organizationName,
    timezone: settings.timezone,
    year,
    month,
    currentYear: now.year,
    currentMonth: now.month,
    monthLabel,
    summary: {
      totalGuests: guests.length,
      totalMeals,
      totalBillPoisha,
      totalPaidPoisha,
      totalOutstandingPoisha,
      paidCount,
      partiallyPaidCount,
      unpaidCount,
      notInvoicedCount,
    },
    guests,
  };
}
