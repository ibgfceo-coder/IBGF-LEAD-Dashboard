"use client";

import type { DashboardStatsResponse } from "@/lib/types";

interface SummaryCardsProps {
  stats: DashboardStatsResponse | null;
  isLoading: boolean;
  error: string | null;
}

export function SummaryCards({ stats, isLoading, error }: SummaryCardsProps) {
  const isStale = isLoading && stats !== null;
  const totalEnquiries = stats?.matchingEnquiries ?? 0;
  const attributedPct =
    stats && totalEnquiries > 0
      ? Math.round((stats.attributedEnquiries / totalEnquiries) * 100)
      : 0;

  const orphanCount = stats?.dataQuality.orphanedEnquiryCount ?? 0;
  const orphanScope = stats?.dataQuality.orphanNoticeScope;

  return (
    <section aria-labelledby="summary-heading">
      <div className="kpi-section-header">
        <h2 id="summary-heading" className="kpi-section-title">
          Period summary (active filters)
        </h2>
        {isStale ? (
          <span className="stale-indicator" role="status">
            Updating metrics for current filters…
          </span>
        ) : null}
      </div>

      <div className="kpi-grid">
        <article className={`kpi-card${isStale ? " is-stale" : ""}`}>
          <div className="kpi-card-top">
            <span className="kpi-label">Unique leads</span>
            <span className="kpi-accent-bar ink" aria-hidden="true" />
          </div>
          <p className="kpi-value">
            {stats ? stats.uniqueLeads.toLocaleString("en-IN") : error ? "—" : "…"}
          </p>
          <p className="kpi-subtext">
            Distinct contacts with at least one matching enquiry in this period.
          </p>
        </article>

        <article className={`kpi-card${isStale ? " is-stale" : ""}`}>
          <div className="kpi-card-top">
            <span className="kpi-label">Matching enquiries</span>
            <span className="kpi-accent-bar" aria-hidden="true" />
          </div>
          <p className="kpi-value">
            {stats
              ? stats.matchingEnquiries.toLocaleString("en-IN")
              : error
                ? "—"
                : "…"}
          </p>
          <p className="kpi-subtext">
            Linked enquiries matching active filters (excludes unlinked orphan
            records).
          </p>
        </article>

        <article className={`kpi-card${isStale ? " is-stale" : ""}`}>
          <div className="kpi-card-top">
            <span className="kpi-label">Campaign attribution</span>
            <span className="kpi-accent-bar gold" aria-hidden="true" />
          </div>
          {stats ? (
            <div className="kpi-split">
              <span>
                <strong>{stats.attributedEnquiries.toLocaleString("en-IN")}</strong>{" "}
                captured UTMs ({attributedPct}%)
              </span>
              <span>
                <strong>
                  {stats.unattributedEnquiries.toLocaleString("en-IN")}
                </strong>{" "}
                no captured UTMs
              </span>
            </div>
          ) : (
            <p className="kpi-value">{error ? "—" : "…"}</p>
          )}
          <p className="kpi-subtext">
            No captured UTMs does not prove a visitor arrived directly.
          </p>
        </article>

        <article className={`kpi-card${isStale ? " is-stale" : ""}`}>
          <div className="kpi-card-top">
            <span className="kpi-label">Distinct countries</span>
            <span className="kpi-accent-bar red" aria-hidden="true" />
          </div>
          <p className="kpi-value">
            {stats
              ? stats.distinctCountries.toLocaleString("en-IN")
              : error
                ? "—"
                : "…"}
          </p>
          <p className="kpi-subtext">
            {stats?.topCountry
              ? `Top country: ${stats.topCountry.name} (${stats.topCountry.uniqueLeads} ${stats.topCountry.uniqueLeads === 1 ? "lead" : "leads"})`
              : stats
                ? "No matching countries in this window."
                : "Based on matching enquiry countries."}
          </p>
        </article>
      </div>

      {stats && orphanCount > 0 ? (
        <div
          className="notice-banner warning"
          role="status"
          style={{ marginTop: "12px" }}
          data-testid="orphan-data-notice"
        >
          <p>
            <strong>Data-quality note:</strong>{" "}
            {orphanScope === "enquiry_filters_excluding_contact_search"
              ? `${orphanCount} enquiry ${orphanCount === 1 ? "record" : "records"} in the active date/enquiry filters ${orphanCount === 1 ? "has" : "have"} no linked user profile (cannot be evaluated against contact name/email search) and ${orphanCount === 1 ? "is" : "are"} excluded from lead counts, table rows, and CSV exports.`
              : `${orphanCount} enquiry ${orphanCount === 1 ? "record" : "records"} matching the active date/enquiry filters ${orphanCount === 1 ? "has" : "have"} no linked user profile and ${orphanCount === 1 ? "is" : "are"} excluded from lead counts, table rows, and CSV exports.`}
          </p>
        </div>
      ) : null}
    </section>
  );
}
