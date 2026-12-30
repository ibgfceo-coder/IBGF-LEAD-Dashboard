export const REPORTING_TIMEZONE = "Asia/Kolkata" as const;

export const INTEREST_OPTIONS = [
  "Federation membership",
  "Athlete & coaching development",
  "Host destination",
  "Business partnership",
  "Media & commercial rights",
  "Games updates",
  "General enquiry",
] as const;

export type InterestOption = (typeof INTEREST_OPTIONS)[number];

export const APPROVED_UTM_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
] as const;

export type ApprovedUtmKey = (typeof APPROVED_UTM_KEYS)[number];

export const DATE_PRESETS = ["today", "7days", "custom"] as const;
export type DatePreset = (typeof DATE_PRESETS)[number];

export const ATTRIBUTION_FILTERS = ["all", "captured", "none"] as const;
export type AttributionFilter = (typeof ATTRIBUTION_FILTERS)[number];

export const SORT_ORDERS = ["newest", "oldest"] as const;
export type SortOrder = (typeof SORT_ORDERS)[number];

export const SEARCHABLE_FILTER_FIELDS = [
  "country",
  "utm_source",
  "utm_medium",
  "utm_campaign",
] as const;
export type SearchableFilterField = (typeof SEARCHABLE_FILTER_FIELDS)[number];

export const PAGE_SIZE_OPTIONS = [10, 25, 50, 100] as const;
export type PageSizeOption = (typeof PAGE_SIZE_OPTIONS)[number];

export const MAX_PAGE = 10_000;
export const MAX_SEARCH_LENGTH = 100;
export const MAX_FILTER_VALUE_LENGTH = 120;
export const FILTER_OPTIONS_LIMIT = 200;
export const FILTER_OPTION_SEARCH_LIMIT = 50;
export const HISTORY_DEFAULT_LIMIT = 20;
export const HISTORY_MAX_LIMIT = 50;
export const CSV_EXPORT_MAX_ROWS = 1_000;

export const QUERY_MAX_TIME_MS = 10_000;
export const DB_SERVER_SELECTION_TIMEOUT_MS = 5_000;
export const DB_SOCKET_TIMEOUT_MS = 15_000;

export const COLLECTIONS = {
  users: "users",
  businessInfos: "business_infos",
  utmCampaigns: "utm_campaigns",
} as const;
