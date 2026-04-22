// src/app/app/clients/[id]/page.tsx
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

import { requireUser, getActiveOrgId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import { redirect } from "next/navigation";
import Stripe from "stripe";

type Props = {
  params: { id: string };
  searchParams?: { checkout?: string; cancel?: string; err?: string };
};

function canOpen(status: string | null | undefined): boolean {
  return status === "active" || status === "internal";
}

export default async function ClientDetail({ params, searchParams }: Props) {
  const user = await requireUser();
  const orgId = await getActiveOrgId(user.id);

  if (!orgId) {
    return <div className="card">No active org.</div>;
  }

  const client = await prisma.client.findFirst({
    where: { id: params.id, orgId },
  });

  if (!client) return <div className="card">Not found.</div>;

  // Redirect pending straight to checkout (no locked screen for pending)
  if (client.status === "pending") {
    redirect(`/app/clients/${client.id}/checkout`);
  }

  const isOpen = canOpen(client.status);
  const isExpired = client.status === "expired";
  const isInternal = client.status === "internal";
  const isActivePaid = client.status === "active" && !isInternal;

  const checkoutState = String(searchParams?.checkout || "").trim();
  const justReturnedSuccess = checkoutState === "success";
  const justReturnedCancel = checkoutState === "cancel";

  const cancelState = String(searchParams?.cancel || "").trim();
  const justScheduledCancel = cancelState === "scheduled";

  const errState = String(searchParams?.err || "").trim();
  const mustCancelFirst = errState === "cancel_first";

  // If they just returned from Stripe "success" but the webhook hasn't flipped the status yet,
  // show a processing state instead of letting them click into flows that will bounce.
  const isActivating = justReturnedSuccess && !isOpen;

  // Stripe billing visibility (only for active paid workspaces)
  let billing: null | {
    cancelAtPeriodEnd: boolean;
    currentPeriodEnd: number; // unix seconds
  } = null;

  if (isActivePaid && client.stripeSubscriptionId && process.env.STRIPE_SECRET_KEY) {
    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: "2024-06-20" as any,
    });

    // Some Stripe SDK/type combos wrap objects as Response<T> (with .data).
    // Support both shapes.
    const res = await stripe.subscriptions.retrieve(client.stripeSubscriptionId);
    const sub: any = (res as any)?.data ?? res;

    billing = {
      cancelAtPeriodEnd: Boolean(sub?.cancel_at_period_end),
      currentPeriodEnd: Number(sub?.current_period_end),
    };
  }

  // Only load audits/roadmaps if workspace is open (or if you want read-only even when closed, change this)
  const audits = isOpen
    ? await prisma.auditRun.findMany({
        where: { clientId: client.id },
        orderBy: { createdAt: "desc" },
      })
    : [];

  const latestAudit = audits[0];

  // ✅ Find latest draft audit (for save + resume)
  const draftAudit = isOpen
    ? await prisma.auditRun.findFirst({
        where: { clientId: client.id, status: "draft" },
        // Prefer updatedAt if you added it; otherwise switch to createdAt.
        orderBy: { updatedAt: "desc" } as any,
      })
    : null;

  const roadmaps = isOpen
    ? await prisma.roadmap.findMany({
        where: { clientId: client.id },
        orderBy: { createdAt: "desc" },
      })
    : [];

  return (
    <div className="card">
      {/* Header */}
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <div>
          <h2>{client.name}</h2>
          <div className="small">{client.industry ?? "—"}</div>
          <div className="small" style={{ opacity: 0.8 }}>
            Status: <strong>{client.status ?? "—"}</strong>
          </div>
        </div>

        {/* Primary action depends on status */}
        {isOpen ? (
          <Link href={`/app/clients/${client.id}/audit`}>
            <button>{draftAudit ? "Resume Draft Audit" : "Run Audit"}</button>
          </Link>
        ) : (
          <Link href={`/app/clients/${client.id}/checkout`}>
            <button>Go to Checkout</button>
          </Link>
        )}
      </div>

      {/* Stripe return banners */}
      {justReturnedCancel && (
        <>
          <div className="hr" />
          <div className="card">
            <div style={{ fontWeight: 700 }}>Checkout canceled</div>
            <div className="small">No worries — you can restart checkout anytime.</div>
            <div className="row">
              <Link href={`/app/clients/${client.id}/checkout`}>
                <button>Restart Checkout</button>
              </Link>
              <Link href={`/app/clients/${client.id}`}>
                <button>Dismiss</button>
              </Link>
            </div>
          </div>
        </>
      )}

      {isActivating && (
        <>
          <div className="hr" />
          <div className="card">
            <div style={{ fontWeight: 700 }}>Activating workspace…</div>
            <div className="small">
              Payment completed. We’re waiting for Stripe to confirm via webhook. This usually takes
              a few seconds.
            </div>
            <div className="row" style={{ gap: 10 }}>
              <a href={`/app/clients/${client.id}`}>
                <button>Refresh</button>
              </a>
              <Link href={`/app/clients/${client.id}/checkout`}>
                <button>Back to Checkout</button>
              </Link>
            </div>
          </div>
        </>
      )}

      {justScheduledCancel && (
        <>
          <div className="hr" />
          <div className="card">
            <div style={{ fontWeight: 700 }}>Cancellation scheduled</div>
            <div className="small">
              This workspace will stay active until the end of the current billing period, then it
              will lock automatically.
            </div>
            <div className="row">
              <Link href={`/app/clients/${client.id}`}>
                <button>OK</button>
              </Link>
            </div>
          </div>
        </>
      )}

      {mustCancelFirst && (
        <>
          <div className="hr" />
          <div className="card">
            <div style={{ fontWeight: 700 }}>Cancel first</div>
            <div className="small">
              This workspace still has an active Stripe subscription. Cancel it first, then delete
              the workspace.
            </div>
          </div>
        </>
      )}

      <div className="hr" />

      {/* KPIs */}
      <div className="row">
        <div className="card" style={{ flex: 1 }}>
          <div className="small">Latest Readiness</div>
          <div className="kpi">{isOpen && latestAudit ? Math.round(latestAudit.overallScore) : "—"}</div>
        </div>
        <div className="card" style={{ flex: 1 }}>
          <div className="small">Audits</div>
          <div className="kpi">{isOpen ? audits.length : "—"}</div>
        </div>
        <div className="card" style={{ flex: 1 }}>
          <div className="small">Roadmaps</div>
          <div className="kpi">{isOpen ? roadmaps.length : "—"}</div>
        </div>
      </div>

      <div className="hr" />

      {/* Body gated by status */}
      {!isOpen ? (
        <div className="card">
          <div style={{ fontWeight: 700 }}>{isExpired ? "Workspace closed" : "Workspace locked"}</div>
          <div className="small">
            {isExpired
              ? "This workspace is closed. Reactivate it by completing checkout, or delete it."
              : "This workspace is not active yet. Complete checkout to run audits and generate roadmaps."}
          </div>

          <div className="row">
            <Link href={`/app/clients/${client.id}/checkout`}>
              <button>Go to Checkout</button>
            </Link>

            {isExpired && (
              <form method="post" action="/api/clients/delete">
                <input type="hidden" name="clientId" value={client.id} />
                <button type="submit">Delete workspace</button>
              </form>
            )}

            <Link href={`/app/clients`}>
              <button>Back to Workspaces</button>
            </Link>
          </div>
        </div>
      ) : (
        <>
          {/* Billing actions (active paid only, not internal) */}
          {isActivePaid && (
            <>
              <div className="card">
                <div style={{ fontWeight: 700 }}>Billing</div>

                {billing?.cancelAtPeriodEnd ? (
                  <div className="small" style={{ marginTop: 6 }}>
                    Cancellation scheduled for{" "}
                    <strong>{new Date(billing.currentPeriodEnd * 1000).toLocaleDateString()}</strong>
                    . Workspace will lock automatically after that date.
                  </div>
                ) : (
                  <div className="small" style={{ marginTop: 6 }}>
                    Active. Canceling schedules lockout at the end of the billing period.
                  </div>
                )}

                <div className="row" style={{ gap: 10, flexWrap: "wrap", marginTop: 10 }}>
                  <form method="post" action="/api/billing/cancel">
                    <input type="hidden" name="clientId" value={client.id} />
                    <button type="submit" disabled={Boolean(billing?.cancelAtPeriodEnd)}>
                      {billing?.cancelAtPeriodEnd ? "Cancellation Scheduled" : "Cancel (end of period)"}
                    </button>
                  </form>

                  {/* Optional: show delete-now only when cancellation is scheduled
                      (requires /api/clients/delete-now route) */}
                  {billing?.cancelAtPeriodEnd && (
                    <form method="post" action="/api/clients/delete-now">
                      <input type="hidden" name="clientId" value={client.id} />
                      <button type="submit">Delete workspace now</button>
                    </form>
                  )}
                </div>
              </div>
              <div className="hr" />
            </>
          )}

          {/* ✅ Resume Draft Audit card */}
          {draftAudit && (
            <>
              <div className="card">
                <div style={{ fontWeight: 700 }}>Draft Audit In Progress</div>
                <div className="small">
                  Last updated{" "}
                  {new Date(((draftAudit as any).updatedAt ?? draftAudit.createdAt) as any).toLocaleString()}
                </div>
                <div className="row" style={{ gap: 10 }}>
                  <Link href={`/app/clients/${client.id}/audit`}>
                    <button>Resume Draft Audit</button>
                  </Link>
                  <div className="small" style={{ opacity: 0.8 }}>
                    Start a brand new one from inside the audit page.
                  </div>
                </div>
              </div>
              <div className="hr" />
            </>
          )}

          {/* Latest audit */}
          {latestAudit && (
            <div className="card">
              <div style={{ fontWeight: 700 }}>Latest Audit</div>
              <div className="small">{new Date(latestAudit.createdAt).toLocaleString()}</div>
              <div className="row">
                <Link href={`/app/audits/${latestAudit.id}`}>
                  <button>View Scores</button>
                </Link>
                <Link href={`/app/roadmaps/generate?clientId=${client.id}&auditId=${latestAudit.id}`}>
                  <button>Generate Roadmap</button>
                </Link>
              </div>
            </div>
          )}

          <div className="hr" />

          {/* Roadmaps */}
          <div className="card">
            <div style={{ fontWeight: 700 }}>Roadmaps</div>
            {roadmaps.length === 0 && <div className="small">No roadmaps yet.</div>}
            {roadmaps.map((r) => (
              <div
                key={r.id}
                className="row"
                style={{ justifyContent: "space-between", alignItems: "center" }}
              >
                <div className="small">{new Date(r.createdAt).toLocaleString()}</div>
                <Link href={`/app/roadmaps/${r.id}`}>
                  <button>Open</button>
                </Link>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
