// src/app/api/clients/delete/route.ts
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireUser, getActiveOrgId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function sameOriginQuick(req: Request): boolean {
  // Pilot-grade CSRF mitigation:
  // allow only if Origin/Referer host matches current request host
  const origin = req.headers.get("origin");
  const referer = req.headers.get("referer");
  const host = req.headers.get("host");

  if (!host) return false;

  const hostFrom = (urlStr: string) => {
    try {
      return new URL(urlStr).host;
    } catch {
      return null;
    }
  };

  const originHost = origin ? hostFrom(origin) : null;
  const refererHost = referer ? hostFrom(referer) : null;

  // Require at least one to be present and match
  if (originHost && originHost === host) return true;
  if (refererHost && refererHost === host) return true;

  return false;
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

  if (!client) {
    return NextResponse.redirect(new URL("/app/clients", req.url));
  }

  // Only allow delete for pending/expired/internal
  const status = String(client.status || "");
  if (!["pending", "expired", "internal"].includes(status)) {
    return NextResponse.redirect(new URL(`/app/clients/${clientId}`, req.url));
  }

  // Extra safety: never delete if Stripe could still be billing
  // (pending sometimes has a checkout session but no subscription; that's fine)
  if (client.stripeSubscriptionId && status !== "expired") {
    return NextResponse.redirect(
      new URL(`/app/clients/${clientId}?err=cancel_first`, req.url)
    );
  }

  // Because your FKs are ON DELETE RESTRICT, delete children first.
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
