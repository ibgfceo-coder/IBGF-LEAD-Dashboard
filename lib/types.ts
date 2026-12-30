import type {
  AttributionFilter,
  DatePreset,
  InterestOption,
  PageSizeOption,
  SearchableFilterField,
  SortOrder,
} from "@/lib/constants";

export type DataMode = "synthetic" | "live";

export interface ApprovedUtmFields {
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
}

export interface LeadListItem {
  userId: string;
  name: string;
  email: string;
  organisation: string | null;
  country: string;
  firstCreatedAt: string;
  latestMatchingInterest: InterestOption;
  latestMatchingEnquiryAt: string;
  latestMatchingOrganisation: string | null;
  latestMatchingCountry: string;
  latestMatchingRoute: string;
  latestMatchingUtm: ApprovedUtmFields;
  matchingEnquiryCount: number;
}

export interface ResolvedDateWindow {
  preset: DatePreset;
  startDate: string;
  endDate: string;
  startUtc: string;
  endExclusiveUtc: string;
}

export type OrphanNoticeScope =
  | "active_enquiry_filters"
  | "enquiry_filters_excluding_contact_search";

export interface DashboardStatsResponse {
  dataMode: DataMode;
  timezone: "Asia/Kolkata";
  dateWindow: ResolvedDateWindow;
  uniqueLeads: number;
  matchingEnquiries: number;
  attributedEnquiries: number;
  unattributedEnquiries: number;
  distinctCountries: number;
  topCountry: {
    name: string;
    uniqueLeads: number;
    enquiries: number;
  } | null;
  dataQuality: {
    orphanedEnquiryCount: number;
    orphanNoticeScope: OrphanNoticeScope;
  };
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface LeadsListResponse {
  dataMode: DataMode;
  timezone: "Asia/Kolkata";
  dateWindow: ResolvedDateWindow;
  items: LeadListItem[];
  pagination: PaginationMeta;
}

export interface EnquiryHistoryItem {
  enquiryId: string;
  organisation: string | null;
  country: string;
  interest: InterestOption;
  message: string;
  consentAcknowledged: boolean;
  submittedAt: string;
  route: string;
  utm: ApprovedUtmFields;
  hasCapturedUtm: boolean;
  matchesActiveFilters: boolean;
}

export interface LeadDetailResponse {
  dataMode: DataMode;
  timezone: "Asia/Kolkata";
  profile: {
    userId: string;
    name: string;
    email: string;
    organisation: string | null;
    country: string;
    firstCreatedAt: string;
  };
  matchingEnquiries: {
    items: EnquiryHistoryItem[];
    pagination: PaginationMeta;
  };
  allHistory: {
    items: EnquiryHistoryItem[];
    pagination: PaginationMeta;
  };
}

export interface FilterOptionGroup {
  values: string[];
  totalDistinct: number;
  truncated: boolean;
  limit: number;
}

export interface FilterOptionsResponse {
  dataMode: DataMode;
  interests: readonly InterestOption[];
  countries: FilterOptionGroup;
  utm_source: FilterOptionGroup;
  utm_medium: FilterOptionGroup;
  utm_campaign: FilterOptionGroup;
}

export interface FilterOptionSearchResponse {
  dataMode: DataMode;
  field: SearchableFilterField;
  query: string;
  values: string[];
  totalMatches: number;
  truncated: boolean;
  limit: number;
}

export interface DashboardQueryState {
  preset: DatePreset;
  startDate: string;
  endDate: string;
  q: string;
  country: string;
  interest: InterestOption | "";
  utm_source: string;
  utm_medium: string;
  utm_campaign: string;
  attribution: AttributionFilter;
  sort: SortOrder;
  page: number;
  limit: PageSizeOption;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: Record<string, string>;
  };
}
