"use client";

import { PAGE_SIZE_OPTIONS, type PageSizeOption } from "@/lib/constants";
import { formatDateTimeIst } from "@/lib/timezone";
import type { LeadListItem, LeadsListResponse } from "@/lib/types";

interface LeadsTableProps {
  data: LeadsListResponse | null;
  isLoading: boolean;
  error: string | null;
  page: number;
  limit: PageSizeOption;
  hasActiveFilters: boolean;
  onPageChange: (nextPage: number) => void;
  onLimitChange: (nextLimit: PageSizeOption) => void;
  onRetry: () => void;
  onClearFilters: () => void;
  onSelectLead: (lead: LeadListItem, triggerEl: HTMLButtonElement) => void;
}

export function LeadsTable({
  data,
  isLoading,
  error,
  page,
  limit,
  hasActiveFilters,
  onPageChange,
  onLimitChange,
  onRetry,
  onClearFilters,
  onSelectLead,
}: LeadsTableProps) {
  const items = data?.items ?? [];
  const total = data?.pagination.total ?? 0;
  const totalPages = data?.pagination.totalPages ?? 0;
  const isStale = isLoading && data !== null;
  const serialOffset = (page - 1) * limit;

  const rangeStart = total === 0 ? 0 : serialOffset + 1;
  const rangeEnd = Math.min(serialOffset + items.length, total);

  return (
    <section className="panel table-panel" aria-labelledby="leads-table-heading">
      <div className="table-panel-header">
        <div>
          <h2 id="leads-table-heading" className="table-panel-title">
            Unique leads
          </h2>
          <p className="table-panel-subtitle">
            One row per contact with at least one matching enquiry in the active
            period.
          </p>
        </div>
        {isStale ? (
          <span className="stale-indicator" role="status">
            Updating table…
          </span>
        ) : null}
      </div>

      {error ? (
        <div className="state-box" role="alert">
          <h3>Could not load lead records</h3>
          <p>{error}</p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onRetry}
          >
            Try again
          </button>
        </div>
      ) : isLoading && !data ? (
        <div className="skeleton-list" aria-busy="true" aria-label="Loading leads">
          <div className="skeleton-bar" />
          <div className="skeleton-bar" />
          <div className="skeleton-bar" />
          <div className="skeleton-bar" />
          <div className="skeleton-bar" />
        </div>
      ) : items.length === 0 ? (
        <div className="state-box" role="status">
          <h3>No matching leads found</h3>
          <p>
            No contacts have an enquiry matching the active date range and
            filter selection.
          </p>
          {hasActiveFilters ? (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={onClearFilters}
            >
              Clear filters
            </button>
          ) : null}
        </div>
      ) : (
        <div
          className="table-scroll-container"
          tabIndex={0}
          aria-label="Scrollable leads table"
        >
          <table className={`leads-table${isStale ? " is-stale" : ""}`}>
            <caption className="sr-only">
              IBGF unique leads with matching enquiries
            </caption>
            <thead>
              <tr>
                <th scope="col">#</th>
                <th scope="col">Name</th>
                <th scope="col">Email</th>
                <th scope="col">Organisation</th>
                <th scope="col">Country</th>
                <th scope="col">Latest matching interest</th>
                <th scope="col">Latest matching enquiry</th>
                <th scope="col">Matching enquiries</th>
                <th scope="col">Details</th>
              </tr>
            </thead>
            <tbody>
              {items.map((lead, idx) => (
                <tr key={lead.userId}>
                  <td className="cell-num">{serialOffset + idx + 1}</td>
                  <td className="cell-name">{lead.name}</td>
                  <td className="cell-email">{lead.email}</td>
                  <td>{lead.organisation ?? "—"}</td>
                  <td>{lead.country || "—"}</td>
                  <td>
                    <span className="interest-tag">
                      {lead.latestMatchingInterest}
                    </span>
                  </td>
                  <td className="cell-time">
                    {formatDateTimeIst(lead.latestMatchingEnquiryAt)}
                  </td>
                  <td>
                    <span className="count-pill">
                      {lead.matchingEnquiryCount}
                    </span>
                  </td>
                  <td>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      aria-haspopup="dialog"
                      onClick={(e) => onSelectLead(lead, e.currentTarget)}
                    >
                      View details
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="pagination-bar">
        <span className="pagination-summary" aria-live="polite">
          {total === 0
            ? "Showing 0 unique leads"
            : `Showing ${rangeStart}–${rangeEnd} of ${total.toLocaleString("en-IN")} unique leads · Page ${page} of ${totalPages}`}
        </span>

        <div className="pagination-controls">
          <label className="rows-per-page">
            <span>Rows</span>
            <select
              className="select"
              value={limit}
              aria-label="Rows per page"
              onChange={(e) =>
                onLimitChange(Number(e.target.value) as PageSizeOption)
              }
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={page <= 1 || isLoading}
            onClick={() => onPageChange(page - 1)}
          >
            Previous
          </button>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={page >= totalPages || totalPages === 0 || isLoading}
            onClick={() => onPageChange(page + 1)}
          >
            Next
          </button>
        </div>
      </div>
    </section>
  );
}
