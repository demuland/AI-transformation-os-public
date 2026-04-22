// src/app/api/clients/delete-now/route.ts
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireUser, getActiveOrgId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Stripe from "stripe";

function sameOriginQuick(req: Request): boolean {
  const origin = req.headers.get("origin");
  const referer = req.headers.get("referer");
  const host = req.headers.get("host");
  if (!host) return false;

  const hostFrom = (urlStr: string): string | null => {
    try {
      return new URL(urlStr).host;
    } catch {
      return null;
    }
  };

  const originHost = origin ? hostFrom(origin) : null;
  const refererHost = referer ? hostFrom(referer) : null;

  return (
    (originHost !== null && originHost === host) ||
    (refererHost !== null && refererHost === host)
  );
}

export async function POST(req: Request) {
  if (!sameOriginQuick(req)) {
    return NextResponse.json({ error: "Bad origin." }, { status: 403 });
  }

  const user = await requireUser();
  const orgId = await getActiveOrgId(user.id);

  const form = await req.formData();
  const clientId = String(form.get("clientId") ?? "").trim();

  if (!orgId || !clientId) {
    return NextResponse.redirect(new URL("/app/clients", req.url));
  }

  const client = await prisma.client.findFirst({
    where: { id: clientId, orgId },
    select: { id: true, status: true, stripeSubscriptionId: true },
  });

  if (!client) return NextResponse.redirect(new URL("/app/clients", req.url));

  if (client.status !== "active") {
    return NextResponse.redirect(new URL(`/app/clients/${client.id}`, req.url));
  }

  if (!client.stripeSubscriptionId || !process.env.STRIPE_SECRET_KEY) {
    return NextResponse.redirect(new URL(`/app/clients/${client.id}?err=no_sub`, req.url));
  }

  const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { apiVersion: "2024-06-20" as any });

  // Require “cancel scheduled” first (your rule)
  const sub = await stripe.subscriptions.retrieve(client.stripeSubscriptionId);
  if (!sub.cancel_at_period_end) {
    return NextResponse.redirect(new URL(`/app/clients/${client.id}?err=cancel_first`, req.url));
  }

  // Prevent any further billing: cancel immediately now
  await stripe.subscriptions.cancel(client.stripeSubscriptionId);

  // Clean DB
  await prisma.$transaction([
    prisma.auditAnswer.deleteMany({ where: { audit: { clientId } } }),
    prisma.categoryScore.deleteMany({ where: { audit: { clientId } } }),
    prisma.roadmapItem.deleteMany({ where: { roadmap: { clientId } } }),
    prisma.roadmap.deleteMany({ where: { clientId } }),
    prisma.auditRun.deleteMany({ where: { clientId } }),
    prisma.blueprintUse.deleteMany({ where: { clientId } }),
    prisma.engagementContext.deleteMany({ where: { clientId } }),
    prisma.client.delete({ where: { id: clientId } }),
  ]);

  return NextResponse.redirect(new URL("/app/clients?deleted=1", req.url));
}
