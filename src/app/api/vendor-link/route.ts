import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/services/auth.service";
import {
  buildVendorShareUrl,
  getOrCreateCurrentVendorToken,
  regenerateCurrentVendorToken,
  VendorShareError,
} from "@/services/vendor-share.service";
import { buildMonthlyOverviewShareUrl } from "@/services/monthly-overview-share.service";
import { getSettings } from "@/services/schedule.service";
import { getNowInTimezone } from "@/lib/timezone";
import { handleApiError } from "@/lib/api-utils";

export async function GET(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const [record, settings] = await Promise.all([
      getOrCreateCurrentVendorToken(admin.id),
      getSettings(),
    ]);
    const now = getNowInTimezone(settings.timezone);
    const origin =
      req.nextUrl.origin || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3001";

    return NextResponse.json({
      token: record.token,
      year: now.year,
      month: now.month,
      url: buildVendorShareUrl(record.token, origin),
      monthlyOverviewUrl: buildMonthlyOverviewShareUrl(record.token, origin),
    });
  } catch (error) {
    if (error instanceof VendorShareError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const [record, settings] = await Promise.all([
      regenerateCurrentVendorToken(admin.id),
      getSettings(),
    ]);
    const now = getNowInTimezone(settings.timezone);
    const origin =
      req.nextUrl.origin || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3001";

    return NextResponse.json({
      token: record.token,
      year: now.year,
      month: now.month,
      url: buildVendorShareUrl(record.token, origin),
      monthlyOverviewUrl: buildMonthlyOverviewShareUrl(record.token, origin),
    });
  } catch (error) {
    if (error instanceof VendorShareError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return handleApiError(error);
  }
}
