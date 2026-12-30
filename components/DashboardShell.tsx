"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { DashboardHeader } from "@/components/DashboardHeader";
import { DateRangeBar } from "@/components/DateRangeBar";
import { FilterBar } from "@/components/FilterBar";
import { LeadDetailDrawer } from "@/components/LeadDetailDrawer";
import { LeadsTable } from "@/components/LeadsTable";
import { SummaryCards } from "@/components/SummaryCards";
import type { DatePreset, PageSizeOption } from "@/lib/constants";
import {
  buildExportQueryParams,
  buildFilterQueryParams,
  buildLeadsQueryParams,
} from "@/lib/query-params";
import type {
  ApiErrorBody,
  DashboardQueryState,
  DashboardStatsResponse,
  DataMode,
  FilterOptionsResponse,
  LeadListItem,
  LeadsListResponse,
} from "@/lib/types";
import type { AuthorizedViewer } from "@/server/auth";

interface DashboardShellProps {
  viewer: AuthorizedViewer;
  dataMode: DataMode;
  initialTodayDate: string;
}

const INITIAL_QUERY_STATE: DashboardQueryState = {
  preset: "today",
  startDate: "",
  endDate: "",
  q: "",
  country: "",
  interest: "",
  utm_source: "",
  utm_medium: "",
  utm_campaign: "",
  attribution: "all",
  sort: "newest",
  page: 1,
  limit: 25,
};

async function readErrorMessage(
  res: Response,
  fallback: string,
): Promise<string> {
  try {
    const body = (await res.json()) as ApiErrorBody;
    if (body?.error?.message) {
      return body.error.message;
    }
  } catch {
    // Keep sanitised fallback
  }
  return fallback;
}

export function DashboardShell({
  viewer,
  dataMode,
  initialTodayDate,
}: DashboardShellProps) {
  const [queryState, setQueryState] =
    useState<DashboardQueryState>(INITIAL_QUERY_STATE);
  const [searchInput, setSearchInput] = useState("");
  const [customModeSelected, setCustomModeSelected] = useState(false);
  const [draftStartDate, setDraftStartDate] = useState(initialTodayDate);
  const [draftEndDate, setDraftEndDate] = useState(initialTodayDate);
  const [dateValidationError, setDateValidationError] = useState<string | null>(
    null,
  );

  const [stats, setStats] = useState<DashboardStatsResponse | null>(null);
  const [leads, setLeads] = useState<LeadsListResponse | null>(null);
  const [filterOptions, setFilterOptions] =
    useState<FilterOptionsResponse | null>(null);

  const [isLoadingData, setIsLoadingData] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);
  const [filterOptionsError, setFilterOptionsError] = useState<string | null>(
    null,
  );
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);

  const [isExporting, setIsExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const [selectedLead, setSelectedLead] = useState<{
    userId: string;
    name: string;
  } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const [refreshTick, setRefreshTick] = useState(0);
  const dataSeqRef = useRef(0);
  const filterSeqRef = useRef(0);

  // Debounce search input (300ms) and reset pagination when query changes
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (trimmed === queryState.q) {
      return;
    }

    const timer = window.setTimeout(() => {
      setQueryState((prev) => {
        if (prev.q === trimmed) return prev;
        return { ...prev, q: trimmed, page: 1 };
      });
    }, 300);

    return () => window.clearTimeout(timer);
  }, [searchInput, queryState.q]);

  // Load filter options initially and on manual refresh
  useEffect(() => {
    const controller = new AbortController();
    const seq = ++filterSeqRef.current;

    async function loadOptions() {
      try {
        const res = await fetch("/api/dashboard/filters", {
          signal: controller.signal,
          cache: "no-store",
        });
        if (seq !== filterSeqRef.current) return;
        if (!res.ok) {
          const msg = await readErrorMessage(
            res,
            "Unable to load filter options.",
          );
          setFilterOptionsError(msg);
          return;
        }
        const data = (await res.json()) as FilterOptionsResponse;
        if (seq !== filterSeqRef.current) return;
        setFilterOptionsError(null);
        setFilterOptions(data);
      } catch {
        if (controller.signal.aborted || seq !== filterSeqRef.current) return;
        setFilterOptionsError("Unable to reach filter options endpoint.");
      }
    }

    void loadOptions();
    return () => controller.abort();
  }, [refreshTick]);

  // Fetch stats + leads in parallel with AbortController + stale response protection
  useEffect(() => {
    const controller = new AbortController();
    const seq = ++dataSeqRef.current;

    async function run() {
      setIsLoadingData(true);
      setDataError(null);
      setExportError(null);

      try {
        const statsParams = buildFilterQueryParams(queryState);
        const leadsParams = buildLeadsQueryParams(queryState);

        const [statsRes, leadsRes] = await Promise.all([
          fetch(`/api/dashboard/stats?${statsParams.toString()}`, {
            signal: controller.signal,
            cache: "no-store",
          }),
          fetch(`/api/dashboard/leads?${leadsParams.toString()}`, {
            signal: controller.signal,
            cache: "no-store",
          }),
        ]);

        if (seq !== dataSeqRef.current) return;

        if (!statsRes.ok || !leadsRes.ok) {
          const failedRes = !statsRes.ok ? statsRes : leadsRes;
          const message = await readErrorMessage(
            failedRes,
            "Unable to load dashboard data right now.",
          );
          setDataError(message);
          return;
        }

        const [statsData, leadsData] = (await Promise.all([
          statsRes.json(),
          leadsRes.json(),
        ])) as [DashboardStatsResponse, LeadsListResponse];

        if (seq !== dataSeqRef.current) return;

        setStats(statsData);
        setLeads(leadsData);
        setLastUpdatedAt(new Date().toISOString());
      } catch {
        if (controller.signal.aborted || seq !== dataSeqRef.current) return;
        setDataError(
          "Could not connect to the dashboard API. Check connectivity and try again.",
        );
      } finally {
        if (!controller.signal.aborted && seq === dataSeqRef.current) {
          setIsLoadingData(false);
        }
      }
    }

    void run();
    return () => controller.abort();
  }, [queryState, refreshTick]);

  const handleSelectPreset = (preset: DatePreset) => {
    setDateValidationError(null);
    if (preset === "custom") {
      setCustomModeSelected(true);
      if (stats?.dateWindow) {
        setDraftStartDate(stats.dateWindow.startDate);
        setDraftEndDate(stats.dateWindow.endDate);
      }
      return;
    }

    setCustomModeSelected(false);
    setQueryState((prev) => ({
      ...prev,
      preset,
      startDate: "",
      endDate: "",
      page: 1,
    }));
  };

  const handleApplyCustomRange = (startDate: string, endDate: string) => {
    setCustomModeSelected(true);
    setQueryState((prev) => ({
      ...prev,
      preset: "custom",
      startDate,
      endDate,
      page: 1,
    }));
  };

  const handleFilterChange = <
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
  ) => {
    setQueryState((prev) => ({
      ...prev,
      [key]: value,
      page: 1,
    }));
  };

  const handleClearFilters = () => {
    setSearchInput("");
    setExportError(null);
    setQueryState((prev) => ({
      ...prev,
      q: "",
      country: "",
      interest: "",
      utm_source: "",
      utm_medium: "",
      utm_campaign: "",
      attribution: "all",
      sort: "newest",
      page: 1,
    }));
  };

  const handleLimitChange = (limit: PageSizeOption) => {
    setQueryState((prev) => ({ ...prev, limit, page: 1 }));
  };

  const handlePageChange = (page: number) => {
    setQueryState((prev) => ({ ...prev, page }));
  };

  const handleManualRefresh = () => {
    setRefreshTick((n) => n + 1);
  };

  const handleExportCsv = async () => {
    if (isExporting) return;
    setIsExporting(true);
    setExportError(null);

    try {
      const params = buildExportQueryParams(queryState);
      const res = await fetch(`/api/dashboard/export?${params.toString()}`, {
        cache: "no-store",
      });

      if (!res.ok) {
        const message = await readErrorMessage(
          res,
          "Unable to export CSV right now.",
        );
        setExportError(message);
        return;
      }

      const blob = await res.blob();
      const disposition = res.headers.get("Content-Disposition") ?? "";
      const filenameMatch = /filename="([^"]+)"/.exec(disposition);
      const filename = filenameMatch?.[1] ?? "ibgf-leads.csv";

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      setExportError("Network error while exporting CSV. Please retry.");
    } finally {
      setIsExporting(false);
    }
  };

  const handleSelectLead = (
    lead: LeadListItem,
    triggerEl: HTMLButtonElement,
  ) => {
    triggerRef.current = triggerEl;
    setSelectedLead({ userId: lead.userId, name: lead.name });
  };

  const handleCloseDrawer = useCallback(() => {
    setSelectedLead(null);
    window.requestAnimationFrame(() => {
      triggerRef.current?.focus();
    });
  }, []);

  const hasActiveFilters = Boolean(
    queryState.q ||
      queryState.country ||
      queryState.interest ||
      queryState.utm_source ||
      queryState.utm_medium ||
      queryState.utm_campaign ||
      queryState.attribution !== "all",
  );

  return (
    <>
      <DashboardHeader
        viewer={viewer}
        dataMode={dataMode}
        lastUpdatedAt={lastUpdatedAt}
        isRefreshing={isLoadingData}
        onRefresh={handleManualRefresh}
      />

      <main id="dashboard-main" className="dash-container dash-main">
        <DateRangeBar
          activePreset={queryState.preset}
          activeStartDate={stats?.dateWindow.startDate ?? queryState.startDate}
          activeEndDate={stats?.dateWindow.endDate ?? queryState.endDate}
          draftStartDate={draftStartDate}
          draftEndDate={draftEndDate}
          customModeSelected={customModeSelected}
          validationError={dateValidationError}
          onSelectPreset={handleSelectPreset}
          onChangeDraftStart={setDraftStartDate}
          onChangeDraftEnd={setDraftEndDate}
          onApplyCustomRange={handleApplyCustomRange}
          onValidationError={setDateValidationError}
        />

        {dataError ? (
          <div className="notice-banner error" role="alert">
            <p>{dataError}</p>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={handleManualRefresh}
            >
              Retry
            </button>
          </div>
        ) : null}

        <SummaryCards
          stats={stats}
          isLoading={isLoadingData}
          error={dataError}
        />

        <FilterBar
          queryState={queryState}
          searchInput={searchInput}
          filterOptions={filterOptions}
          filterOptionsError={filterOptionsError}
          canExportCsv={viewer.canExportCsv}
          isExporting={isExporting}
          exportError={exportError}
          onSearchInputChange={setSearchInput}
          onFilterChange={handleFilterChange}
          onClearFilters={handleClearFilters}
          onExportCsv={handleExportCsv}
        />

        <LeadsTable
          data={leads}
          isLoading={isLoadingData}
          error={dataError}
          page={queryState.page}
          limit={queryState.limit}
          hasActiveFilters={hasActiveFilters}
          onPageChange={handlePageChange}
          onLimitChange={handleLimitChange}
          onRetry={handleManualRefresh}
          onClearFilters={handleClearFilters}
          onSelectLead={handleSelectLead}
        />
      </main>

      <LeadDetailDrawer
        key={
          selectedLead
            ? `${selectedLead.userId}:${buildFilterQueryParams(queryState).toString()}`
            : "closed"
        }
        userId={selectedLead?.userId ?? null}
        initialLeadName={selectedLead?.name ?? ""}
        queryState={queryState}
        onClose={handleCloseDrawer}
      />
    </>
  );
}
