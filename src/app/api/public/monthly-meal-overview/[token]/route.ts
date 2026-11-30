import { NextRequest, NextResponse } from "next/server";
import { getPublicMonthlyMealOverview } from "@/services/monthly-overview-share.service";
import { VendorShareError } from "@/services/vendor-share.service";
import { handleApiError } from "@/lib/api-utils";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const overview = await getPublicMonthlyMealOverview(token);
    return NextResponse.json(overview, {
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
