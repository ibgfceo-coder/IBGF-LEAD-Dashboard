"use client";

import Image from "next/image";
import { formatDateTimeIst } from "@/lib/timezone";
import type { DataMode } from "@/lib/types";
import type { AuthorizedViewer } from "@/server/auth";

interface DashboardHeaderProps {
  viewer: AuthorizedViewer;
  dataMode: DataMode;
  lastUpdatedAt: string | null;
  isRefreshing: boolean;
  onRefresh: () => void;
}

export function DashboardHeader({
  viewer,
  dataMode,
  lastUpdatedAt,
  isRefreshing,
  onRefresh,
}: DashboardHeaderProps) {
  return (
    <>
      {dataMode === "synthetic" ? (
        <div className="preview-banner" role="region" aria-label="Preview mode">
          <div className="preview-banner-inner">
            <span className="preview-badge">Synthetic Preview Data</span>
            <span className="preview-banner-text">
              Local development/test fixtures only — not connected to the live
              IBGF MongoDB database.
            </span>
          </div>
        </div>
      ) : null}

      <header className="dash-header">
        <div className="dash-container dash-header-inner">
          <div className="brand-lockup">
            <Image
              src="/images/ibgf-logo.webp"
              alt="International Beach Games Federation logo"
              width={48}
              height={42}
              className="brand-logo"
              priority
            />
            <div className="brand-titles">
              <p className="eyebrow">INTERNATIONAL BEACH GAMES FEDERATION</p>
              <h1 className="dash-title">IBGF Lead Dashboard</h1>
            </div>
          </div>

          <div className="header-controls">
            <span
              className="identity-pill"
              title={viewer.identityLabel}
              aria-label={`Access mode: ${viewer.displayName}`}
            >
              <span className="identity-dot" aria-hidden="true" />
              <span>{viewer.displayName}</span>
            </span>

            <span className="last-updated" aria-live="polite">
              Last updated:{" "}
              {lastUpdatedAt
                ? formatDateTimeIst(lastUpdatedAt)
                : "Not updated yet"}
            </span>

            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-busy={isRefreshing}
            >
              {isRefreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </div>
      </header>
    </>
  );
}
