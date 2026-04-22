export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Link from "next/link";

function StatusPill({ status }: { status: string }) {
  const label =
    status === "active" ? "Active" :
    status === "internal" ? "Internal" :
    status === "pending" ? "Pending payment" :
    status === "expired" ? "Closed" :
    status;

  return (
    <span
      className="small"
      style={{
        padding: "4px 8px",
        borderRadius: 999,
        border: "1px solid #e5e7eb",
        background: "#fafafa",
        fontWeight: 600,
        whiteSpace: "nowrap",
      }}
    >
      {label}
    </span>
  );
}

export default async function ClientsPage() {
  const { orgId } = await requireOrgContext();

  const clients = await prisma.client.findMany({
    where: { orgId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      name: true,
      industry: true,
      status: true,
    },
  });

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <h2>Organization Workspaces</h2>
        <Link href="/app/clients/new"><button>New Client</button></Link>
      </div>

      <div className="hr" />

      {clients.length === 0 && <p className="small">No clients yet.</p>}

      {clients.map((c) => {
        const canOpen = c.status === "active" || c.status === "internal";
        const isPending = c.status === "pending";
        const isExpired = c.status === "expired";

        // You’ll implement this route in the next step:
        // - pending: starts Stripe checkout (or shows “payments disabled”)
        // - expired: reactivation flow
        const checkoutHref = `/app/clients/${c.id}/checkout`;

        return (
          <div key={c.id} className="card">
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
              <div>
                <div className="row" style={{ gap: 10, alignItems: "center" }}>
                  <div style={{ fontWeight: 700 }}>{c.name}</div>
                  <StatusPill status={c.status} />
                </div>
                <div className="small">{c.industry ?? "—"}</div>
              </div>

              {canOpen ? (
                <Link href={`/app/clients/${c.id}`}><button>Open</button></Link>
              ) : isPending ? (
                <Link href={checkoutHref}><button>Checkout</button></Link>
              ) : isExpired ? (
                <Link href={`/app/clients/${c.id}`}><button>Closed</button></Link>
              ) : (
                <Link href={`/app/clients/${c.id}`}><button>Open</button></Link>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
