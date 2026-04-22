export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  const { orgId } = await requireOrgContext();
  const form = await req.formData();

  const itemId = String(form.get("itemId") ?? "");
  const dir = String(form.get("dir") ?? "up"); // up|down

  if (!itemId) return NextResponse.redirect(new URL("/app/clients", req.url));

  const item = await prisma.roadmapItem.findUnique({
    where: { id: itemId },
    include: { roadmap: { include: { client: true } } },
  });

  if (!item || item.roadmap.orgId !== orgId) {
    return NextResponse.redirect(new URL("/app/clients", req.url));
  }

  // Pull sibling items in same roadmap + horizon in stable order
  const siblings = await prisma.roadmapItem.findMany({
    where: { roadmapId: item.roadmapId, horizon: item.horizon },
    orderBy: { order: "asc" },
    select: { id: true, order: true },
  });

  const idx = siblings.findIndex((x) => x.id === item.id);
  if (idx < 0) return NextResponse.redirect(new URL(`/app/roadmaps/${item.roadmapId}`, req.url));

  const swapWith = dir === "down" ? idx + 1 : idx - 1;
  if (swapWith < 0 || swapWith >= siblings.length) {
    return NextResponse.redirect(new URL(`/app/roadmaps/${item.roadmapId}`, req.url));
  }

  const a = siblings[idx];
  const b = siblings[swapWith];

  const aOld = Number(a.order);
  const bOld = Number(b.order);

  // Choose a temp order that cannot collide within this roadmap+horizon.
  // (We keep orders non-negative, so using min-1 is safe.)
  const minOrder = siblings.reduce((m, x) => Math.min(m, Number(x.order)), Number.POSITIVE_INFINITY);
  const temp = Number.isFinite(minOrder) ? (minOrder - 1) : -1;

  // 3-step swap to avoid unique constraint collision:
  // A -> temp, B -> A_old, A -> B_old
  await prisma.$transaction([
    prisma.roadmapItem.update({ where: { id: a.id }, data: { order: temp } }),
    prisma.roadmapItem.update({ where: { id: b.id }, data: { order: aOld } }),
    prisma.roadmapItem.update({ where: { id: a.id }, data: { order: bOld } }),
  ]);

  return NextResponse.redirect(new URL(`/app/roadmaps/${item.roadmapId}`, req.url));
}
