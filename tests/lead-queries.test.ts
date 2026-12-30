import { describe, expect, it } from "vitest";
import {
  buildDistinctStringFieldPipeline,
  buildExportPipeline,
  buildLeadsListPipeline,
  buildStatsPipeline,
  ExportLimitExceededError,
} from "@/server/mongo-pipelines";
import {
  createDefaultSyntheticDataset,
  type SyntheticDataset,
} from "@/server/synthetic-fixtures";
import {
  querySyntheticExportLeads,
  querySyntheticFilterOptions,
  querySyntheticFilterOptionSearch,
  querySyntheticLeadDetail,
  querySyntheticLeads,
  querySyntheticStats,
} from "@/server/synthetic-store";
import {
  validateExportQuery,
  validateLeadDetailQuery,
  validateLeadsQuery,
  validateStatsQuery,
} from "@/server/validation";

const FIXED_NOW = new Date("2026-12-30T12:00:00.000Z"); // 2026-12-30 17:30 IST

describe("Lead query semantics, UTM attribution, orphans, and scalability", () => {
  const dataset = createDefaultSyntheticDataset(FIXED_NOW);

  it("includes returning users created earlier when they submit in the active period", () => {
    const q = validateLeadsQuery(new URLSearchParams("preset=today"), FIXED_NOW);
    expect(q.success).toBe(true);
    if (!q.success) return;

    const leads = querySyntheticLeads(q.data, dataset);
    // Today valid enquiries: u1 (returning user created 45d ago), u2, u3, u4, u10
    expect(leads.pagination.total).toBe(5);
    const meera = leads.items.find((i) => i.name === "Meera Nair");
    expect(meera).toBeDefined();
    expect(meera?.matchingEnquiryCount).toBe(1);
    expect(meera?.latestMatchingInterest).toBe("Host destination");
    // First created date is 45 days earlier than enquiry date
    expect(
      new Date(meera!.firstCreatedAt).getTime() <
        new Date(meera!.latestMatchingEnquiryAt).getTime(),
    ).toBe(true);
  });

  it("groups multiple enquiries in 7days into one unique user row and displays the matching enquiry when filtered", () => {
    const qAll = validateLeadsQuery(
      new URLSearchParams("preset=7days"),
      FIXED_NOW,
    );
    expect(qAll.success).toBe(true);
    if (!qAll.success) return;

    const all7d = querySyntheticLeads(qAll.data, dataset);
    const meeraAll = all7d.items.find((i) => i.name === "Meera Nair");
    expect(meeraAll?.matchingEnquiryCount).toBe(2); // b2 (3d ago) + b3 (today)
    expect(meeraAll?.latestMatchingInterest).toBe("Host destination");

    // Filter specifically to Meera's older 3d-ago enquiry interest
    const qFiltered = validateLeadsQuery(
      new URLSearchParams(
        "preset=7days&interest=Athlete+%26+coaching+development",
      ),
      FIXED_NOW,
    );
    expect(qFiltered.success).toBe(true);
    if (!qFiltered.success) return;

    const filtered = querySyntheticLeads(qFiltered.data, dataset);
    const meeraFiltered = filtered.items.find((i) => i.name === "Meera Nair");
    expect(meeraFiltered?.matchingEnquiryCount).toBe(1);
    expect(meeraFiltered?.latestMatchingInterest).toBe(
      "Athlete & coaching development",
    );
    expect(meeraFiltered?.latestMatchingUtm.utm_source).toBe("linkedin");
    expect(meeraFiltered?.latestMatchingUtm.utm_campaign).toBe(
      "federation-drive",
    );
  });

  it("enforces same-touchpoint matching for utm_source and utm_campaign", () => {
    // u1 has b2 (linkedin + federation-drive) and b3 (google + host-cities-2027).
    // Combining linkedin + host-cities-2027 must NOT match u1!
    const qCross = validateLeadsQuery(
      new URLSearchParams(
        "preset=7days&utm_source=linkedin&utm_campaign=host-cities-2027",
      ),
      FIXED_NOW,
    );
    expect(qCross.success).toBe(true);
    if (!qCross.success) return;

    const crossResult = querySyntheticLeads(qCross.data, dataset);
    expect(crossResult.pagination.total).toBe(0);

    // Matching the actual same-touchpoint pair succeeds
    const qSame = validateLeadsQuery(
      new URLSearchParams(
        "preset=7days&utm_source=google&utm_campaign=host-cities-2027",
      ),
      FIXED_NOW,
    );
    expect(qSame.success).toBe(true);
    if (!qSame.success) return;

    const sameResult = querySyntheticLeads(qSame.data, dataset);
    expect(sameResult.pagination.total).toBe(2); // u1 + u5
  });

  it("classifies empty campaign docs and missing campaign docs as unattributed (no captured UTMs)", () => {
    const qStats = validateStatsQuery(
      new URLSearchParams("preset=today"),
      FIXED_NOW,
    );
    expect(qStats.success).toBe(true);
    if (!qStats.success) return;

    const stats = querySyntheticStats(qStats.data, dataset);
    // Today valid enquiries: b3 (google), b4 (linkedin), b13 (newsletter) => 3 attributed
    // b5 (empty campaign doc), b6 (missing campaign doc) => 2 unattributed
    expect(stats.uniqueLeads).toBe(5);
    expect(stats.matchingEnquiries).toBe(5);
    expect(stats.attributedEnquiries).toBe(3);
    expect(stats.unattributedEnquiries).toBe(2);

    const qNone = validateLeadsQuery(
      new URLSearchParams("preset=today&attribution=none"),
      FIXED_NOW,
    );
    expect(qNone.success).toBe(true);
    if (!qNone.success) return;

    const unattributed = querySyntheticLeads(qNone.data, dataset);
    const names = unattributed.items.map((i) => i.name).sort();
    expect(names).toEqual(["Hannah Lindholm", "Koji Takahashi"]);
  });

  it("excludes orphan enquiries from metrics/table/export and reports accurate scope under contact search", () => {
    const qNoSearch = validateStatsQuery(
      new URLSearchParams("preset=today"),
      FIXED_NOW,
    );
    expect(qNoSearch.success).toBe(true);
    if (!qNoSearch.success) return;

    const statsNoSearch = querySyntheticStats(qNoSearch.data, dataset);
    expect(statsNoSearch.matchingEnquiries).toBe(5); // excludes bOrphan
    expect(statsNoSearch.dataQuality.orphanedEnquiryCount).toBe(1);
    expect(statsNoSearch.dataQuality.orphanNoticeScope).toBe(
      "active_enquiry_filters",
    );

    const qWithSearch = validateStatsQuery(
      new URLSearchParams("preset=today&q=Meera"),
      FIXED_NOW,
    );
    expect(qWithSearch.success).toBe(true);
    if (!qWithSearch.success) return;

    const statsWithSearch = querySyntheticStats(qWithSearch.data, dataset);
    expect(statsWithSearch.uniqueLeads).toBe(1);
    expect(statsWithSearch.matchingEnquiries).toBe(1);
    expect(statsWithSearch.dataQuality.orphanedEnquiryCount).toBe(1);
    expect(statsWithSearch.dataQuality.orphanNoticeScope).toBe(
      "enquiry_filters_excluding_contact_search",
    );
  });

  it("never exposes status, clientIp, userAgent, gclid, fbclid, or platform in responses", () => {
    const qDetail = validateLeadDetailQuery(
      "676000000000000000000002",
      new URLSearchParams("preset=today"),
      FIXED_NOW,
    );
    expect(qDetail.success).toBe(true);
    if (!qDetail.success) return;

    const detail = querySyntheticLeadDetail(qDetail.data, dataset);
    expect(detail).not.toBeNull();
    const serialized = JSON.stringify(detail);
    expect(serialized).not.toContain("status");
    expect(serialized).not.toContain("clientIp");
    expect(serialized).not.toContain("userAgent");
    expect(serialized).not.toContain("fbclid");
    expect(serialized).not.toContain("gclid");
    expect(serialized).not.toContain("SYNTHETIC_FBCLID");
    expect(serialized).not.toContain("198.51.100.42");
  });

  it("separates matching enquiries from all enquiry history in lead details", () => {
    const qDetail = validateLeadDetailQuery(
      "676000000000000000000001",
      new URLSearchParams("preset=today&historyPage=1&historyLimit=2"),
      FIXED_NOW,
    );
    expect(qDetail.success).toBe(true);
    if (!qDetail.success) return;

    const detail = querySyntheticLeadDetail(qDetail.data, dataset);
    expect(detail?.matchingEnquiries.pagination.total).toBe(1);
    expect(detail?.allHistory.pagination.total).toBe(3);
    expect(detail?.allHistory.pagination.totalPages).toBe(2);
    expect(detail?.allHistory.items).toHaveLength(2);
    expect(detail?.allHistory.items[0]?.matchesActiveFilters).toBe(true);
    expect(detail?.allHistory.items[1]?.matchesActiveFilters).toBe(false);
  });

  it("handles malformed legacy BSON types safely and supports >200 filter options with bounded search", () => {
    const largeDataset: SyntheticDataset = {
      users: [],
      businessInfos: [],
      utmCampaigns: [],
    };

    for (let i = 1; i <= 230; i += 1) {
      const uid = `67700000000000000000${String(i).padStart(4, "0")}`;
      const bid = `67710000000000000000${String(i).padStart(4, "0")}`;
      const cid = `67720000000000000000${String(i).padStart(4, "0")}`;
      largeDataset.users.push({
        _id: uid,
        name: `User ${i}`,
        email: `user${i}@example.test`,
        country: `Country-${String(i).padStart(3, "0")}`,
        timezone: "Asia/Kolkata",
        status: "ACTIVE",
        createdAt: FIXED_NOW,
        updatedAt: FIXED_NOW,
      });
      largeDataset.businessInfos.push({
        _id: bid,
        userId: uid,
        country: i === 229 ? (12345 as unknown) : `Country-${String(i).padStart(3, "0")}`,
        interest: "General enquiry",
        message: "Synthetic volume test enquiry message.",
        consent: true,
        createdAt: FIXED_NOW,
        updatedAt: FIXED_NOW,
      });
      largeDataset.utmCampaigns.push({
        _id: cid,
        userId: uid,
        businessInfoId: bid,
        route: "/",
        utm_source: i === 230 ? ({ bad: true } as unknown) : `src-${i}`,
        createdAt: FIXED_NOW,
        updatedAt: FIXED_NOW,
      });
    }

    const options = querySyntheticFilterOptions(largeDataset);
    expect(options.countries.totalDistinct).toBe(229);
    expect(options.countries.values).toHaveLength(200);
    expect(options.countries.truncated).toBe(true);

    // Bounded search finds valid option outside top 200
    const searchRes = querySyntheticFilterOptionSearch(
      "country",
      "Country-225",
      largeDataset,
    );
    expect(searchRes.values).toContain("Country-225");
  });

  it("enforces the 1,000-row CSV export cap without claiming an exact total beyond 1,000", () => {
    const makeDataset = (count: number): SyntheticDataset => {
      const ds: SyntheticDataset = {
        users: [],
        businessInfos: [],
        utmCampaigns: [],
      };
      for (let i = 1; i <= count; i += 1) {
        const uid = `6780000000000000000${String(i).padStart(5, "0")}`;
        const bid = `6781000000000000000${String(i).padStart(5, "0")}`;
        ds.users.push({
          _id: uid,
          name: `Lead ${i}`,
          email: `lead${i}@example.test`,
          country: "India",
          timezone: "Asia/Kolkata",
          status: "ACTIVE",
          createdAt: FIXED_NOW,
          updatedAt: FIXED_NOW,
        });
        ds.businessInfos.push({
          _id: bid,
          userId: uid,
          country: "India",
          interest: "General enquiry",
          message: "Synthetic cap verification enquiry.",
          consent: true,
          createdAt: FIXED_NOW,
          updatedAt: FIXED_NOW,
        });
      }
      return ds;
    };

    const qExport = validateExportQuery(
      new URLSearchParams("preset=today"),
      FIXED_NOW,
    );
    expect(qExport.success).toBe(true);
    if (!qExport.success) return;

    expect(querySyntheticExportLeads(qExport.data, makeDataset(1000))).toHaveLength(
      1000,
    );

    expect(() =>
      querySyntheticExportLeads(qExport.data, makeDataset(1001)),
    ).toThrow(ExportLimitExceededError);

    try {
      querySyntheticExportLeads(qExport.data, makeDataset(1005));
    } catch (err) {
      expect(err).toBeInstanceOf(ExportLimitExceededError);
      expect((err as Error).message).toContain(
        "More than 1,000 matching leads",
      );
      expect((err as Error).message).not.toContain("1,005");
    }
  });

  it("constructs bounded, BSON-type-guarded MongoDB aggregation pipelines", () => {
    const qStats = validateStatsQuery(new URLSearchParams("preset=today"));
    const qLeads = validateLeadsQuery(new URLSearchParams("preset=today"));
    const qExport = validateExportQuery(new URLSearchParams("preset=today"));
    if (!qStats.success || !qLeads.success || !qExport.success) {
      throw new Error("Expected valid queries");
    }

    const statsPipeline = JSON.stringify(buildStatsPipeline(qStats.data));
    expect(statsPipeline).toContain('"$gte"');
    expect(statsPipeline).toContain('"$lt"');
    expect(statsPipeline).toContain('"$type"');
    expect(statsPipeline).not.toContain("clientIp");
    expect(statsPipeline).not.toContain("userAgent");

    const leadsPipeline = JSON.stringify(buildLeadsListPipeline(qLeads.data));
    expect(leadsPipeline).toContain('"hasValidUser":true');

    const exportPipeline = buildExportPipeline(qExport.data);
    expect(exportPipeline[exportPipeline.length - 1]).toEqual({ $limit: 1001 });

    const optionPipeline = JSON.stringify(
      buildDistinctStringFieldPipeline("country", 200, "Ind"),
    );
    expect(optionPipeline).toContain('"$type"');
    expect(optionPipeline).toContain('"$limit":200');
  });
});
