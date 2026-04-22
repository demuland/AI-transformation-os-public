export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireUser, getActiveOrgId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  const user = await requireUser();
  const orgId = await getActiveOrgId(user.id);
  const form = await req.formData();

  const itemId = String(form.get("itemId") ?? "");

  if (!orgId || !itemId) {
    return NextResponse.redirect(new URL("/app/clients", req.url));
  }

  const item = await prisma.roadmapItem.findUnique({
    where: { id: itemId },
    include: { roadmap: { include: { client: true } } },
  });

  if (!item || item.roadmap.client.orgId !== orgId) {
    return NextResponse.redirect(new URL("/app/clients", req.url));
  }

  const roadmapId = item.roadmapId;

  await prisma.roadmapItem.delete({ where: { id: itemId } });

  return NextResponse.redirect(new URL(`/app/roadmaps/${roadmapId}`, req.url));
}
