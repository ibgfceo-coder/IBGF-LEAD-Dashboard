import {
  CSV_EXPORT_MAX_ROWS,
  FILTER_OPTION_SEARCH_LIMIT,
  FILTER_OPTIONS_LIMIT,
  INTEREST_OPTIONS,
  REPORTING_TIMEZONE,
  type SearchableFilterField,
} from "@/lib/constants";
import type {
  ApprovedUtmFields,
  DashboardStatsResponse,
  EnquiryHistoryItem,
  FilterOptionGroup,
  FilterOptionSearchResponse,
  FilterOptionsResponse,
  LeadDetailResponse,
  LeadListItem,
  LeadsListResponse,
  OrphanNoticeScope,
} from "@/lib/types";
import { ExportLimitExceededError } from "@/server/mongo-pipelines";
import {
  createDefaultSyntheticDataset,
  type RawSyntheticBusinessInfo,
  type RawSyntheticUser,
  type RawSyntheticUtmCampaign,
  type SyntheticDataset,
} from "@/server/synthetic-fixtures";
import {
  escapeRegex,
  type ValidatedExportQuery,
  type ValidatedFilterQuery,
  type ValidatedLeadDetailQuery,
  type ValidatedLeadsQuery,
} from "@/server/validation";

function safeTrimmedString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function safeNullableString(value: unknown): string | null {
  const trimmed = safeTrimmedString(value);
  return trimmed.length > 0 ? trimmed : null;
}

interface NormalizedEnquiry {
  enquiry: RawSyntheticBusinessInfo;
  user: RawSyntheticUser | null;
  hasValidUser: boolean;
  safeCountry: string;
  safeOrganisation: string | null;
  safeRoute: string;
  utm: ApprovedUtmFields;
  hasCapturedUtm: boolean;
  userName: string;
  userEmail: string;
  userOrganisation: string | null;
  userCountry: string;
}

function normalizeDatasetRecords(
  dataset: SyntheticDataset,
): NormalizedEnquiry[] {
  const userById = new Map<string, RawSyntheticUser>();
  for (const user of dataset.users) {
    userById.set(user._id, user);
  }

  const campaignByBusinessId = new Map<string, RawSyntheticUtmCampaign>();
  for (const campaign of dataset.utmCampaigns) {
    campaignByBusinessId.set(campaign.businessInfoId, campaign);
  }

  return dataset.businessInfos.map((enquiry) => {
    const campaign = campaignByBusinessId.get(enquiry._id);
    const user = userById.get(enquiry.userId) ?? null;

    const userName = safeTrimmedString(user?.name);
    const userEmail = safeTrimmedString(user?.email);
    const userOrganisation = safeNullableString(user?.organisation);
    const userCountry = safeTrimmedString(user?.country);
    const hasValidUser = Boolean(user && userName && userEmail);

    const utm: ApprovedUtmFields = {
      utm_source: safeNullableString(campaign?.utm_source),
      utm_medium: safeNullableString(campaign?.utm_medium),
      utm_campaign: safeNullableString(campaign?.utm_campaign),
      utm_content: safeNullableString(campaign?.utm_content),
      utm_term: safeNullableString(campaign?.utm_term),
    };

    const hasCapturedUtm =
      utm.utm_source !== null ||
      utm.utm_medium !== null ||
      utm.utm_campaign !== null ||
      utm.utm_content !== null ||
      utm.utm_term !== null;

    const safeRoute = safeNullableString(campaign?.route) ?? "/";

    return {
      enquiry,
      user,
      hasValidUser,
      safeCountry: safeTrimmedString(enquiry.country),
      safeOrganisation: safeNullableString(enquiry.organisation),
      safeRoute,
      utm,
      hasCapturedUtm,
      userName,
      userEmail,
      userOrganisation,
      userCountry,
    };
  });
}

function matchesEnquiryLevelFilters(
  record: NormalizedEnquiry,
  query: ValidatedFilterQuery,
): boolean {
  const ts = record.enquiry.createdAt.getTime();
  if (
    ts < query.dateWindow.startUtc.getTime() ||
    ts >= query.dateWindow.endExclusiveUtc.getTime()
  ) {
    return false;
  }

  if (query.interest && record.enquiry.interest !== query.interest) {
    return false;
  }

  if (query.country && record.safeCountry !== query.country) {
    return false;
  }

  if (query.utm_source && record.utm.utm_source !== query.utm_source) {
    return false;
  }

  if (query.utm_medium && record.utm.utm_medium !== query.utm_medium) {
    return false;
  }

  if (query.utm_campaign && record.utm.utm_campaign !== query.utm_campaign) {
    return false;
  }

  if (query.attribution === "captured" && !record.hasCapturedUtm) {
    return false;
  }

  if (query.attribution === "none" && record.hasCapturedUtm) {
    return false;
  }

  return true;
}

function matchesContactSearch(record: NormalizedEnquiry, q: string): boolean {
  const regex = new RegExp(escapeRegex(q), "i");
  return (
    regex.test(record.userName) ||
    regex.test(record.userEmail) ||
    (record.userOrganisation !== null && regex.test(record.userOrganisation)) ||
    (record.safeOrganisation !== null && regex.test(record.safeOrganisation))
  );
}

function compareDescByDateThenId(
  a: { createdAt: Date; id: string },
  b: { createdAt: Date; id: string },
): number {
  const diff = b.createdAt.getTime() - a.createdAt.getTime();
  if (diff !== 0) return diff;
  return b.id.localeCompare(a.id);
}

function groupValidRecordsByUser(
  validRecords: NormalizedEnquiry[],
  sortOrder: "newest" | "oldest",
): LeadListItem[] {
  // Deterministic latest matching enquiry per user
  const sortedEnquiries = [...validRecords].sort((a, b) =>
    compareDescByDateThenId(
      { createdAt: a.enquiry.createdAt, id: a.enquiry._id },
      { createdAt: b.enquiry.createdAt, id: b.enquiry._id },
    ),
  );

  const grouped = new Map<string, LeadListItem>();

  for (const record of sortedEnquiries) {
    if (!record.user) continue;
    const existing = grouped.get(record.user._id);
    if (!existing) {
      grouped.set(record.user._id, {
        userId: record.user._id,
        name: record.userName,
        email: record.userEmail,
        organisation: record.userOrganisation,
        country: record.userCountry,
        firstCreatedAt: record.user.createdAt.toISOString(),
        latestMatchingInterest: record.enquiry.interest,
        latestMatchingEnquiryAt: record.enquiry.createdAt.toISOString(),
        latestMatchingOrganisation: record.safeOrganisation,
        latestMatchingCountry: record.safeCountry,
        latestMatchingRoute: record.safeRoute,
        latestMatchingUtm: { ...record.utm },
        matchingEnquiryCount: 1,
      });
    } else {
      existing.matchingEnquiryCount += 1;
    }
  }

  const rows = Array.from(grouped.values());
  const dir = sortOrder === "newest" ? -1 : 1;

  rows.sort((a, b) => {
    const diff =
      new Date(a.latestMatchingEnquiryAt).getTime() -
      new Date(b.latestMatchingEnquiryAt).getTime();
    if (diff !== 0) return diff * dir;
    return a.userId.localeCompare(b.userId) * dir;
  });

  return rows;
}

export function querySyntheticStats(
  query: ValidatedFilterQuery,
  dataset: SyntheticDataset = createDefaultSyntheticDataset(),
): DashboardStatsResponse {
  const normalized = normalizeDatasetRecords(dataset);
  const enquiryMatches = normalized.filter((r) =>
    matchesEnquiryLevelFilters(r, query),
  );

  const orphanedEnquiryCount = enquiryMatches.filter(
    (r) => !r.hasValidUser,
  ).length;

  const validMatches = enquiryMatches.filter(
    (r) => r.hasValidUser && (!query.q || matchesContactSearch(r, query.q)),
  );

  const uniqueUserIds = new Set<string>();
  let attributedEnquiries = 0;
  let unattributedEnquiries = 0;

  const countryStats = new Map<
    string,
    { enquiries: number; userIds: Set<string> }
  >();

  for (const record of validMatches) {
    if (!record.user) continue;
    uniqueUserIds.add(record.user._id);
    if (record.hasCapturedUtm) {
      attributedEnquiries += 1;
    } else {
      unattributedEnquiries += 1;
    }

    if (record.safeCountry) {
      const entry = countryStats.get(record.safeCountry) ?? {
        enquiries: 0,
        userIds: new Set<string>(),
      };
      entry.enquiries += 1;
      entry.userIds.add(record.user._id);
      countryStats.set(record.safeCountry, entry);
    }
  }

  const rankedCountries = Array.from(countryStats.entries())
    .map(([name, info]) => ({
      name,
      uniqueLeads: info.userIds.size,
      enquiries: info.enquiries,
    }))
    .sort((a, b) => {
      if (b.uniqueLeads !== a.uniqueLeads) return b.uniqueLeads - a.uniqueLeads;
      if (b.enquiries !== a.enquiries) return b.enquiries - a.enquiries;
      return a.name.localeCompare(b.name);
    });

  const orphanNoticeScope: OrphanNoticeScope = query.q
    ? "enquiry_filters_excluding_contact_search"
    : "active_enquiry_filters";

  return {
    dataMode: "synthetic",
    timezone: REPORTING_TIMEZONE,
    dateWindow: {
      preset: query.dateWindow.preset,
      startDate: query.dateWindow.startDate,
      endDate: query.dateWindow.endDate,
      startUtc: query.dateWindow.startUtc.toISOString(),
      endExclusiveUtc: query.dateWindow.endExclusiveUtc.toISOString(),
    },
    uniqueLeads: uniqueUserIds.size,
    matchingEnquiries: validMatches.length,
    attributedEnquiries,
    unattributedEnquiries,
    distinctCountries: rankedCountries.length,
    topCountry: rankedCountries[0] ?? null,
    dataQuality: {
      orphanedEnquiryCount,
      orphanNoticeScope,
    },
  };
}

export function querySyntheticLeads(
  query: ValidatedLeadsQuery,
  dataset: SyntheticDataset = createDefaultSyntheticDataset(),
): LeadsListResponse {
  const normalized = normalizeDatasetRecords(dataset);
  const validMatches = normalized.filter(
    (r) =>
      r.hasValidUser &&
      matchesEnquiryLevelFilters(r, query) &&
      (!query.q || matchesContactSearch(r, query.q)),
  );

  const grouped = groupValidRecordsByUser(validMatches, query.sort);
  const total = grouped.length;
  const start = (query.page - 1) * query.limit;
  const items = grouped.slice(start, start + query.limit);

  return {
    dataMode: "synthetic",
    timezone: REPORTING_TIMEZONE,
    dateWindow: {
      preset: query.dateWindow.preset,
      startDate: query.dateWindow.startDate,
      endDate: query.dateWindow.endDate,
      startUtc: query.dateWindow.startUtc.toISOString(),
      endExclusiveUtc: query.dateWindow.endExclusiveUtc.toISOString(),
    },
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
    },
  };
}

export function querySyntheticExportLeads(
  query: ValidatedExportQuery,
  dataset: SyntheticDataset = createDefaultSyntheticDataset(),
): LeadListItem[] {
  const normalized = normalizeDatasetRecords(dataset);
  const validMatches = normalized.filter(
    (r) =>
      r.hasValidUser &&
      matchesEnquiryLevelFilters(r, query) &&
      (!query.q || matchesContactSearch(r, query.q)),
  );

  const grouped = groupValidRecordsByUser(validMatches, query.sort);
  const bounded = grouped.slice(0, CSV_EXPORT_MAX_ROWS + 1);
  if (bounded.length > CSV_EXPORT_MAX_ROWS) {
    throw new ExportLimitExceededError();
  }

  return bounded;
}

function buildDistinctOptionGroup(
  rawValues: unknown[],
  limit: number,
  optionSearch?: string,
): FilterOptionGroup {
  const searchRegex = optionSearch
    ? new RegExp(escapeRegex(optionSearch), "i")
    : null;
  const counts = new Map<string, number>();

  for (const raw of rawValues) {
    const cleaned = safeTrimmedString(raw);
    if (!cleaned) continue;
    if (searchRegex && !searchRegex.test(cleaned)) continue;
    counts.set(cleaned, (counts.get(cleaned) ?? 0) + 1);
  }

  const ranked = Array.from(counts.entries()).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return a[0].localeCompare(b[0]);
  });

  const totalDistinct = ranked.length;
  const values = ranked.slice(0, limit).map(([val]) => val);

  return {
    values,
    totalDistinct,
    truncated: totalDistinct > values.length,
    limit,
  };
}

export function querySyntheticFilterOptions(
  dataset: SyntheticDataset = createDefaultSyntheticDataset(),
): FilterOptionsResponse {
  return {
    dataMode: "synthetic",
    interests: INTEREST_OPTIONS,
    countries: buildDistinctOptionGroup(
      dataset.businessInfos.map((b) => b.country),
      FILTER_OPTIONS_LIMIT,
    ),
    utm_source: buildDistinctOptionGroup(
      dataset.utmCampaigns.map((c) => c.utm_source),
      FILTER_OPTIONS_LIMIT,
    ),
    utm_medium: buildDistinctOptionGroup(
      dataset.utmCampaigns.map((c) => c.utm_medium),
      FILTER_OPTIONS_LIMIT,
    ),
    utm_campaign: buildDistinctOptionGroup(
      dataset.utmCampaigns.map((c) => c.utm_campaign),
      FILTER_OPTIONS_LIMIT,
    ),
  };
}

export function querySyntheticFilterOptionSearch(
  field: SearchableFilterField,
  optionSearch: string,
  dataset: SyntheticDataset = createDefaultSyntheticDataset(),
): FilterOptionSearchResponse {
  const rawValues =
    field === "country"
      ? dataset.businessInfos.map((b) => b.country)
      : dataset.utmCampaigns.map((c) => c[field]);

  const group = buildDistinctOptionGroup(
    rawValues,
    FILTER_OPTION_SEARCH_LIMIT,
    optionSearch,
  );

  return {
    dataMode: "synthetic",
    field,
    query: optionSearch,
    values: group.values,
    totalMatches: group.totalDistinct,
    truncated: group.truncated,
    limit: group.limit,
  };
}

export function querySyntheticLeadDetail(
  query: ValidatedLeadDetailQuery,
  dataset: SyntheticDataset = createDefaultSyntheticDataset(),
): LeadDetailResponse | null {
  const user = dataset.users.find((u) => u._id === query.userId);
  if (!user) {
    return null;
  }

  const normalized = normalizeDatasetRecords(dataset)
    .filter((r) => r.enquiry.userId === query.userId)
    .sort((a, b) =>
      compareDescByDateThenId(
        { createdAt: a.enquiry.createdAt, id: a.enquiry._id },
        { createdAt: b.enquiry.createdAt, id: b.enquiry._id },
      ),
    );

  const allItems: EnquiryHistoryItem[] = normalized.map((record) => {
    const matches =
      matchesEnquiryLevelFilters(record, query) &&
      (!query.q || matchesContactSearch(record, query.q));

    return {
      enquiryId: record.enquiry._id,
      organisation: record.safeOrganisation,
      country: record.safeCountry,
      interest: record.enquiry.interest,
      message: record.enquiry.message,
      consentAcknowledged: Boolean(record.enquiry.consent),
      submittedAt: record.enquiry.createdAt.toISOString(),
      route: record.safeRoute,
      utm: { ...record.utm },
      hasCapturedUtm: record.hasCapturedUtm,
      matchesActiveFilters: matches,
    };
  });

  const matchingAll = allItems.filter((item) => item.matchesActiveFilters);

  const matchingStart = (query.matchingPage - 1) * query.matchingLimit;
  const historyStart = (query.historyPage - 1) * query.historyLimit;

  return {
    dataMode: "synthetic",
    timezone: REPORTING_TIMEZONE,
    profile: {
      userId: user._id,
      name: safeTrimmedString(user.name),
      email: safeTrimmedString(user.email),
      organisation: safeNullableString(user.organisation),
      country: safeTrimmedString(user.country),
      firstCreatedAt: user.createdAt.toISOString(),
    },
    matchingEnquiries: {
      items: matchingAll.slice(
        matchingStart,
        matchingStart + query.matchingLimit,
      ),
      pagination: {
        page: query.matchingPage,
        limit: query.matchingLimit,
        total: matchingAll.length,
        totalPages:
          matchingAll.length === 0
            ? 0
            : Math.ceil(matchingAll.length / query.matchingLimit),
      },
    },
    allHistory: {
      items: allItems.slice(historyStart, historyStart + query.historyLimit),
      pagination: {
        page: query.historyPage,
        limit: query.historyLimit,
        total: allItems.length,
        totalPages:
          allItems.length === 0
            ? 0
            : Math.ceil(allItems.length / query.historyLimit),
      },
    },
  };
}
