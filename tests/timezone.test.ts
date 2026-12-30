import { describe, expect, it } from "vitest";
import {
  isValidExactDateString,
  resolveDateRangeUtc,
} from "@/lib/timezone";

describe("Asia/Kolkata timezone and exact date boundaries", () => {
  it("converts today in Asia/Kolkata to exact UTC [startInclusive, endExclusive)", () => {
    // 2026-12-30 12:00:00 UTC = 2026-12-30 17:30:00 IST
    const now = new Date("2026-12-30T12:00:00.000Z");
    const bounds = resolveDateRangeUtc("today", undefined, undefined, now);

    expect(bounds.startDate).toBe("2026-12-30");
    expect(bounds.endDate).toBe("2026-12-30");
    expect(bounds.startUtc.toISOString()).toBe("2026-12-29T18:30:00.000Z");
    expect(bounds.endExclusiveUtc.toISOString()).toBe(
      "2026-12-30T18:30:00.000Z",
    );
  });

  it("handles UTC late-evening timestamps that are already the next calendar day in IST", () => {
    // 2026-12-30 19:00:00 UTC = 2026-12-31 00:30:00 IST
    const now = new Date("2026-12-30T19:00:00.000Z");
    const bounds = resolveDateRangeUtc("today", undefined, undefined, now);

    expect(bounds.startDate).toBe("2026-12-31");
    expect(bounds.endDate).toBe("2026-12-31");
    expect(bounds.startUtc.toISOString()).toBe("2026-12-30T18:30:00.000Z");
    expect(bounds.endExclusiveUtc.toISOString()).toBe(
      "2026-12-31T18:30:00.000Z",
    );
  });

  it("computes Last 7 Days including today (7 full calendar days)", () => {
    const now = new Date("2026-12-30T12:00:00.000Z");
    const bounds = resolveDateRangeUtc("7days", undefined, undefined, now);

    expect(bounds.startDate).toBe("2026-12-24");
    expect(bounds.endDate).toBe("2026-12-30");
    expect(bounds.startUtc.toISOString()).toBe("2026-12-23T18:30:00.000Z");
    expect(bounds.endExclusiveUtc.toISOString()).toBe(
      "2026-12-30T18:30:00.000Z",
    );
  });

  it("computes exact custom ranges inclusive of endDate via next-day midnight exclusive bound", () => {
    const bounds = resolveDateRangeUtc("custom", "2026-12-01", "2026-12-10");
    expect(bounds.startUtc.toISOString()).toBe("2026-11-30T18:30:00.000Z");
    expect(bounds.endExclusiveUtc.toISOString()).toBe(
      "2026-12-10T18:30:00.000Z",
    );
  });

  it("rejects malformed and non-existent calendar dates", () => {
    expect(isValidExactDateString("2026-02-30")).toBe(false);
    expect(isValidExactDateString("2025-02-29")).toBe(false);
    expect(isValidExactDateString("2026-04-31")).toBe(false);
    expect(isValidExactDateString("2026-13-01")).toBe(false);
    expect(isValidExactDateString("2026-2-5")).toBe(false);
    expect(isValidExactDateString("2026-12-01T00:00:00Z")).toBe(false);
    expect(isValidExactDateString("2028-02-29")).toBe(true);
  });

  it("throws on reversed or partial custom date ranges", () => {
    expect(() =>
      resolveDateRangeUtc("custom", "2026-12-15", "2026-12-10"),
    ).toThrow();
    expect(() => resolveDateRangeUtc("custom", "2026-12-10")).toThrow();
  });
});
