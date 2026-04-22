export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { requireUser, getActiveOrgId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

function canOpen(status: string | null | undefined): boolean {
  return status === "active" || status === "internal";
}

export async function POST(req: Request) {
  const user = await requireUser();
  const orgId = await getActiveOrgId(user.id);
  const form = await req.formData();

  const name = String(form.get("name") ?? "").trim();
  const industry = String(form.get("industry") ?? "").trim() || null;
  const notes = String(form.get("notes") ?? "").trim() || null;

  if (!orgId || !name) {
    return NextResponse.redirect(new URL("/app/clients", req.url));
  }

  // Quick exact-match check (fast path)
  const existing = await prisma.client.findFirst({
    where: { orgId, name },
    select: { id: true, status: true },
  });

  if (existing) {
    const href = canOpen(existing.status)
      ? `/app/clients/${existing.id}`
      : `/app/clients/${existing.id}/checkout`;
    return NextResponse.redirect(new URL(href, req.url));
  }

  // Case-insensitive dedupe (kept from your current approach)
  const sameOrg = await prisma.client.findMany({
    where: { orgId },
    select: { id: true, name: true, status: true },
  });
  const found = sameOrg.find((c) => (c.name ?? "").trim().toLowerCase() === name.toLowerCase());

  if (found) {
    const href = canOpen(found.status)
      ? `/app/clients/${found.id}`
      : `/app/clients/${found.id}/checkout`;
    return NextResponse.redirect(new URL(href, req.url));
  }

  // Create as pending (unpaid) by default
  const c = await prisma.client.create({
    data: { orgId, name, industry, notes, status: "pending" },
    select: { id: true },
  });

  // Immediately go to checkout (your chosen "less complex" flow)
  return NextResponse.redirect(new URL(`/app/clients/${c.id}/checkout`, req.url));
}
