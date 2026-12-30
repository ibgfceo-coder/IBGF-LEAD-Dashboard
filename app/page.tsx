import { headers } from "next/headers";
import Image from "next/image";
import { DashboardShell } from "@/components/DashboardShell";
import { getTodayDateString } from "@/lib/timezone";
import { authorizeDashboardAccess } from "@/server/auth";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const requestHeaders = await headers();
  const auth = await authorizeDashboardAccess(requestHeaders);

  if (!auth.authorized) {
    return (
      <main id="dashboard-main" className="locked-page">
        <section
          className="locked-card"
          aria-labelledby="locked-heading"
          role="region"
        >
          <div className="locked-brand">
            <Image
              src="/images/ibgf-logo.webp"
              alt="International Beach Games Federation logo"
              width={56}
              height={49}
              priority
            />
            <div>
              <p className="eyebrow">INTERNATIONAL BEACH GAMES FEDERATION</p>
              <h1 id="locked-heading">IBGF Lead Dashboard</h1>
            </div>
          </div>

          <div className="locked-alert" role="status">
            <strong>Access locked (fail-closed)</strong>
            <p>{auth.message}</p>
          </div>

          <p className="locked-note">
            Live database access and lead records remain unavailable until an
            approved authentication provider, authorised staff allowlist, and
            read-only MongoDB credential are configured.
          </p>
        </section>
      </main>
    );
  }

  const initialTodayDate = getTodayDateString();

  return (
    <DashboardShell
      viewer={auth.viewer}
      dataMode={auth.mode}
      initialTodayDate={initialTodayDate}
    />
  );
}
