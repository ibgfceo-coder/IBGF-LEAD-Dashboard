import { REPORTING_TIMEZONE, type DatePreset } from "@/lib/constants";

export interface CalendarDateParts {
  year: number;
  month: number;
  day: number;
}

export interface DateRangeUtcBounds {
  preset: DatePreset;
  startDate: string;
  endDate: string;
  startUtc: Date;
  endExclusiveUtc: Date;
}

const EXACT_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isValidCalendarParts(parts: CalendarDateParts): boolean {
  if (
    !Number.isInteger(parts.year) ||
    parts.year < 1970 ||
    parts.year > 2100 ||
    !Number.isInteger(parts.month) ||
    parts.month < 1 ||
    parts.month > 12 ||
    !Number.isInteger(parts.day) ||
    parts.day < 1 ||
    parts.day > 31
  ) {
    return false;
  }

  const check = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  return (
    check.getUTCFullYear() === parts.year &&
    check.getUTCMonth() === parts.month - 1 &&
    check.getUTCDate() === parts.day
  );
}

export function parseExactDateString(input: string): CalendarDateParts | null {
  const match = EXACT_DATE_REGEX.exec(input);
  if (!match) {
    return null;
  }
  const parts: CalendarDateParts = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
  return isValidCalendarParts(parts) ? parts : null;
}

export function isValidExactDateString(input: string): boolean {
  return parseExactDateString(input) !== null;
}

export function formatCalendarParts(parts: CalendarDateParts): string {
  const y = String(parts.year).padStart(4, "0");
  const m = String(parts.month).padStart(2, "0");
  const d = String(parts.day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function shiftCalendarDays(
  parts: CalendarDateParts,
  deltaDays: number,
): CalendarDateParts {
  const shifted = new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day + deltaDays),
  );
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

function getZonedDateTimeParts(date: Date, timezone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  const parts = formatter.formatToParts(date);
  const lookup = (type: Intl.DateTimeFormatPartTypes): number => {
    const found = parts.find((p) => p.type === type);
    return found ? Number(found.value) : 0;
  };

  const rawHour = lookup("hour");
  return {
    year: lookup("year"),
    month: lookup("month"),
    day: lookup("day"),
    hour: rawHour === 24 ? 0 : rawHour,
    minute: lookup("minute"),
    second: lookup("second"),
  };
}

function getTimezoneOffsetMs(utcInstantMs: number, timezone: string): number {
  const parts = getZonedDateTimeParts(new Date(utcInstantMs), timezone);
  const zonedAsUtcMs = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
    0,
  );
  const alignedUtcMs = Math.floor(utcInstantMs / 1000) * 1000;
  return zonedAsUtcMs - alignedUtcMs;
}

export function zonedMidnightToUtc(
  parts: CalendarDateParts,
  timezone: string = REPORTING_TIMEZONE,
): Date {
  const wallAsUtcMs = Date.UTC(parts.year, parts.month - 1, parts.day, 0, 0, 0, 0);
  const initialOffset = getTimezoneOffsetMs(wallAsUtcMs, timezone);
  const candidateMs = wallAsUtcMs - initialOffset;
  const refinedOffset = getTimezoneOffsetMs(candidateMs, timezone);
  return new Date(wallAsUtcMs - refinedOffset);
}

export function getCalendarPartsInTimezone(
  date: Date = new Date(),
  timezone: string = REPORTING_TIMEZONE,
): CalendarDateParts {
  const parts = getZonedDateTimeParts(date, timezone);
  return { year: parts.year, month: parts.month, day: parts.day };
}

export function getTodayDateString(
  now: Date = new Date(),
  timezone: string = REPORTING_TIMEZONE,
): string {
  return formatCalendarParts(getCalendarPartsInTimezone(now, timezone));
}

export function compareDateStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Converts a reporting date preset or exact YYYY-MM-DD custom range in Asia/Kolkata
 * to a UTC start-inclusive / end-exclusive interval: [startUtc, endExclusiveUtc).
 */
export function resolveDateRangeUtc(
  preset: DatePreset,
  customStartDate?: string,
  customEndDate?: string,
  now: Date = new Date(),
  timezone: string = REPORTING_TIMEZONE,
): DateRangeUtcBounds {
  const todayParts = getCalendarPartsInTimezone(now, timezone);

  if (preset === "custom") {
    if (!customStartDate || !customEndDate) {
      throw new Error("Custom range requires both startDate and endDate.");
    }
    const startParts = parseExactDateString(customStartDate);
    const endParts = parseExactDateString(customEndDate);
    if (!startParts || !endParts) {
      throw new Error("Custom dates must be valid YYYY-MM-DD calendar dates.");
    }
    if (compareDateStrings(customStartDate, customEndDate) > 0) {
      throw new Error("startDate must be on or before endDate.");
    }
    const nextAfterEnd = shiftCalendarDays(endParts, 1);
    return {
      preset,
      startDate: customStartDate,
      endDate: customEndDate,
      startUtc: zonedMidnightToUtc(startParts, timezone),
      endExclusiveUtc: zonedMidnightToUtc(nextAfterEnd, timezone),
    };
  }

  const endParts = todayParts;
  const startParts =
    preset === "7days" ? shiftCalendarDays(todayParts, -6) : todayParts;
  const nextAfterEnd = shiftCalendarDays(endParts, 1);

  return {
    preset,
    startDate: formatCalendarParts(startParts),
    endDate: formatCalendarParts(endParts),
    startUtc: zonedMidnightToUtc(startParts, timezone),
    endExclusiveUtc: zonedMidnightToUtc(nextAfterEnd, timezone),
  };
}

const dateTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: REPORTING_TIMEZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const dateOnlyFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: REPORTING_TIMEZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
});

export function formatDateTimeIst(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) {
    return "—";
  }
  return `${dateTimeFormatter.format(d)} IST`;
}

export function formatDateIst(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) {
    return "—";
  }
  return dateOnlyFormatter.format(d);
}

export function formatTimestampForCsvIst(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) {
    return "";
  }
  const p = getZonedDateTimeParts(d, REPORTING_TIMEZONE);
  const y = String(p.year).padStart(4, "0");
  const m = String(p.month).padStart(2, "0");
  const day = String(p.day).padStart(2, "0");
  const hh = String(p.hour).padStart(2, "0");
  const mm = String(p.minute).padStart(2, "0");
  const ss = String(p.second).padStart(2, "0");
  return `${y}-${m}-${day} ${hh}:${mm}:${ss} +05:30`;
}
