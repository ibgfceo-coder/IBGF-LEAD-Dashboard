import type { NextRequest } from "next/server";
import { authorizeDashboardAccess } from "@/server/auth";
import {
  DatabaseUnavailableError,
  fetchDashboardFilterOptionSearch,
  fetchDashboardFilterOptions,
} from "@/server/dashboard-service";
import { jsonError, jsonSuccess, safeLogError } from "@/server/http";
import { validateFilterOptionsQuery } from "@/server/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await authorizeDashboardAccess(req.headers);
  if (!auth.authorized) {
    return jsonError(auth.code, auth.message, auth.status);
  }

  const validation = validateFilterOptionsQuery(req.nextUrl.searchParams);
  if (!validation.success) {
    return jsonError(
      "VALIDATION_ERROR",
      validation.message,
      400,
      validation.details,
    );
  }

  try {
    if (validation.data.field && validation.data.optionSearch) {
      const results = await fetchDashboardFilterOptionSearch(
        auth.mode,
        validation.data.field,
        validation.data.optionSearch,
      );
      return jsonSuccess(results, 200);
    }

    const options = await fetchDashboardFilterOptions(auth.mode);
    return jsonSuccess(options, 200);
  } catch (error: unknown) {
    safeLogError("api.dashboard.filters", error);
    if (error instanceof DatabaseUnavailableError) {
      return jsonError(
        error.code,
        "Lead database is temporarily unavailable. Please retry shortly.",
        503,
      );
    }
    return jsonError(
      "INTERNAL_ERROR",
      "Unable to load filter options.",
      500,
    );
  }
}
