"use client";

import { useEffect, useState } from "react";
import {
  CSV_EXPORT_MAX_ROWS,
  INTEREST_OPTIONS,
  MAX_SEARCH_LENGTH,
  type AttributionFilter,
  type InterestOption,
  type SearchableFilterField,
  type SortOrder,
} from "@/lib/constants";
import type {
  DashboardQueryState,
  FilterOptionGroup,
  FilterOptionSearchResponse,
  FilterOptionsResponse,
} from "@/lib/types";

interface FilterBarProps {
  queryState: DashboardQueryState;
  searchInput: string;
  filterOptions: FilterOptionsResponse | null;
  filterOptionsError: string | null;
  canExportCsv: boolean;
  isExporting: boolean;
  exportError: string | null;
  onSearchInputChange: (value: string) => void;
  onFilterChange: <
    K extends
      | "country"
      | "interest"
      | "utm_source"
      | "utm_medium"
      | "utm_campaign"
      | "attribution"
      | "sort",
  >(
    key: K,
    value: DashboardQueryState[K],
  ) => void;
  onClearFilters: () => void;
  onExportCsv: () => void;
}

interface TruncatedOptionSearchProps {
  field: SearchableFilterField;
  label: string;
  group: FilterOptionGroup;
  onSelectValue: (value: string) => void;
}

function TruncatedOptionSearch({
  field,
  label,
  group,
  onSelectValue,
}: TruncatedOptionSearchProps) {
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<string[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    const trimmed = term.trim();
    if (!trimmed) {
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setIsSearching(true);
      try {
        const params = new URLSearchParams({
          field,
          optionSearch: trimmed,
        });
        const res = await fetch(`/api/dashboard/filters?${params.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (!res.ok) {
          setResults([]);
          return;
        }
        const data = (await res.json()) as FilterOptionSearchResponse;
        setResults(data.values);
      } catch {
        if (!controller.signal.aborted) {
          setResults([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsSearching(false);
        }
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [field, term]);

  return (
    <div className="filter-truncation-box">
      <p className="filter-truncation-note">
        Showing top {group.limit} of{" "}
        {group.totalDistinct.toLocaleString("en-IN")} {label} values. Search
        below to select any value:
      </p>
      <input
        type="search"
        className="input"
        placeholder={`Search all ${label} values…`}
        maxLength={MAX_SEARCH_LENGTH}
        value={term}
        aria-label={`Search all ${label} filter values`}
        onChange={(e) => {
          const next = e.target.value;
          setTerm(next);
          if (!next.trim()) {
            setResults([]);
            setIsSearching(false);
          }
        }}
      />
      {isSearching ? (
        <span className="filter-truncation-note">Searching…</span>
      ) : results.length > 0 ? (
        <div className="option-search-results">
          {results.slice(0, 10).map((val) => (
            <button
              key={val}
              type="button"
              className="option-chip"
              onClick={() => {
                onSelectValue(val);
                setTerm("");
                setResults([]);
              }}
            >
              {val}
            </button>
          ))}
        </div>
      ) : term.trim() ? (
        <span className="filter-truncation-note">No matching values found.</span>
      ) : null}
    </div>
  );
}

function mergeSelectedOption(values: string[], selected: string): string[] {
  if (!selected || values.includes(selected)) {
    return values;
  }
  return [selected, ...values];
}

export function FilterBar({
  queryState,
  searchInput,
  filterOptions,
  filterOptionsError,
  canExportCsv,
  isExporting,
  exportError,
  onSearchInputChange,
  onFilterChange,
  onClearFilters,
  onExportCsv,
}: FilterBarProps) {
  const activeFilterCount = [
    searchInput.trim() !== "",
    queryState.country !== "",
    queryState.interest !== "",
    queryState.utm_source !== "",
    queryState.utm_medium !== "",
    queryState.utm_campaign !== "",
    queryState.attribution !== "all",
  ].filter(Boolean).length;

  const countryOptions = mergeSelectedOption(
    filterOptions?.countries.values ?? [],
    queryState.country,
  );
  const sourceOptions = mergeSelectedOption(
    filterOptions?.utm_source.values ?? [],
    queryState.utm_source,
  );
  const mediumOptions = mergeSelectedOption(
    filterOptions?.utm_medium.values ?? [],
    queryState.utm_medium,
  );
  const campaignOptions = mergeSelectedOption(
    filterOptions?.utm_campaign.values ?? [],
    queryState.utm_campaign,
  );

  return (
    <section className="panel" aria-labelledby="filters-heading">
      <div className="filters-top">
        <div className="filters-title-wrap">
          <h2 id="filters-heading" className="filters-title">
            Search &amp; filters
          </h2>
          {activeFilterCount > 0 ? (
            <span className="active-count-pill">
              {activeFilterCount} active
            </span>
          ) : null}
        </div>

        <div className="filters-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClearFilters}
            disabled={activeFilterCount === 0 && queryState.sort === "newest"}
          >
            Clear filters
          </button>

          {canExportCsv ? (
            <button
              type="button"
              className="btn btn-accent btn-sm"
              onClick={onExportCsv}
              disabled={isExporting}
              aria-busy={isExporting}
            >
              {isExporting ? "Exporting CSV…" : "Export CSV"}
            </button>
          ) : null}
        </div>
      </div>

      {filterOptionsError ? (
        <div
          className="notice-banner error"
          role="alert"
          style={{ marginBottom: "12px" }}
        >
          <p>{filterOptionsError}</p>
        </div>
      ) : null}

      <div className="filters-grid">
        <div className="filter-field search-span">
          <label htmlFor="filter-search" className="control-label">
            Search name, email, or organisation
          </label>
          <input
            id="filter-search"
            type="search"
            className="input"
            placeholder="e.g. Meera, coastal-athletics, Malabar…"
            maxLength={MAX_SEARCH_LENGTH}
            value={searchInput}
            onChange={(e) => onSearchInputChange(e.target.value)}
          />
        </div>

        <div className="filter-field">
          <label htmlFor="filter-country" className="control-label">
            Country
          </label>
          <select
            id="filter-country"
            className="select"
            value={queryState.country}
            onChange={(e) => onFilterChange("country", e.target.value)}
          >
            <option value="">All countries</option>
            {countryOptions.map((val) => (
              <option key={val} value={val}>
                {val}
              </option>
            ))}
          </select>
          {filterOptions?.countries.truncated ? (
            <TruncatedOptionSearch
              field="country"
              label="country"
              group={filterOptions.countries}
              onSelectValue={(v) => onFilterChange("country", v)}
            />
          ) : null}
        </div>

        <div className="filter-field">
          <label htmlFor="filter-interest" className="control-label">
            Interest
          </label>
          <select
            id="filter-interest"
            className="select"
            value={queryState.interest}
            onChange={(e) =>
              onFilterChange("interest", e.target.value as InterestOption | "")
            }
          >
            <option value="">All interests</option>
            {INTEREST_OPTIONS.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="filter-utm-source" className="control-label">
            UTM source
          </label>
          <select
            id="filter-utm-source"
            className="select"
            value={queryState.utm_source}
            onChange={(e) => onFilterChange("utm_source", e.target.value)}
          >
            <option value="">All sources</option>
            {sourceOptions.map((val) => (
              <option key={val} value={val}>
                {val}
              </option>
            ))}
          </select>
          {filterOptions?.utm_source.truncated ? (
            <TruncatedOptionSearch
              field="utm_source"
              label="UTM source"
              group={filterOptions.utm_source}
              onSelectValue={(v) => onFilterChange("utm_source", v)}
            />
          ) : null}
        </div>

        <div className="filter-field">
          <label htmlFor="filter-utm-medium" className="control-label">
            UTM medium
          </label>
          <select
            id="filter-utm-medium"
            className="select"
            value={queryState.utm_medium}
            onChange={(e) => onFilterChange("utm_medium", e.target.value)}
          >
            <option value="">All mediums</option>
            {mediumOptions.map((val) => (
              <option key={val} value={val}>
                {val}
              </option>
            ))}
          </select>
          {filterOptions?.utm_medium.truncated ? (
            <TruncatedOptionSearch
              field="utm_medium"
              label="UTM medium"
              group={filterOptions.utm_medium}
              onSelectValue={(v) => onFilterChange("utm_medium", v)}
            />
          ) : null}
        </div>

        <div className="filter-field">
          <label htmlFor="filter-utm-campaign" className="control-label">
            UTM campaign
          </label>
          <select
            id="filter-utm-campaign"
            className="select"
            value={queryState.utm_campaign}
            onChange={(e) => onFilterChange("utm_campaign", e.target.value)}
          >
            <option value="">All campaigns</option>
            {campaignOptions.map((val) => (
              <option key={val} value={val}>
                {val}
              </option>
            ))}
          </select>
          {filterOptions?.utm_campaign.truncated ? (
            <TruncatedOptionSearch
              field="utm_campaign"
              label="UTM campaign"
              group={filterOptions.utm_campaign}
              onSelectValue={(v) => onFilterChange("utm_campaign", v)}
            />
          ) : null}
        </div>

        <div className="filter-field">
          <label htmlFor="filter-attribution" className="control-label">
            Attribution
          </label>
          <select
            id="filter-attribution"
            className="select"
            value={queryState.attribution}
            onChange={(e) =>
              onFilterChange("attribution", e.target.value as AttributionFilter)
            }
          >
            <option value="all">All enquiries</option>
            <option value="captured">Captured UTMs</option>
            <option value="none">No captured UTMs</option>
          </select>
        </div>

        <div className="filter-field">
          <label htmlFor="filter-sort" className="control-label">
            Sort by matching enquiry
          </label>
          <select
            id="filter-sort"
            className="select"
            value={queryState.sort}
            onChange={(e) =>
              onFilterChange("sort", e.target.value as SortOrder)
            }
          >
            <option value="newest">Newest matching enquiry</option>
            <option value="oldest">Oldest matching enquiry</option>
          </select>
        </div>
      </div>

      {exportError ? (
        <div
          className="notice-banner error"
          role="alert"
          style={{ marginTop: "12px" }}
        >
          <p>{exportError}</p>
        </div>
      ) : null}

      {canExportCsv ? (
        <p className="export-hint">
          CSV export downloads all matching unique leads for the active filters
          (one row per user, capped at{" "}
          {CSV_EXPORT_MAX_ROWS.toLocaleString("en-IN")} leads per export).
        </p>
      ) : null}
    </section>
  );
}
