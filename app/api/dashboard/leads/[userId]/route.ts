import type { NextRequest } from "next/server";
import { authorizeDashboardAccess } from "@/server/auth";
import {
  DatabaseUnavailableError,
  fetchDashboardLeadDetail,
} from "@/server/dashboard-service";
import { jsonError, jsonSuccess, safeLogError } from "@/server/http";
import { validateLeadDetailQuery } from "@/server/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ userId: string }> },
) {
  const auth = await authorizeDashboardAccess(req.headers);
  if (!auth.authorized) {
    return jsonError(auth.code, auth.message, auth.status);
  }

  const { userId } = await context.params;
  const validation = validateLeadDetailQuery(userId, req.nextUrl.searchParams);
  if (!validation.success) {
    return jsonError(
      "VALIDATION_ERROR",
      validation.message,
      400,
      validation.details,
    );
  }

  try {
    const detail = await fetchDashboardLeadDetail(auth.mode, validation.data);
    if (!detail) {
      return jsonError("NOT_FOUND", "Lead record was not found.", 404);
    }
    return jsonSuccess(detail, 200);
  } catch (error: unknown) {
    safeLogError("api.dashboard.leadDetail", error);
    if (error instanceof DatabaseUnavailableError) {
      return jsonError(
        error.code,
        "Lead database is temporarily unavailable. Please retry shortly.",
        503,
      );
    }
    return jsonError("INTERNAL_ERROR", "Unable to load lead details.", 500);
  }
}
