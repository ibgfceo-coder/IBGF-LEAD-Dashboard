import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET as getExport } from "@/app/api/dashboard/export/route";
import { GET as getFilters } from "@/app/api/dashboard/filters/route";
import { GET as getLeadDetail } from "@/app/api/dashboard/leads/[userId]/route";
import { GET as getLeads } from "@/app/api/dashboard/leads/route";
import { GET as getStats } from "@/app/api/dashboard/stats/route";
import { authorizeDashboardAccess } from "@/server/auth";
import * as dbModule from "@/server/db";
import {
  DatabaseUnavailableError,
  fetchDashboardStats,
} from "@/server/dashboard-service";
import {
  isSyntheticPreviewEnabled,
} from "@/server/runtime-mode";
import { validateStatsQuery } from "@/server/validation";

const ORIGINAL_ENV = { ...process.env };

afterEach(() => {
  vi.unstubAllEnvs();
  process.env = { ...ORIGINAL_ENV };
  vi.restoreAllMocks();
});

describe("Open read-only dashboard access", () => {
  it("allows live access without a login in local, production and hosted modes", async () => {
    for (const env of [
      { NODE_ENV: "development" },
      { NODE_ENV: "production" },
      { NODE_ENV: "production", VERCEL: "1", VERCEL_ENV: "preview" },
    ] as NodeJS.ProcessEnv[]) {
      const result = await authorizeDashboardAccess(new Headers(), env);
      expect(result.authorized).toBe(true);
      if (result.authorized) {
        expect(result.mode).toBe("live");
        expect(result.viewer.canExportCsv).toBe(true);
        expect(result.viewer.displayName).toBe("Read-only access");
      }
    }
  });

  it("does not enable synthetic fixtures in production", () => {
    expect(isSyntheticPreviewEnabled({ NODE_ENV: "production", IBGF_SYNTHETIC_PREVIEW: "true" })).toBe(false);
  });

  it("serves synthetic preview routes cleanly when explicitly enabled in local test mode", async () => {
    process.env.IBGF_SYNTHETIC_PREVIEW = "true";
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;

    const filtersRes = await getFilters(
      new NextRequest("http://127.0.0.1:3000/api/dashboard/filters"),
    );
    expect(filtersRes.status).toBe(200);

    const statsRes = await getStats(
      new NextRequest("http://127.0.0.1:3000/api/dashboard/stats?preset=7days"),
    );
    expect(statsRes.status).toBe(200);
    expect(statsRes.headers.get("cache-control")).toContain("no-store");
    const statsJson = await statsRes.json();
    expect(statsJson.dataMode).toBe("synthetic");
    expect(statsJson.uniqueLeads).toBeGreaterThan(0);

    const leadsRes = await getLeads(
      new NextRequest("http://127.0.0.1:3000/api/dashboard/leads?preset=7days"),
    );
    expect(leadsRes.status).toBe(200);
    const leadsJson = await leadsRes.json();
    expect(leadsJson.dataMode).toBe("synthetic");
    expect(leadsJson.items.length).toBeGreaterThan(0);

    const detailRes = await getLeadDetail(
      new NextRequest(
        "http://127.0.0.1:3000/api/dashboard/leads/676000000000000000000001?preset=today",
      ),
      { params: Promise.resolve({ userId: "676000000000000000000001" }) },
    );
    expect(detailRes.status).toBe(200);
    const detailJson = await detailRes.json();
    expect(detailJson.profile.name).toBe("Meera Nair");

    const notFoundRes = await getLeadDetail(
      new NextRequest(
        "http://127.0.0.1:3000/api/dashboard/leads/676000000000000000000999?preset=today",
      ),
      { params: Promise.resolve({ userId: "676000000000000000000999" }) },
    );
    expect(notFoundRes.status).toBe(404);

    const exportRes = await getExport(
      new NextRequest(
        "http://127.0.0.1:3000/api/dashboard/export?preset=7days",
      ),
    );
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get("content-type")).toContain("text/csv");
    expect(exportRes.headers.get("cache-control")).toContain("no-store");
    const csvText = await exportRes.text();
    expect(csvText).toContain("Meera Nair");
    expect(csvText).not.toContain("SYNTHETIC_GCLID_MUST_NOT_LEAK");
    expect(csvText).not.toContain("203.0.113.10");
  });

  it("returns honest 503 DATABASE_UNAVAILABLE on live DB failure and NEVER falls back to synthetic fixtures", async () => {
    vi.spyOn(dbModule, "getReadOnlyDatabase").mockRejectedValueOnce(
      new DatabaseUnavailableError("Mongo unreachable"),
    );

    const parsed = validateStatsQuery(new URLSearchParams("preset=today"));
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    await expect(fetchDashboardStats("live", parsed.data)).rejects.toBeInstanceOf(
      DatabaseUnavailableError,
    );

    // Verify route handler returns sanitised 503 when local 127.0.0.1 dev bypass hits a DB outage
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("IBGF_LOCAL_BIND_HOST", "127.0.0.1");
    delete process.env.IBGF_SYNTHETIC_PREVIEW;
    delete process.env.VERCEL;
    delete process.env.VERCEL_ENV;

    vi.spyOn(dbModule, "getReadOnlyDatabase").mockRejectedValueOnce(
      new DatabaseUnavailableError("Sensitive raw details must not leak"),
    );

    const res = await getStats(
      new NextRequest("http://127.0.0.1:3000/api/dashboard/stats?preset=today", {
        headers: { host: "127.0.0.1:3000" },
      }),
    );
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error.code).toBe("DATABASE_UNAVAILABLE");
    expect(body.error.message).not.toContain("Sensitive raw details");
  });
});
