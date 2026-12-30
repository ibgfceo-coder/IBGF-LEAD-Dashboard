import type { DataMode } from "@/lib/types";
import {
  isSyntheticPreviewEnabled,
  type HeaderLookup,
} from "@/server/runtime-mode";

export interface AuthorizedViewer {
  displayName: string;
  identityLabel: string;
  canExportCsv: boolean;
}

export type DashboardAuthResult =
  | {
      authorized: true;
      mode: DataMode;
      viewer: AuthorizedViewer;
    }
  | {
      authorized: false;
      status: 401 | 403;
      code: "AUTH_NOT_CONFIGURED" | "UNAUTHORIZED" | "FORBIDDEN";
      message: string;
    };

/**
 * Open, read-only dashboard access, explicitly requested by the owner with
 * client/manager approval. This is access policy, not an authenticated identity.
 * Synthetic fixtures remain restricted to explicit local development/test mode.
 */
export async function authorizeDashboardAccess(
  requestHeaders: HeaderLookup,
  env: NodeJS.ProcessEnv = process.env,
): Promise<DashboardAuthResult> {
  if (isSyntheticPreviewEnabled(env)) {
    return {
      authorized: true,
      mode: "synthetic",
      viewer: {
        displayName: "Synthetic Preview",
        identityLabel: "Synthetic Fixtures (Local Dev/Test Only)",
        canExportCsv: true,
      },
    };
  }

  void requestHeaders;
  return {
    authorized: true,
    mode: "live",
    viewer: {
      displayName: "Read-only access",
      identityLabel: "Open dashboard access — no signed-in identity",
      canExportCsv: true,
    },
  };
}
