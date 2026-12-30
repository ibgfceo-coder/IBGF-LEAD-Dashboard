import { describe, expect, it } from "vitest";
import {
  escapeRegex,
  validateExportQuery,
  validateFilterOptionsQuery,
  validateLeadDetailQuery,
  validateLeadsQuery,
  validateStatsQuery,
} from "@/server/validation";

describe("Strict dashboard query validation", () => {
  it("rejects unknown query parameters", () => {
    const res = validateLeadsQuery(new URLSearchParams("preset=today&foo=bar"));
    expect(res.success).toBe(false);
  });

  it("rejects status parameter because system status is omitted in v1", () => {
    const res = validateLeadsQuery(
      new URLSearchParams("preset=today&status=ACTIVE"),
    );
    expect(res.success).toBe(false);
  });

  it("rejects duplicate query parameters", () => {
    const res = validateLeadsQuery(
      new URLSearchParams("preset=today&limit=10&limit=25"),
    );
    expect(res.success).toBe(false);
  });

  it("rejects partial numbers and unsupported page/limit values", () => {
    expect(
      validateLeadsQuery(new URLSearchParams("page=1abc")).success,
    ).toBe(false);
    expect(
      validateLeadsQuery(new URLSearchParams("limit=25px")).success,
    ).toBe(false);
    expect(validateLeadsQuery(new URLSearchParams("page=0")).success).toBe(
      false,
    );
    expect(validateLeadsQuery(new URLSearchParams("limit=15")).success).toBe(
      false,
    );
    expect(validateLeadsQuery(new URLSearchParams("limit=200")).success).toBe(
      false,
    );
  });

  it("rejects invalid dates, partial custom ranges, reversed ranges, and stray custom dates", () => {
    expect(
      validateStatsQuery(
        new URLSearchParams(
          "preset=custom&startDate=2026-02-30&endDate=2026-03-01",
        ),
      ).success,
    ).toBe(false);
    expect(
      validateStatsQuery(
        new URLSearchParams("preset=custom&startDate=2026-12-01"),
      ).success,
    ).toBe(false);
    expect(
      validateStatsQuery(
        new URLSearchParams(
          "preset=custom&startDate=2026-12-10&endDate=2026-12-05",
        ),
      ).success,
    ).toBe(false);
    expect(
      validateStatsQuery(
        new URLSearchParams("preset=today&startDate=2026-12-01"),
      ).success,
    ).toBe(false);
  });

  it("rejects oversized search strings and invalid ObjectIds", () => {
    const longQ = "a".repeat(101);
    expect(
      validateLeadsQuery(new URLSearchParams({ preset: "today", q: longQ }))
        .success,
    ).toBe(false);

    expect(
      validateLeadDetailQuery("not-a-valid-objectid", new URLSearchParams())
        .success,
    ).toBe(false);
  });

  it("accepts valid leads, export, detail, and filter-option search queries", () => {
    const leadsRes = validateLeadsQuery(
      new URLSearchParams(
        "preset=7days&country=India&interest=Host+destination&attribution=captured&sort=oldest&page=2&limit=50",
      ),
    );
    expect(leadsRes.success).toBe(true);

    const exportRes = validateExportQuery(
      new URLSearchParams(
        "preset=custom&startDate=2026-12-01&endDate=2026-12-30&sort=newest",
      ),
    );
    expect(exportRes.success).toBe(true);

    const detailRes = validateLeadDetailQuery(
      "676000000000000000000001",
      new URLSearchParams("preset=7days&historyPage=1&historyLimit=20"),
    );
    expect(detailRes.success).toBe(true);

    const filterSearchRes = validateFilterOptionsQuery(
      new URLSearchParams("field=country&optionSearch=Ind"),
    );
    expect(filterSearchRes.success).toBe(true);

    expect(
      validateFilterOptionsQuery(new URLSearchParams("field=country")).success,
    ).toBe(false);
  });

  it("escapes regex metacharacters safely", () => {
    const escaped = escapeRegex("a+b(c)?[d].*$^\\|");
    expect(() => new RegExp(escaped, "i")).not.toThrow();
    expect(new RegExp(escaped, "i").test("a+b(c)?[d].*$^\\|")).toBe(true);
    expect(new RegExp(escaped, "i").test("axb")).toBe(false);
  });
});
