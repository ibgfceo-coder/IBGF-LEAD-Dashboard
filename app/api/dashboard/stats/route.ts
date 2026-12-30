import type { NextRequest } from "next/server";
import { authorizeDashboardAccess } from "@/server/auth";
import {
  DatabaseUnavailableError,
  fetchDashboardStats,
} from "@/server/dashboard-service";
import { jsonError, jsonSuccess, safeLogError } from "@/server/http";
import { validateStatsQuery } from "@/server/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await authorizeDashboardAccess(req.headers);
  if (!auth.authorized) {
    return jsonError(auth.code, auth.message, auth.status);
  }

  const validation = validateStatsQuery(req.nextUrl.searchParams);
  if (!validation.success) {
    return jsonError(
      "VALIDATION_ERROR",
      validation.message,
      400,
      validation.details,
    );
  }

  try {
    const stats = await fetchDashboardStats(auth.mode, validation.data);
    return jsonSuccess(stats, 200);
  } catch (error: unknown) {
    safeLogError("api.dashboard.stats", error);
    if (error instanceof DatabaseUnavailableError) {
      return jsonError(
        error.code,
        "Lead database is temporarily unavailable. Please retry shortly.",
        503,
      );
    }
    return jsonError(
      "INTERNAL_ERROR",
      "Unable to load dashboard statistics.",
      500,
    );
  }
}
