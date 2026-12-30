import { ObjectId, type Db, type Document } from "mongodb";
import {
  COLLECTIONS,
  CSV_EXPORT_MAX_ROWS,
  FILTER_OPTION_SEARCH_LIMIT,
  FILTER_OPTIONS_LIMIT,
  INTEREST_OPTIONS,
  QUERY_MAX_TIME_MS,
  REPORTING_TIMEZONE,
  type InterestOption,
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
import {
  escapeRegex,
  type ValidatedExportQuery,
  type ValidatedFilterQuery,
  type ValidatedLeadDetailQuery,
  type ValidatedLeadsQuery,
} from "@/server/validation";

export class ExportLimitExceededError extends Error {
  readonly code = "EXPORT_LIMIT_EXCEEDED";

  constructor() {
    super(
      `More than ${CSV_EXPORT_MAX_ROWS.toLocaleString("en-US")} matching leads found. Narrow your date range or filters to export up to ${CSV_EXPORT_MAX_ROWS.toLocaleString("en-US")} leads.`,
    );
    this.name = "ExportLimitExceededError";
  }
}

function safeTrimmedStringExpr(fieldRef: string): Document {
  return {
    $cond: [
      { $eq: [{ $type: fieldRef }, "string"] },
      { $trim: { input: fieldRef } },
      "",
    ],
  };
}

function safeNullableStringExpr(fieldRef: string): Document {
  return {
    $let: {
      vars: { trimmed: safeTrimmedStringExpr(fieldRef) },
      in: {
        $cond: [{ $gt: [{ $strLenCP: "$$trimmed" }, 0] }, "$$trimmed", null],
      },
    },
  };
}

/**
 * Builds the shared enquiry + single-touchpoint UTM + user join stages.
 * Enforces BSON string-type checks before any string operator and keeps
 * only approved fields (no status, clientIp, userAgent, click IDs, or raw docs).
 */
export function buildEnquiryEnrichmentStages(
  query: ValidatedFilterQuery,
): Document[] {
  const initialMatch: Document = {
    createdAt: {
      $gte: query.dateWindow.startUtc,
      $lt: query.dateWindow.endExclusiveUtc,
    },
  };

  if (query.interest) {
    initialMatch.interest = query.interest;
  }

  if (query.country) {
    initialMatch.country = query.country;
  }

  const stages: Document[] = [
    { $match: initialMatch },
    {
      $lookup: {
        from: COLLECTIONS.utmCampaigns,
        localField: "_id",
        foreignField: "businessInfoId",
        as: "campaignDoc",
      },
    },
    {
      $unwind: {
        path: "$campaignDoc",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $addFields: {
        safeCountry: safeTrimmedStringExpr("$country"),
        safeOrganisation: safeNullableStringExpr("$organisation"),
        safeRoute: {
          $let: {
            vars: { trimmed: safeTrimmedStringExpr("$campaignDoc.route") },
            in: {
              $cond: [
                { $gt: [{ $strLenCP: "$$trimmed" }, 0] },
                "$$trimmed",
                "/",
              ],
            },
          },
        },
        safeUtmSource: safeNullableStringExpr("$campaignDoc.utm_source"),
        safeUtmMedium: safeNullableStringExpr("$campaignDoc.utm_medium"),
        safeUtmCampaign: safeNullableStringExpr("$campaignDoc.utm_campaign"),
        safeUtmContent: safeNullableStringExpr("$campaignDoc.utm_content"),
        safeUtmTerm: safeNullableStringExpr("$campaignDoc.utm_term"),
      },
    },
    {
      $addFields: {
        hasCapturedUtm: {
          $or: [
            { $ne: ["$safeUtmSource", null] },
            { $ne: ["$safeUtmMedium", null] },
            { $ne: ["$safeUtmCampaign", null] },
            { $ne: ["$safeUtmContent", null] },
            { $ne: ["$safeUtmTerm", null] },
          ],
        },
      },
    },
  ];

  // Apply UTM and attribution filters on the SAME enquiry/touchpoint before user grouping.
  const touchpointMatch: Document = {};
  if (query.utm_source) {
    touchpointMatch.safeUtmSource = query.utm_source;
  }
  if (query.utm_medium) {
    touchpointMatch.safeUtmMedium = query.utm_medium;
  }
  if (query.utm_campaign) {
    touchpointMatch.safeUtmCampaign = query.utm_campaign;
  }
  if (query.attribution === "captured") {
    touchpointMatch.hasCapturedUtm = true;
  } else if (query.attribution === "none") {
    touchpointMatch.hasCapturedUtm = false;
  }

  if (Object.keys(touchpointMatch).length > 0) {
    stages.push({ $match: touchpointMatch });
  }

  stages.push(
    {
      $lookup: {
        from: COLLECTIONS.users,
        localField: "userId",
        foreignField: "_id",
        as: "userDoc",
      },
    },
    {
      $unwind: {
        path: "$userDoc",
        preserveNullAndEmptyArrays: true,
      },
    },
    {
      $addFields: {
        hasValidUser: {
          $and: [
            { $eq: [{ $type: "$userDoc._id" }, "objectId"] },
            { $eq: [{ $type: "$userDoc.email" }, "string"] },
            { $eq: [{ $type: "$userDoc.name" }, "string"] },
          ],
        },
        safeUserName: safeTrimmedStringExpr("$userDoc.name"),
        safeUserEmail: safeTrimmedStringExpr("$userDoc.email"),
        safeUserOrganisation: safeNullableStringExpr("$userDoc.organisation"),
        safeUserCountry: safeTrimmedStringExpr("$userDoc.country"),
      },
    },
  );

  return stages;
}

function buildContactSearchMatchStage(q: string): Document {
  const regex = escapeRegex(q);
  return {
    $match: {
      $or: [
        { safeUserName: { $regex: regex, $options: "i" } },
        { safeUserEmail: { $regex: regex, $options: "i" } },
        { safeUserOrganisation: { $regex: regex, $options: "i" } },
        { safeOrganisation: { $regex: regex, $options: "i" } },
      ],
    },
  };
}

function buildGroupByUserStages(sortOrder: "newest" | "oldest"): Document[] {
  const dir = sortOrder === "newest" ? -1 : 1;
  return [
    { $sort: { createdAt: -1, _id: -1 } },
    {
      $group: {
        _id: "$userDoc._id",
        name: { $first: "$safeUserName" },
        email: { $first: "$safeUserEmail" },
        organisation: { $first: "$safeUserOrganisation" },
        country: { $first: "$safeUserCountry" },
        firstCreatedAt: { $first: "$userDoc.createdAt" },
        latestMatchingInterest: { $first: "$interest" },
        latestMatchingEnquiryAt: { $first: "$createdAt" },
        latestMatchingOrganisation: { $first: "$safeOrganisation" },
        latestMatchingCountry: { $first: "$safeCountry" },
        latestMatchingRoute: { $first: "$safeRoute" },
        latestMatchingUtm: {
          $first: {
            utm_source: "$safeUtmSource",
            utm_medium: "$safeUtmMedium",
            utm_campaign: "$safeUtmCampaign",
            utm_content: "$safeUtmContent",
            utm_term: "$safeUtmTerm",
          },
        },
        matchingEnquiryCount: { $sum: 1 },
      },
    },
    {
      $sort: {
        latestMatchingEnquiryAt: dir,
        _id: dir,
      },
    },
  ];
}

export function buildStatsPipeline(query: ValidatedFilterQuery): Document[] {
  const baseStages = buildEnquiryEnrichmentStages(query);
  const validEnquiryStages: Document[] = [
    { $match: { hasValidUser: true } },
    ...(query.q ? [buildContactSearchMatchStage(query.q)] : []),
  ];

  return [
    ...baseStages,
    {
      $facet: {
        validEnquiries: [
          ...validEnquiryStages,
          {
            $group: {
              _id: null,
              matchingEnquiries: { $sum: 1 },
              attributedEnquiries: {
                $sum: { $cond: ["$hasCapturedUtm", 1, 0] },
              },
              unattributedEnquiries: {
                $sum: { $cond: ["$hasCapturedUtm", 0, 1] },
              },
              uniqueUserIds: { $addToSet: "$userDoc._id" },
            },
          },
          {
            $project: {
              _id: 0,
              matchingEnquiries: 1,
              attributedEnquiries: 1,
              unattributedEnquiries: 1,
              uniqueLeads: { $size: "$uniqueUserIds" },
            },
          },
        ],
        countries: [
          ...validEnquiryStages,
          { $match: { safeCountry: { $ne: "" } } },
          {
            $group: {
              _id: "$safeCountry",
              enquiries: { $sum: 1 },
              uniqueUserIds: { $addToSet: "$userDoc._id" },
            },
          },
          {
            $project: {
              _id: 0,
              name: "$_id",
              enquiries: 1,
              uniqueLeads: { $size: "$uniqueUserIds" },
            },
          },
          { $sort: { uniqueLeads: -1, enquiries: -1, name: 1 } },
        ],
        orphans: [
          { $match: { hasValidUser: false } },
          { $count: "count" },
        ],
      },
    },
  ];
}

export function buildLeadsListPipeline(query: ValidatedLeadsQuery): Document[] {
  const skip = (query.page - 1) * query.limit;
  return [
    ...buildEnquiryEnrichmentStages(query),
    { $match: { hasValidUser: true } },
    ...(query.q ? [buildContactSearchMatchStage(query.q)] : []),
    ...buildGroupByUserStages(query.sort),
    {
      $facet: {
        metadata: [{ $count: "total" }],
        items: [{ $skip: skip }, { $limit: query.limit }],
      },
    },
  ];
}

export function buildExportPipeline(query: ValidatedExportQuery): Document[] {
  return [
    ...buildEnquiryEnrichmentStages(query),
    { $match: { hasValidUser: true } },
    ...(query.q ? [buildContactSearchMatchStage(query.q)] : []),
    ...buildGroupByUserStages(query.sort),
    { $limit: CSV_EXPORT_MAX_ROWS + 1 },
  ];
}

export function buildDistinctStringFieldPipeline(
  fieldName: string,
  limit: number,
  optionSearch?: string,
): Document[] {
  const stages: Document[] = [
    {
      $project: {
        _id: 0,
        val: safeTrimmedStringExpr(`$${fieldName}`),
      },
    },
    { $match: { val: { $ne: "" } } },
  ];

  if (optionSearch) {
    stages.push({
      $match: {
        val: { $regex: escapeRegex(optionSearch), $options: "i" },
      },
    });
  }

  stages.push(
    {
      $group: {
        _id: "$val",
        count: { $sum: 1 },
      },
    },
    { $sort: { count: -1, _id: 1 } },
    {
      $facet: {
        metadata: [{ $count: "total" }],
        items: [{ $limit: limit }, { $project: { _id: 0, value: "$_id" } }],
      },
    },
  );

  return stages;
}

function toIso(value: unknown): string {
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "string") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return new Date(0).toISOString();
}

function mapAggLeadItem(doc: Document): LeadListItem {
  const rawUtm = (doc.latestMatchingUtm ?? {}) as Partial<ApprovedUtmFields>;
  return {
    userId: String(doc._id),
    name: typeof doc.name === "string" ? doc.name : "",
    email: typeof doc.email === "string" ? doc.email : "",
    organisation: typeof doc.organisation === "string" ? doc.organisation : null,
    country: typeof doc.country === "string" ? doc.country : "",
    firstCreatedAt: toIso(doc.firstCreatedAt),
    latestMatchingInterest: doc.latestMatchingInterest as InterestOption,
    latestMatchingEnquiryAt: toIso(doc.latestMatchingEnquiryAt),
    latestMatchingOrganisation:
      typeof doc.latestMatchingOrganisation === "string"
        ? doc.latestMatchingOrganisation
        : null,
    latestMatchingCountry:
      typeof doc.latestMatchingCountry === "string"
        ? doc.latestMatchingCountry
        : "",
    latestMatchingRoute:
      typeof doc.latestMatchingRoute === "string"
        ? doc.latestMatchingRoute
        : "/",
    latestMatchingUtm: {
      utm_source: rawUtm.utm_source ?? null,
      utm_medium: rawUtm.utm_medium ?? null,
      utm_campaign: rawUtm.utm_campaign ?? null,
      utm_content: rawUtm.utm_content ?? null,
      utm_term: rawUtm.utm_term ?? null,
    },
    matchingEnquiryCount:
      typeof doc.matchingEnquiryCount === "number"
        ? doc.matchingEnquiryCount
        : 0,
  };
}

export async function queryLiveStats(
  db: Db,
  query: ValidatedFilterQuery,
): Promise<DashboardStatsResponse> {
  const pipeline = buildStatsPipeline(query);
  const [result] = await db
    .collection(COLLECTIONS.businessInfos)
    .aggregate(pipeline, { maxTimeMS: QUERY_MAX_TIME_MS })
    .toArray();

  const summary = result?.validEnquiries?.[0] as
    | {
        uniqueLeads: number;
        matchingEnquiries: number;
        attributedEnquiries: number;
        unattributedEnquiries: number;
      }
    | undefined;

  const countries = (result?.countries ?? []) as Array<{
    name: string;
    uniqueLeads: number;
    enquiries: number;
  }>;

  const orphanedEnquiryCount =
    (result?.orphans?.[0]?.count as number | undefined) ?? 0;

  const orphanNoticeScope: OrphanNoticeScope = query.q
    ? "enquiry_filters_excluding_contact_search"
    : "active_enquiry_filters";

  return {
    dataMode: "live",
    timezone: REPORTING_TIMEZONE,
    dateWindow: {
      preset: query.dateWindow.preset,
      startDate: query.dateWindow.startDate,
      endDate: query.dateWindow.endDate,
      startUtc: query.dateWindow.startUtc.toISOString(),
      endExclusiveUtc: query.dateWindow.endExclusiveUtc.toISOString(),
    },
    uniqueLeads: summary?.uniqueLeads ?? 0,
    matchingEnquiries: summary?.matchingEnquiries ?? 0,
    attributedEnquiries: summary?.attributedEnquiries ?? 0,
    unattributedEnquiries: summary?.unattributedEnquiries ?? 0,
    distinctCountries: countries.length,
    topCountry: countries[0] ?? null,
    dataQuality: {
      orphanedEnquiryCount,
      orphanNoticeScope,
    },
  };
}

export async function queryLiveLeads(
  db: Db,
  query: ValidatedLeadsQuery,
): Promise<LeadsListResponse> {
  const pipeline = buildLeadsListPipeline(query);
  const [result] = await db
    .collection(COLLECTIONS.businessInfos)
    .aggregate(pipeline, { maxTimeMS: QUERY_MAX_TIME_MS })
    .toArray();

  const total = (result?.metadata?.[0]?.total as number | undefined) ?? 0;
  const rawItems = (result?.items ?? []) as Document[];

  return {
    dataMode: "live",
    timezone: REPORTING_TIMEZONE,
    dateWindow: {
      preset: query.dateWindow.preset,
      startDate: query.dateWindow.startDate,
      endDate: query.dateWindow.endDate,
      startUtc: query.dateWindow.startUtc.toISOString(),
      endExclusiveUtc: query.dateWindow.endExclusiveUtc.toISOString(),
    },
    items: rawItems.map(mapAggLeadItem),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
    },
  };
}

export async function queryLiveExportLeads(
  db: Db,
  query: ValidatedExportQuery,
): Promise<LeadListItem[]> {
  const pipeline = buildExportPipeline(query);
  const rawItems = await db
    .collection(COLLECTIONS.businessInfos)
    .aggregate(pipeline, { maxTimeMS: QUERY_MAX_TIME_MS })
    .toArray();

  if (rawItems.length > CSV_EXPORT_MAX_ROWS) {
    throw new ExportLimitExceededError();
  }

  return rawItems.map(mapAggLeadItem);
}

async function queryLiveOptionGroup(
  db: Db,
  collectionName: string,
  fieldName: string,
  limit: number,
  optionSearch?: string,
): Promise<FilterOptionGroup> {
  const pipeline = buildDistinctStringFieldPipeline(
    fieldName,
    limit,
    optionSearch,
  );
  const [result] = await db
    .collection(collectionName)
    .aggregate(pipeline, { maxTimeMS: QUERY_MAX_TIME_MS })
    .toArray();

  const totalDistinct =
    (result?.metadata?.[0]?.total as number | undefined) ?? 0;
  const values = ((result?.items ?? []) as Array<{ value: string }>).map(
    (item) => item.value,
  );

  return {
    values,
    totalDistinct,
    truncated: totalDistinct > values.length,
    limit,
  };
}

export async function queryLiveFilterOptions(
  db: Db,
): Promise<FilterOptionsResponse> {
  const [countries, utm_source, utm_medium, utm_campaign] = await Promise.all([
    queryLiveOptionGroup(
      db,
      COLLECTIONS.businessInfos,
      "country",
      FILTER_OPTIONS_LIMIT,
    ),
    queryLiveOptionGroup(
      db,
      COLLECTIONS.utmCampaigns,
      "utm_source",
      FILTER_OPTIONS_LIMIT,
    ),
    queryLiveOptionGroup(
      db,
      COLLECTIONS.utmCampaigns,
      "utm_medium",
      FILTER_OPTIONS_LIMIT,
    ),
    queryLiveOptionGroup(
      db,
      COLLECTIONS.utmCampaigns,
      "utm_campaign",
      FILTER_OPTIONS_LIMIT,
    ),
  ]);

  return {
    dataMode: "live",
    interests: INTEREST_OPTIONS,
    countries,
    utm_source,
    utm_medium,
    utm_campaign,
  };
}

export async function queryLiveFilterOptionSearch(
  db: Db,
  field: SearchableFilterField,
  optionSearch: string,
): Promise<FilterOptionSearchResponse> {
  const collectionName =
    field === "country" ? COLLECTIONS.businessInfos : COLLECTIONS.utmCampaigns;
  const group = await queryLiveOptionGroup(
    db,
    collectionName,
    field,
    FILTER_OPTION_SEARCH_LIMIT,
    optionSearch,
  );

  return {
    dataMode: "live",
    field,
    query: optionSearch,
    values: group.values,
    totalMatches: group.totalDistinct,
    truncated: group.truncated,
    limit: group.limit,
  };
}

function mapAggHistoryItem(doc: Document): EnquiryHistoryItem {
  return {
    enquiryId: String(doc._id),
    organisation:
      typeof doc.safeOrganisation === "string" ? doc.safeOrganisation : null,
    country: typeof doc.safeCountry === "string" ? doc.safeCountry : "",
    interest: doc.interest as InterestOption,
    message: typeof doc.message === "string" ? doc.message : "",
    consentAcknowledged: Boolean(doc.consent),
    submittedAt: toIso(doc.createdAt),
    route: typeof doc.safeRoute === "string" ? doc.safeRoute : "/",
    utm: {
      utm_source:
        typeof doc.safeUtmSource === "string" ? doc.safeUtmSource : null,
      utm_medium:
        typeof doc.safeUtmMedium === "string" ? doc.safeUtmMedium : null,
      utm_campaign:
        typeof doc.safeUtmCampaign === "string" ? doc.safeUtmCampaign : null,
      utm_content:
        typeof doc.safeUtmContent === "string" ? doc.safeUtmContent : null,
      utm_term: typeof doc.safeUtmTerm === "string" ? doc.safeUtmTerm : null,
    },
    hasCapturedUtm: Boolean(doc.hasCapturedUtm),
    matchesActiveFilters: Boolean(doc.matchesActiveFilters),
  };
}

export async function queryLiveLeadDetail(
  db: Db,
  query: ValidatedLeadDetailQuery,
): Promise<LeadDetailResponse | null> {
  const userObjectId = new ObjectId(query.userId);
  const userDoc = await db.collection(COLLECTIONS.users).findOne(
    { _id: userObjectId },
    {
      projection: {
        _id: 1,
        name: 1,
        email: 1,
        organisation: 1,
        country: 1,
        createdAt: 1,
      },
      maxTimeMS: QUERY_MAX_TIME_MS,
    },
  );

  if (!userDoc) {
    return null;
  }

  const matchesConditions: Document[] = [
    { $gte: ["$createdAt", query.dateWindow.startUtc] },
    { $lt: ["$createdAt", query.dateWindow.endExclusiveUtc] },
  ];
  if (query.interest) {
    matchesConditions.push({ $eq: ["$interest", query.interest] });
  }
  if (query.country) {
    matchesConditions.push({ $eq: ["$safeCountry", query.country] });
  }
  if (query.utm_source) {
    matchesConditions.push({ $eq: ["$safeUtmSource", query.utm_source] });
  }
  if (query.utm_medium) {
    matchesConditions.push({ $eq: ["$safeUtmMedium", query.utm_medium] });
  }
  if (query.utm_campaign) {
    matchesConditions.push({ $eq: ["$safeUtmCampaign", query.utm_campaign] });
  }
  if (query.attribution === "captured") {
    matchesConditions.push({ $eq: ["$hasCapturedUtm", true] });
  } else if (query.attribution === "none") {
    matchesConditions.push({ $eq: ["$hasCapturedUtm", false] });
  }

  if (query.q) {
    const qLower = query.q.toLowerCase();
    const userMatchesSearch =
      (typeof userDoc.name === "string" &&
        userDoc.name.toLowerCase().includes(qLower)) ||
      (typeof userDoc.email === "string" &&
        userDoc.email.toLowerCase().includes(qLower)) ||
      (typeof userDoc.organisation === "string" &&
        userDoc.organisation.toLowerCase().includes(qLower));

    if (!userMatchesSearch) {
      matchesConditions.push({
        $regexMatch: {
          input: { $ifNull: ["$safeOrganisation", ""] },
          regex: escapeRegex(query.q),
          options: "i",
        },
      });
    }
  }

  const matchingSkip = (query.matchingPage - 1) * query.matchingLimit;
  const historySkip = (query.historyPage - 1) * query.historyLimit;

  const [facetResult] = await db
    .collection(COLLECTIONS.businessInfos)
    .aggregate(
      [
        { $match: { userId: userObjectId } },
        {
          $lookup: {
            from: COLLECTIONS.utmCampaigns,
            localField: "_id",
            foreignField: "businessInfoId",
            as: "campaignDoc",
          },
        },
        {
          $unwind: {
            path: "$campaignDoc",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $addFields: {
            safeCountry: safeTrimmedStringExpr("$country"),
            safeOrganisation: safeNullableStringExpr("$organisation"),
            safeRoute: {
              $let: {
                vars: { trimmed: safeTrimmedStringExpr("$campaignDoc.route") },
                in: {
                  $cond: [
                    { $gt: [{ $strLenCP: "$$trimmed" }, 0] },
                    "$$trimmed",
                    "/",
                  ],
                },
              },
            },
            safeUtmSource: safeNullableStringExpr("$campaignDoc.utm_source"),
            safeUtmMedium: safeNullableStringExpr("$campaignDoc.utm_medium"),
            safeUtmCampaign: safeNullableStringExpr("$campaignDoc.utm_campaign"),
            safeUtmContent: safeNullableStringExpr("$campaignDoc.utm_content"),
            safeUtmTerm: safeNullableStringExpr("$campaignDoc.utm_term"),
          },
        },
        {
          $addFields: {
            hasCapturedUtm: {
              $or: [
                { $ne: ["$safeUtmSource", null] },
                { $ne: ["$safeUtmMedium", null] },
                { $ne: ["$safeUtmCampaign", null] },
                { $ne: ["$safeUtmContent", null] },
                { $ne: ["$safeUtmTerm", null] },
              ],
            },
          },
        },
        {
          $addFields: {
            matchesActiveFilters: { $and: matchesConditions },
          },
        },
        {
          $project: {
            _id: 1,
            safeOrganisation: 1,
            safeCountry: 1,
            interest: 1,
            message: 1,
            consent: 1,
            createdAt: 1,
            safeRoute: 1,
            safeUtmSource: 1,
            safeUtmMedium: 1,
            safeUtmCampaign: 1,
            safeUtmContent: 1,
            safeUtmTerm: 1,
            hasCapturedUtm: 1,
            matchesActiveFilters: 1,
          },
        },
        { $sort: { createdAt: -1, _id: -1 } },
        {
          $facet: {
            matchingMeta: [
              { $match: { matchesActiveFilters: true } },
              { $count: "total" },
            ],
            matchingItems: [
              { $match: { matchesActiveFilters: true } },
              { $skip: matchingSkip },
              { $limit: query.matchingLimit },
            ],
            historyMeta: [{ $count: "total" }],
            historyItems: [
              { $skip: historySkip },
              { $limit: query.historyLimit },
            ],
          },
        },
      ],
      { maxTimeMS: QUERY_MAX_TIME_MS },
    )
    .toArray();

  const matchingTotal =
    (facetResult?.matchingMeta?.[0]?.total as number | undefined) ?? 0;
  const historyTotal =
    (facetResult?.historyMeta?.[0]?.total as number | undefined) ?? 0;

  return {
    dataMode: "live",
    timezone: REPORTING_TIMEZONE,
    profile: {
      userId: String(userDoc._id),
      name: typeof userDoc.name === "string" ? userDoc.name.trim() : "",
      email: typeof userDoc.email === "string" ? userDoc.email.trim() : "",
      organisation:
        typeof userDoc.organisation === "string" && userDoc.organisation.trim()
          ? userDoc.organisation.trim()
          : null,
      country:
        typeof userDoc.country === "string" ? userDoc.country.trim() : "",
      firstCreatedAt: toIso(userDoc.createdAt),
    },
    matchingEnquiries: {
      items: ((facetResult?.matchingItems ?? []) as Document[]).map(
        mapAggHistoryItem,
      ),
      pagination: {
        page: query.matchingPage,
        limit: query.matchingLimit,
        total: matchingTotal,
        totalPages:
          matchingTotal === 0
            ? 0
            : Math.ceil(matchingTotal / query.matchingLimit),
      },
    },
    allHistory: {
      items: ((facetResult?.historyItems ?? []) as Document[]).map(
        mapAggHistoryItem,
      ),
      pagination: {
        page: query.historyPage,
        limit: query.historyLimit,
        total: historyTotal,
        totalPages:
          historyTotal === 0 ? 0 : Math.ceil(historyTotal / query.historyLimit),
      },
    },
  };
}
