export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const { orgId } = await requireOrgContext();
  const form = await req.formData();
  const itemId = String(form.get("itemId") ?? "");

  const item = await prisma.roadmapItem.findUnique({
    where: { id: itemId },
    include: { roadmap: true }
  });
  if (!item || item.roadmap.orgId !== orgId) return NextResponse.redirect(new URL("/app", req.url));

  await prisma.roadmapItem.update({
    where: { id: itemId },
    data: { status: item.status === "done" ? "todo" : "done" }
  });

  return NextResponse.redirect(new URL(`/app/roadmaps/${item.roadmapId}`, req.url));
}
