import { NextResponse, type NextRequest } from "next/server";
import { buildLeadsCsv } from "@/lib/csv";
import { getTodayDateString } from "@/lib/timezone";
import { authorizeDashboardAccess } from "@/server/auth";
import {
  DatabaseUnavailableError,
  ExportLimitExceededError,
  fetchDashboardExportLeads,
} from "@/server/dashboard-service";
import {
  jsonError,
  PRIVATE_NO_STORE_HEADERS,
  safeLogError,
} from "@/server/http";
import { validateExportQuery } from "@/server/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await authorizeDashboardAccess(req.headers);
  if (!auth.authorized) {
    return jsonError(auth.code, auth.message, auth.status);
  }

  if (!auth.viewer.canExportCsv) {
    return jsonError(
      "FORBIDDEN",
      "Your account does not have permission to export CSV files.",
      403,
    );
  }

  const validation = validateExportQuery(req.nextUrl.searchParams);
  if (!validation.success) {
    return jsonError(
      "VALIDATION_ERROR",
      validation.message,
      400,
      validation.details,
    );
  }

  try {
    const rows = await fetchDashboardExportLeads(auth.mode, validation.data);
    const csv = buildLeadsCsv(rows);
    const filenameDate = getTodayDateString();
    const prefix =
      auth.mode === "synthetic" ? "ibgf-leads-synthetic" : "ibgf-leads";

    return new NextResponse(csv, {
      status: 200,
      headers: {
        ...PRIVATE_NO_STORE_HEADERS,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${prefix}-${filenameDate}.csv"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error: unknown) {
    if (error instanceof ExportLimitExceededError) {
      return jsonError(error.code, error.message, 422);
    }
    safeLogError("api.dashboard.export", error);
    if (error instanceof DatabaseUnavailableError) {
      return jsonError(
        error.code,
        "Lead database is temporarily unavailable. Please retry shortly.",
        503,
      );
    }
    return jsonError("INTERNAL_ERROR", "Unable to generate CSV export.", 500);
  }
}
