import type { SearchableFilterField } from "@/lib/constants";
import type {
  DashboardStatsResponse,
  DataMode,
  FilterOptionSearchResponse,
  FilterOptionsResponse,
  LeadDetailResponse,
  LeadListItem,
  LeadsListResponse,
} from "@/lib/types";
import {
  DatabaseUnavailableError,
  getReadOnlyDatabase,
  isMongoConnectionOrTimeoutError,
} from "@/server/db";
import {
  ExportLimitExceededError,
  queryLiveExportLeads,
  queryLiveFilterOptionSearch,
  queryLiveFilterOptions,
  queryLiveLeadDetail,
  queryLiveLeads,
  queryLiveStats,
} from "@/server/mongo-pipelines";
import {
  querySyntheticExportLeads,
  querySyntheticFilterOptionSearch,
  querySyntheticFilterOptions,
  querySyntheticLeadDetail,
  querySyntheticLeads,
  querySyntheticStats,
} from "@/server/synthetic-store";
import type {
  ValidatedExportQuery,
  ValidatedFilterQuery,
  ValidatedLeadDetailQuery,
  ValidatedLeadsQuery,
} from "@/server/validation";

export { DatabaseUnavailableError, ExportLimitExceededError };

async function runLiveRead<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error: unknown) {
    if (error instanceof ExportLimitExceededError) {
      throw error;
    }
    if (isMongoConnectionOrTimeoutError(error)) {
      throw new DatabaseUnavailableError();
    }
    throw error;
  }
}

export async function fetchDashboardStats(
  mode: DataMode,
  query: ValidatedFilterQuery,
): Promise<DashboardStatsResponse> {
  if (mode === "synthetic") {
    return querySyntheticStats(query);
  }
  return runLiveRead(async () => {
    const db = await getReadOnlyDatabase();
    return queryLiveStats(db, query);
  });
}

export async function fetchDashboardLeads(
  mode: DataMode,
  query: ValidatedLeadsQuery,
): Promise<LeadsListResponse> {
  if (mode === "synthetic") {
    return querySyntheticLeads(query);
  }
  return runLiveRead(async () => {
    const db = await getReadOnlyDatabase();
    return queryLiveLeads(db, query);
  });
}

export async function fetchDashboardLeadDetail(
  mode: DataMode,
  query: ValidatedLeadDetailQuery,
): Promise<LeadDetailResponse | null> {
  if (mode === "synthetic") {
    return querySyntheticLeadDetail(query);
  }
  return runLiveRead(async () => {
    const db = await getReadOnlyDatabase();
    return queryLiveLeadDetail(db, query);
  });
}

export async function fetchDashboardFilterOptions(
  mode: DataMode,
): Promise<FilterOptionsResponse> {
  if (mode === "synthetic") {
    return querySyntheticFilterOptions();
  }
  return runLiveRead(async () => {
    const db = await getReadOnlyDatabase();
    return queryLiveFilterOptions(db);
  });
}

export async function fetchDashboardFilterOptionSearch(
  mode: DataMode,
  field: SearchableFilterField,
  optionSearch: string,
): Promise<FilterOptionSearchResponse> {
  if (mode === "synthetic") {
    return querySyntheticFilterOptionSearch(field, optionSearch);
  }
  return runLiveRead(async () => {
    const db = await getReadOnlyDatabase();
    return queryLiveFilterOptionSearch(db, field, optionSearch);
  });
}

export async function fetchDashboardExportLeads(
  mode: DataMode,
  query: ValidatedExportQuery,
): Promise<LeadListItem[]> {
  if (mode === "synthetic") {
    return querySyntheticExportLeads(query);
  }
  return runLiveRead(async () => {
    const db = await getReadOnlyDatabase();
    return queryLiveExportLeads(db, query);
  });
}
