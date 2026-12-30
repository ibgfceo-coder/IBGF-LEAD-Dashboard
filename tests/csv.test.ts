import { describe, expect, it } from "vitest";
import {
  buildLeadsCsv,
  CSV_HEADERS,
  escapeCsvCell,
  neutralizeCsvFormula,
} from "@/lib/csv";
import type { LeadListItem } from "@/lib/types";

describe("CSV export formatting and formula-injection neutralization", () => {
  it("neutralizes leading =, +, -, @ directly and after whitespace/control characters", () => {
    expect(neutralizeCsvFormula("=CMD|' /C calc'!A0")).toBe(
      "'=CMD|' /C calc'!A0",
    );
    expect(neutralizeCsvFormula("+1+1")).toBe("'+1+1");
    expect(neutralizeCsvFormula("-2+3")).toBe("'-2+3");
    expect(neutralizeCsvFormula("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
    expect(neutralizeCsvFormula("   =HYPERLINK(\"http://evil\")")).toBe(
      "'   =HYPERLINK(\"http://evil\")",
    );
    expect(neutralizeCsvFormula("\t=1+1")).toBe("'\t=1+1");
    expect(neutralizeCsvFormula("\r\n+1+1")).toBe("'\r\n+1+1");
    expect(neutralizeCsvFormula("\u0000@A1")).toBe("'\u0000@A1");
    expect(neutralizeCsvFormula("Normal Organisation Name")).toBe(
      "Normal Organisation Name",
    );
  });

  it("quotes commas, double quotes, and newlines per RFC 4180", () => {
    expect(escapeCsvCell('Coastal "Beach", Club')).toBe(
      '"Coastal ""Beach"", Club"',
    );
    expect(escapeCsvCell("Line 1\nLine 2")).toBe('"Line 1\nLine 2"');
  });

  it("exports approved 1-row-per-user columns with Unicode and no unapproved fields", () => {
    const sample: LeadListItem = {
      userId: "676000000000000000000010",
      name: "José María Álvarez",
      email: "jose.alvarez@costablanca-federacion.example",
      organisation: "=Federación, Playa \"Mediterránea\"",
      country: "Spain",
      firstCreatedAt: "2026-12-30T07:35:00.000Z",
      latestMatchingInterest: "Federation membership",
      latestMatchingEnquiryAt: "2026-12-30T07:35:00.000Z",
      latestMatchingOrganisation: "Federación Playa Mediterránea",
      latestMatchingCountry: "Spain",
      latestMatchingRoute: "/#federation",
      latestMatchingUtm: {
        utm_source: "newsletter",
        utm_medium: "email",
        utm_campaign: "federation-drive",
        utm_content: "spain-spotlight",
        utm_term: null,
      },
      matchingEnquiryCount: 2,
    };

    const csv = buildLeadsCsv([sample]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    const lines = csv.slice(1).trim().split("\r\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe(CSV_HEADERS.join(","));
    expect(lines[0]).not.toContain("Status");
    expect(lines[0]).not.toContain("IP");
    expect(lines[1]).toContain("José María Álvarez");
    expect(lines[1]).toContain('"\'=Federación, Playa ""Mediterránea"""');
    expect(lines[1]).toContain("2026-12-30 13:05:00 +05:30");
  });
});
