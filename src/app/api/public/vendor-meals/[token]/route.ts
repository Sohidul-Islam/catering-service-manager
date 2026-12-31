import { NextRequest, NextResponse } from "next/server";
import {
  getPublicVendorMealSummary,
  VendorShareError,
} from "@/services/vendor-share.service";
import { handleApiError } from "@/lib/api-utils";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const yearParam = req.nextUrl.searchParams.get("year");
    const monthParam = req.nextUrl.searchParams.get("month");
    const requestedYear = yearParam !== null ? Number(yearParam) : undefined;
    const requestedMonth = monthParam !== null ? Number(monthParam) : undefined;

    const summary = await getPublicVendorMealSummary(token, requestedYear, requestedMonth);
    return NextResponse.json(summary, {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    });
  } catch (error) {
    if (error instanceof VendorShareError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return handleApiError(error);
  }
}
