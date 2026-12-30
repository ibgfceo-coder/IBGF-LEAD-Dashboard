import { formatTimestampForCsvIst } from "@/lib/timezone";
import type { LeadListItem } from "@/lib/types";

export const CSV_HEADERS = [
  "Serial",
  "Name",
  "Email",
  "Organisation (Current)",
  "Country (Current)",
  "First Created (Asia/Kolkata)",
  "Matching Enquiry Count",
  "Latest Matching Interest",
  "Latest Matching Organisation",
  "Latest Matching Country",
  "Latest Matching Enquiry Time (Asia/Kolkata)",
  "Latest Matching Route",
  "UTM Source",
  "UTM Medium",
  "UTM Campaign",
  "UTM Content",
  "UTM Term",
] as const;

const FORMULA_TRIGGER_CHARS = new Set(["=", "+", "-", "@"]);
const LEADING_CONTROL_OR_WHITESPACE_REGEX = /^[\u0000-\u0020\u007f-\u009f\uFEFF]+/;

/**
 * Neutralizes spreadsheet formula injection (CSV/Excel/Calc/Sheets),
 * including when leading whitespace or ASCII control characters precede =, +, -, or @,
 * or when a cell starts directly with tab/CR/LF control characters.
 */
export function neutralizeCsvFormula(rawValue: string): string {
  if (rawValue.length === 0) {
    return "";
  }

  const firstChar = rawValue[0] ?? "";
  if (
    FORMULA_TRIGGER_CHARS.has(firstChar) ||
    firstChar === "\t" ||
    firstChar === "\r" ||
    firstChar === "\n"
  ) {
    return `'${rawValue}`;
  }

  const stripped = rawValue.replace(LEADING_CONTROL_OR_WHITESPACE_REGEX, "");
  const firstVisible = stripped[0] ?? "";
  if (firstVisible && FORMULA_TRIGGER_CHARS.has(firstVisible)) {
    return `'${rawValue}`;
  }

  return rawValue;
}

export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return "";
  }

  const str = typeof value === "number" ? String(value) : value;
  const safe = neutralizeCsvFormula(str);

  if (
    safe.includes(",") ||
    safe.includes('"') ||
    safe.includes("\n") ||
    safe.includes("\r")
  ) {
    return `"${safe.replace(/"/g, '""')}"`;
  }

  return safe;
}

export function buildLeadsCsv(rows: readonly LeadListItem[]): string {
  const lines: string[] = [CSV_HEADERS.map(escapeCsvCell).join(",")];

  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    if (!row) continue;

    const cells: Array<string | number | null> = [
      i + 1,
      row.name,
      row.email,
      row.organisation,
      row.country,
      formatTimestampForCsvIst(row.firstCreatedAt),
      row.matchingEnquiryCount,
      row.latestMatchingInterest,
      row.latestMatchingOrganisation,
      row.latestMatchingCountry,
      formatTimestampForCsvIst(row.latestMatchingEnquiryAt),
      row.latestMatchingRoute,
      row.latestMatchingUtm.utm_source,
      row.latestMatchingUtm.utm_medium,
      row.latestMatchingUtm.utm_campaign,
      row.latestMatchingUtm.utm_content,
      row.latestMatchingUtm.utm_term,
    ];

    lines.push(cells.map(escapeCsvCell).join(","));
  }

  // UTF-8 BOM preserves Unicode characters cleanly in Excel and spreadsheet tools.
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
