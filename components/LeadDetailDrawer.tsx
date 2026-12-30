"use client";

import { useEffect, useRef, useState } from "react";
import { APPROVED_UTM_KEYS, HISTORY_DEFAULT_LIMIT } from "@/lib/constants";
import { buildFilterQueryParams } from "@/lib/query-params";
import { formatDateTimeIst } from "@/lib/timezone";
import type {
  ApiErrorBody,
  DashboardQueryState,
  EnquiryHistoryItem,
  LeadDetailResponse,
} from "@/lib/types";

interface LeadDetailDrawerProps {
  userId: string | null;
  initialLeadName: string;
  queryState: DashboardQueryState;
  onClose: () => void;
}

function EnquiryCard({ item }: { item: EnquiryHistoryItem }) {
  const presentUtms = APPROVED_UTM_KEYS.filter(
    (key) => item.utm[key] !== null && item.utm[key] !== "",
  );

  return (
    <article
      className={`enquiry-card${item.matchesActiveFilters ? " matches-active" : ""}`}
    >
      <div className="enquiry-card-top">
        <span className="interest-tag">{item.interest}</span>
        <span
          className={`match-badge ${item.matchesActiveFilters ? "yes" : "outside"}`}
        >
          {item.matchesActiveFilters
            ? "Matches active filters"
            : "Outside active filters"}
        </span>
      </div>

      <dl className="enquiry-meta-grid">
        <div>
          <dt>Enquiry submitted</dt>
          <dd>{formatDateTimeIst(item.submittedAt)}</dd>
        </div>
        <div>
          <dt>Landing pathname</dt>
          <dd>{item.route}</dd>
        </div>
        <div>
          <dt>Enquiry organisation</dt>
          <dd>{item.organisation ?? "—"}</dd>
        </div>
        <div>
          <dt>Enquiry country</dt>
          <dd>{item.country || "—"}</dd>
        </div>
        <div>
          <dt>Consent acknowledged</dt>
          <dd>{item.consentAcknowledged ? "Yes" : "No"}</dd>
        </div>
      </dl>

      <p className="enquiry-message">{item.message}</p>

      <div>
        <span className="control-label">Approved UTM parameters</span>
        {presentUtms.length > 0 ? (
          <div className="utm-grid" style={{ marginTop: "6px" }}>
            {presentUtms.map((key) => (
              <span key={key} className="utm-chip">
                <strong>{key}:</strong> {item.utm[key]}
              </span>
            ))}
          </div>
        ) : (
          <p className="detail-note" style={{ marginTop: "4px" }}>
            No captured UTMs on this enquiry (does not prove direct traffic).
          </p>
        )}
      </div>
    </article>
  );
}

export function LeadDetailDrawer({
  userId,
  initialLeadName,
  queryState,
  onClose,
}: LeadDetailDrawerProps) {
  const [detail, setDetail] = useState<LeadDetailResponse | null>(null);
  const [isLoading, setIsLoading] = useState(Boolean(userId));
  const [error, setError] = useState<string | null>(null);
  const [matchingPage, setMatchingPage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [retryCount, setRetryCount] = useState(0);

  const panelRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const requestSeqRef = useRef(0);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const seq = ++requestSeqRef.current;

    async function loadDetail() {
      try {
        const params = buildFilterQueryParams(queryState);
        params.set("matchingPage", String(matchingPage));
        params.set("matchingLimit", String(HISTORY_DEFAULT_LIMIT));
        params.set("historyPage", String(historyPage));
        params.set("historyLimit", String(HISTORY_DEFAULT_LIMIT));

        const res = await fetch(
          `/api/dashboard/leads/${encodeURIComponent(userId!)}?${params.toString()}`,
          { signal: controller.signal, cache: "no-store" },
        );

        if (seq !== requestSeqRef.current) return;

        if (!res.ok) {
          let message = "Unable to load lead details.";
          try {
            const errBody = (await res.json()) as ApiErrorBody;
            if (errBody?.error?.message) {
              message = errBody.error.message;
            }
          } catch {
            // Keep default sanitised message
          }
          setError(message);
          return;
        }

        const payload = (await res.json()) as LeadDetailResponse;
        if (seq !== requestSeqRef.current) return;
        setError(null);
        setDetail(payload);
      } catch (err: unknown) {
        if (controller.signal.aborted || seq !== requestSeqRef.current) return;
        setError(
          err instanceof Error && err.name === "AbortError"
            ? null
            : "Network error while loading lead details.",
        );
      } finally {
        if (!controller.signal.aborted && seq === requestSeqRef.current) {
          setIsLoading(false);
        }
      }
    }

    void loadDetail();
    return () => controller.abort();
  }, [userId, matchingPage, historyPage, queryState, retryCount]);

  // Background scroll lock, Escape close, and focus trap
  useEffect(() => {
    if (!userId) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === "Tab" && panelRef.current) {
        const focusable = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
          ),
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last?.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first?.focus();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [userId, onClose]);

  if (!userId) {
    return null;
  }

  return (
    <div
      className="drawer-backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        className="drawer-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="lead-detail-heading"
      >
        <div className="drawer-header">
          <div>
            <p className="eyebrow">LEAD DETAILS</p>
            <h2 id="lead-detail-heading">
              {detail?.profile.name ?? initialLeadName}
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <div className="drawer-body">
          {error ? (
            <div className="notice-banner error" role="alert">
              <p>{error}</p>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  setIsLoading(true);
                  setError(null);
                  setRetryCount((c) => c + 1);
                }}
              >
                Retry
              </button>
            </div>
          ) : isLoading && !detail ? (
            <div
              className="skeleton-list"
              aria-busy="true"
              aria-label="Loading lead details"
            >
              <div className="skeleton-bar" />
              <div className="skeleton-bar" />
              <div className="skeleton-bar" />
            </div>
          ) : detail ? (
            <>
              <section
                className="detail-section"
                aria-labelledby="profile-section-heading"
              >
                <div className="detail-section-head">
                  <h3 id="profile-section-heading">Current contact profile</h3>
                  <span className="detail-note">
                    Current user record (not a historical snapshot)
                  </span>
                </div>

                <dl className="profile-grid">
                  <div className="profile-field">
                    <dt>Name</dt>
                    <dd>{detail.profile.name}</dd>
                  </div>
                  <div className="profile-field">
                    <dt>Email</dt>
                    <dd>{detail.profile.email}</dd>
                  </div>
                  <div className="profile-field">
                    <dt>Organisation (current)</dt>
                    <dd>{detail.profile.organisation ?? "—"}</dd>
                  </div>
                  <div className="profile-field">
                    <dt>Country (current)</dt>
                    <dd>{detail.profile.country || "—"}</dd>
                  </div>
                  <div className="profile-field">
                    <dt>First created</dt>
                    <dd>{formatDateTimeIst(detail.profile.firstCreatedAt)}</dd>
                  </div>
                </dl>
              </section>

              <section
                className="detail-section"
                aria-labelledby="matching-enquiries-heading"
              >
                <div className="detail-section-head">
                  <h3 id="matching-enquiries-heading">
                    Matching enquiries ({detail.matchingEnquiries.pagination.total})
                  </h3>
                  <span className="detail-note">
                    Enquiry-specific fields matching active filters
                  </span>
                </div>

                {detail.matchingEnquiries.items.length === 0 ? (
                  <p className="detail-note">
                    No enquiries match the currently active filters.
                  </p>
                ) : (
                  detail.matchingEnquiries.items.map((item) => (
                    <EnquiryCard key={`match-${item.enquiryId}`} item={item} />
                  ))
                )}

                {detail.matchingEnquiries.pagination.totalPages > 1 ? (
                  <div className="history-pager">
                    <span>
                      Page {detail.matchingEnquiries.pagination.page} of{" "}
                      {detail.matchingEnquiries.pagination.totalPages}
                    </span>
                    <div className="filters-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={matchingPage <= 1 || isLoading}
                        onClick={() => setMatchingPage((p) => p - 1)}
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={
                          matchingPage >=
                            detail.matchingEnquiries.pagination.totalPages ||
                          isLoading
                        }
                        onClick={() => setMatchingPage((p) => p + 1)}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                ) : null}
              </section>

              <section
                className="detail-section"
                aria-labelledby="all-history-heading"
              >
                <div className="detail-section-head">
                  <h3 id="all-history-heading">
                    All enquiry history ({detail.allHistory.pagination.total})
                  </h3>
                  <span className="detail-note">
                    Includes enquiries outside the active reporting period
                  </span>
                </div>

                {detail.allHistory.items.map((item) => (
                  <EnquiryCard key={`all-${item.enquiryId}`} item={item} />
                ))}

                {detail.allHistory.pagination.totalPages > 1 ? (
                  <div className="history-pager">
                    <span>
                      Page {detail.allHistory.pagination.page} of{" "}
                      {detail.allHistory.pagination.totalPages}
                    </span>
                    <div className="filters-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={historyPage <= 1 || isLoading}
                        onClick={() => setHistoryPage((p) => p - 1)}
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={
                          historyPage >=
                            detail.allHistory.pagination.totalPages ||
                          isLoading
                        }
                        onClick={() => setHistoryPage((p) => p + 1)}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                ) : null}
              </section>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
