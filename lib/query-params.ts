import type { DashboardQueryState } from "@/lib/types";

export function buildFilterQueryParams(
  state: Pick<
    DashboardQueryState,
    | "preset"
    | "startDate"
    | "endDate"
    | "q"
    | "country"
    | "interest"
    | "utm_source"
    | "utm_medium"
    | "utm_campaign"
    | "attribution"
  >,
): URLSearchParams {
  const params = new URLSearchParams();
  params.set("preset", state.preset);

  if (state.preset === "custom" && state.startDate && state.endDate) {
    params.set("startDate", state.startDate);
    params.set("endDate", state.endDate);
  }

  const trimmedQ = state.q.trim();
  if (trimmedQ) {
    params.set("q", trimmedQ);
  }
  if (state.country) {
    params.set("country", state.country);
  }
  if (state.interest) {
    params.set("interest", state.interest);
  }
  if (state.utm_source) {
    params.set("utm_source", state.utm_source);
  }
  if (state.utm_medium) {
    params.set("utm_medium", state.utm_medium);
  }
  if (state.utm_campaign) {
    params.set("utm_campaign", state.utm_campaign);
  }
  if (state.attribution !== "all") {
    params.set("attribution", state.attribution);
  }

  return params;
}

export function buildLeadsQueryParams(
  state: DashboardQueryState,
): URLSearchParams {
  const params = buildFilterQueryParams(state);
  params.set("sort", state.sort);
  params.set("page", String(state.page));
  params.set("limit", String(state.limit));
  return params;
}

export function buildExportQueryParams(
  state: DashboardQueryState,
): URLSearchParams {
  const params = buildFilterQueryParams(state);
  params.set("sort", state.sort);
  return params;
}
