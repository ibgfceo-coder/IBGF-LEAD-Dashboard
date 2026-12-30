import { NextResponse } from "next/server";
import type { ApiErrorBody } from "@/lib/types";

export const PRIVATE_NO_STORE_HEADERS: Record<string, string> = {
  "Cache-Control": "private, no-store, no-cache, must-revalidate, max-age=0",
  Pragma: "no-cache",
  Expires: "0",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
};

export function jsonSuccess<T>(data: T, status = 200): NextResponse<T> {
  return NextResponse.json(data, {
    status,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
}

export function jsonError(
  code: string,
  message: string,
  status: number,
  details?: Record<string, string>,
): NextResponse<ApiErrorBody> {
  const body: ApiErrorBody = {
    error: {
      code,
      message,
      ...(details && Object.keys(details).length > 0 ? { details } : {}),
    },
  };

  return NextResponse.json(body, {
    status,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
}

export function safeLogError(context: string, error: unknown): void {
  const errorName =
    error instanceof Error ? error.name || "Error" : "UnknownError";
  const errorCode =
    error && typeof error === "object" && "code" in error
      ? (error as { code?: unknown }).code
      : undefined;

  console.error(
    JSON.stringify({
      level: "error",
      context,
      errorName,
      ...(typeof errorCode === "number" || typeof errorCode === "string"
        ? { errorCode }
        : {}),
    }),
  );
}
