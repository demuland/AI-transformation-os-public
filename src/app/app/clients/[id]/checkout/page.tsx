// src/app/app/clients/[id]/checkout/page.tsx
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { baseUrlFromHeaders } from "@/lib/baseUrl";

type PageProps = { params: { id: string } };

function stripeEnabled() {
  return Boolean(process.env.STRIPE_SECRET_KEY) && Boolean(process.env.STRIPE_PRICE_ID);
}

export default async function ClientCheckoutPage({ params }: PageProps) {
  const { orgId } = await requireOrgContext();
  const clientId = params.id;

  const client = await prisma.client.findFirst({
    where: { id: clientId, orgId },
    select: { id: true, status: true, name: true },
  });

  if (!client) redirect("/app/clients");

  // Already open
  if (client.status === "active" || client.status === "internal") {
    redirect(`/app/clients/${client.id}`);
  }

  // Only allow checkout for pending/expired
  if (client.status !== "pending" && client.status !== "expired") {
    return (
      <div className="card">
        <h2>Checkout</h2>
        <p className="small">Workspace is not eligible for checkout.</p>
        <a href="/app/clients">
          <button>Back</button>
        </a>
      </div>
    );
  }

  if (!stripeEnabled()) {
    return (
      <div className="card">
        <h2>Checkout</h2>
        <p className="small">Payments aren’t enabled yet.</p>
        <div className="row" style={{ gap: 10 }}>
          <a href="/app/clients">
            <button>Back to workspaces</button>
          </a>
          <a href={`/app/clients/${client.id}/checkout`}>
            <button>Try again</button>
          </a>
        </div>
      </div>
    );
  }

  // ✅ Critical fix: always return to the same host the user is currently on
  // This prevents session cookie loss on redirect (UNAUTHENTICATED).
  const baseUrl = baseUrlFromHeaders(headers());

  const Stripe = (await import("stripe")).default;
  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY!, {
    apiVersion: "2024-06-20" as any,
  });

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    line_items: [{ price: process.env.STRIPE_PRICE_ID!, quantity: 1 }],
    success_url: `${baseUrl}/app/clients/${client.id}?checkout=success`,
    cancel_url: `${baseUrl}/app/clients/${client.id}?checkout=cancel`,
    client_reference_id: client.id,
    metadata: { orgId, clientId: client.id },
  });

  // Store session id for debugging/reconciliation
  await prisma.client.update({
    where: { id: client.id },
    data: { stripeCheckoutSessionId: session.id, status: "pending" },
  });

  if (!session.url) {
    return (
      <div className="card">
        <h2>Checkout</h2>
        <p className="small">Checkout session created but no redirect URL returned.</p>
        <a href="/app/clients">
          <button>Back</button>
        </a>
      </div>
    );
  }

  redirect(session.url);
}
