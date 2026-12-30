import { z } from "zod";
import {
  ATTRIBUTION_FILTERS,
  DATE_PRESETS,
  HISTORY_DEFAULT_LIMIT,
  HISTORY_MAX_LIMIT,
  INTEREST_OPTIONS,
  MAX_FILTER_VALUE_LENGTH,
  MAX_PAGE,
  MAX_SEARCH_LENGTH,
  PAGE_SIZE_OPTIONS,
  SEARCHABLE_FILTER_FIELDS,
  SORT_ORDERS,
  type AttributionFilter,
  type DatePreset,
  type InterestOption,
  type PageSizeOption,
  type SearchableFilterField,
  type SortOrder,
} from "@/lib/constants";
import {
  compareDateStrings,
  isValidExactDateString,
  resolveDateRangeUtc,
  type DateRangeUtcBounds,
} from "@/lib/timezone";

const STRICT_POSITIVE_INT_REGEX = /^[1-9]\d*$/;
const OBJECT_ID_HEX_REGEX = /^[0-9a-fA-F]{24}$/;

export interface ValidatedFilterQuery {
  preset: DatePreset;
  startDate?: string;
  endDate?: string;
  dateWindow: DateRangeUtcBounds;
  q?: string;
  country?: string;
  interest?: InterestOption;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  attribution: AttributionFilter;
}

export interface ValidatedLeadsQuery extends ValidatedFilterQuery {
  sort: SortOrder;
  page: number;
  limit: PageSizeOption;
}

export interface ValidatedExportQuery extends ValidatedFilterQuery {
  sort: SortOrder;
}

export interface ValidatedLeadDetailQuery extends ValidatedFilterQuery {
  userId: string;
  matchingPage: number;
  matchingLimit: number;
  historyPage: number;
  historyLimit: number;
}

export interface ValidatedFilterOptionsQuery {
  field?: SearchableFilterField;
  optionSearch?: string;
}

export type ValidationResult<T> =
  | { success: true; data: T }
  | { success: false; message: string; details: Record<string, string> };

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Converts URLSearchParams to a strict plain record, rejecting duplicate keys.
 */
function parseStrictSearchParams(
  searchParams: URLSearchParams,
): { ok: true; record: Record<string, string> } | { ok: false; key: string } {
  const record: Record<string, string> = {};
  for (const [key, value] of searchParams.entries()) {
    if (Object.prototype.hasOwnProperty.call(record, key)) {
      return { ok: false, key };
    }
    record[key] = value;
  }
  return { ok: true, record };
}

function formatZodError(error: z.ZodError): Record<string, string> {
  const details: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "query";
    if (!details[key]) {
      details[key] = issue.message;
    }
  }
  return details;
}

const optionalTrimmedString = (maxLength: number, label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} must not be empty when supplied.`)
    .max(maxLength, `${label} must be at most ${maxLength} characters.`)
    .optional();

const strictDateString = (label: string) =>
  z
    .string()
    .refine((val) => isValidExactDateString(val), {
      message: `${label} must be a valid YYYY-MM-DD calendar date.`,
    })
    .optional();

const baseFilterFields = {
  preset: z.enum(DATE_PRESETS).default("today"),
  startDate: strictDateString("startDate"),
  endDate: strictDateString("endDate"),
  q: optionalTrimmedString(MAX_SEARCH_LENGTH, "Search query"),
  country: optionalTrimmedString(MAX_FILTER_VALUE_LENGTH, "country"),
  interest: z.enum(INTEREST_OPTIONS).optional(),
  utm_source: optionalTrimmedString(MAX_FILTER_VALUE_LENGTH, "utm_source"),
  utm_medium: optionalTrimmedString(MAX_FILTER_VALUE_LENGTH, "utm_medium"),
  utm_campaign: optionalTrimmedString(MAX_FILTER_VALUE_LENGTH, "utm_campaign"),
  attribution: z.enum(ATTRIBUTION_FILTERS).default("all"),
};

function addDateRangeRefinements<
  T extends z.ZodType<{
    preset: DatePreset;
    startDate?: string;
    endDate?: string;
  }>,
>(schema: T) {
  return schema.superRefine((data, ctx) => {
    if (data.preset === "custom") {
      if (!data.startDate) {
        ctx.addIssue({
          code: "custom",
          path: ["startDate"],
          message: "startDate is required when preset is custom.",
        });
      }
      if (!data.endDate) {
        ctx.addIssue({
          code: "custom",
          path: ["endDate"],
          message: "endDate is required when preset is custom.",
        });
      }
      if (
        data.startDate &&
        data.endDate &&
        compareDateStrings(data.startDate, data.endDate) > 0
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["startDate"],
          message: "startDate must be on or before endDate.",
        });
      }
    } else {
      if (data.startDate !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["startDate"],
          message: "startDate is only allowed when preset is custom.",
        });
      }
      if (data.endDate !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["endDate"],
          message: "endDate is only allowed when preset is custom.",
        });
      }
    }
  });
}

const strictPageField = z
  .string()
  .regex(STRICT_POSITIVE_INT_REGEX, "page must be a positive integer.")
  .default("1")
  .transform(Number)
  .refine((n) => Number.isSafeInteger(n) && n >= 1 && n <= MAX_PAGE, {
    message: `page must be between 1 and ${MAX_PAGE}.`,
  });

const strictLimitField = z
  .string()
  .regex(STRICT_POSITIVE_INT_REGEX, "limit must be one of 10, 25, 50, or 100.")
  .default("25")
  .transform(Number)
  .refine(
    (n): n is PageSizeOption =>
      (PAGE_SIZE_OPTIONS as readonly number[]).includes(n),
    {
      message: "limit must be one of 10, 25, 50, or 100.",
    },
  );

const strictHistoryLimitField = z
  .string()
  .regex(
    STRICT_POSITIVE_INT_REGEX,
    `limit must be an integer between 1 and ${HISTORY_MAX_LIMIT}.`,
  )
  .default(String(HISTORY_DEFAULT_LIMIT))
  .transform(Number)
  .refine(
    (n) => Number.isSafeInteger(n) && n >= 1 && n <= HISTORY_MAX_LIMIT,
    {
      message: `limit must be between 1 and ${HISTORY_MAX_LIMIT}.`,
    },
  );

const StatsQuerySchema = addDateRangeRefinements(
  z.object(baseFilterFields).strict(),
);

const LeadsQuerySchema = addDateRangeRefinements(
  z
    .object({
      ...baseFilterFields,
      sort: z.enum(SORT_ORDERS).default("newest"),
      page: strictPageField,
      limit: strictLimitField,
    })
    .strict(),
);

const ExportQuerySchema = addDateRangeRefinements(
  z
    .object({
      ...baseFilterFields,
      sort: z.enum(SORT_ORDERS).default("newest"),
    })
    .strict(),
);

const LeadDetailQuerySchema = addDateRangeRefinements(
  z
    .object({
      ...baseFilterFields,
      matchingPage: strictPageField,
      matchingLimit: strictHistoryLimitField,
      historyPage: strictPageField,
      historyLimit: strictHistoryLimitField,
    })
    .strict(),
);

const FilterOptionsQuerySchema = z
  .object({
    field: z.enum(SEARCHABLE_FILTER_FIELDS).optional(),
    optionSearch: optionalTrimmedString(MAX_SEARCH_LENGTH, "optionSearch"),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.optionSearch && !data.field) {
      ctx.addIssue({
        code: "custom",
        path: ["field"],
        message: "field is required when optionSearch is supplied.",
      });
    }
    if (data.field && !data.optionSearch) {
      ctx.addIssue({
        code: "custom",
        path: ["optionSearch"],
        message: "optionSearch is required when field is supplied.",
      });
    }
  });

export function isValidObjectIdString(id: string): boolean {
  return OBJECT_ID_HEX_REGEX.test(id);
}

export function validateStatsQuery(
  searchParams: URLSearchParams,
  now: Date = new Date(),
): ValidationResult<ValidatedFilterQuery> {
  const raw = parseStrictSearchParams(searchParams);
  if (!raw.ok) {
    return {
      success: false,
      message: "Duplicate query parameters are not allowed.",
      details: { [raw.key]: "Parameter was supplied more than once." },
    };
  }

  const parsed = StatsQuerySchema.safeParse(raw.record);
  if (!parsed.success) {
    return {
      success: false,
      message: "Invalid dashboard query parameters.",
      details: formatZodError(parsed.error),
    };
  }

  const dateWindow = resolveDateRangeUtc(
    parsed.data.preset,
    parsed.data.startDate,
    parsed.data.endDate,
    now,
  );

  return {
    success: true,
    data: {
      ...parsed.data,
      dateWindow,
    },
  };
}

export function validateLeadsQuery(
  searchParams: URLSearchParams,
  now: Date = new Date(),
): ValidationResult<ValidatedLeadsQuery> {
  const raw = parseStrictSearchParams(searchParams);
  if (!raw.ok) {
    return {
      success: false,
      message: "Duplicate query parameters are not allowed.",
      details: { [raw.key]: "Parameter was supplied more than once." },
    };
  }

  const parsed = LeadsQuerySchema.safeParse(raw.record);
  if (!parsed.success) {
    return {
      success: false,
      message: "Invalid lead list query parameters.",
      details: formatZodError(parsed.error),
    };
  }

  const dateWindow = resolveDateRangeUtc(
    parsed.data.preset,
    parsed.data.startDate,
    parsed.data.endDate,
    now,
  );

  return {
    success: true,
    data: {
      ...parsed.data,
      dateWindow,
    },
  };
}

export function validateExportQuery(
  searchParams: URLSearchParams,
  now: Date = new Date(),
): ValidationResult<ValidatedExportQuery> {
  const raw = parseStrictSearchParams(searchParams);
  if (!raw.ok) {
    return {
      success: false,
      message: "Duplicate query parameters are not allowed.",
      details: { [raw.key]: "Parameter was supplied more than once." },
    };
  }

  const parsed = ExportQuerySchema.safeParse(raw.record);
  if (!parsed.success) {
    return {
      success: false,
      message: "Invalid CSV export query parameters.",
      details: formatZodError(parsed.error),
    };
  }

  const dateWindow = resolveDateRangeUtc(
    parsed.data.preset,
    parsed.data.startDate,
    parsed.data.endDate,
    now,
  );

  return {
    success: true,
    data: {
      ...parsed.data,
      dateWindow,
    },
  };
}

export function validateLeadDetailQuery(
  userId: string,
  searchParams: URLSearchParams,
  now: Date = new Date(),
): ValidationResult<ValidatedLeadDetailQuery> {
  if (!isValidObjectIdString(userId)) {
    return {
      success: false,
      message: "Invalid lead identifier.",
      details: { userId: "userId must be a 24-character hex ObjectId." },
    };
  }

  const raw = parseStrictSearchParams(searchParams);
  if (!raw.ok) {
    return {
      success: false,
      message: "Duplicate query parameters are not allowed.",
      details: { [raw.key]: "Parameter was supplied more than once." },
    };
  }

  const parsed = LeadDetailQuerySchema.safeParse(raw.record);
  if (!parsed.success) {
    return {
      success: false,
      message: "Invalid lead detail query parameters.",
      details: formatZodError(parsed.error),
    };
  }

  const dateWindow = resolveDateRangeUtc(
    parsed.data.preset,
    parsed.data.startDate,
    parsed.data.endDate,
    now,
  );

  return {
    success: true,
    data: {
      ...parsed.data,
      userId,
      dateWindow,
    },
  };
}

export function validateFilterOptionsQuery(
  searchParams: URLSearchParams,
): ValidationResult<ValidatedFilterOptionsQuery> {
  const raw = parseStrictSearchParams(searchParams);
  if (!raw.ok) {
    return {
      success: false,
      message: "Duplicate query parameters are not allowed.",
      details: { [raw.key]: "Parameter was supplied more than once." },
    };
  }

  const parsed = FilterOptionsQuerySchema.safeParse(raw.record);
  if (!parsed.success) {
    return {
      success: false,
      message: "Invalid filter options query parameters.",
      details: formatZodError(parsed.error),
    };
  }

  return {
    success: true,
    data: parsed.data,
  };
}
