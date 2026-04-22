export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireUser, getActiveOrgId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  const user = await requireUser();
  const orgId = await getActiveOrgId(user.id);

  const form = await req.formData();
  const roadmapId = String(form.get("roadmapId") ?? "").trim();
  const title = String(form.get("title") ?? "").trim();
  const description = String(form.get("description") ?? "").trim() || null;
  const horizon = String(form.get("horizon") ?? "30").trim();
  const status = String(form.get("status") ?? "todo").trim();

  if (!orgId || !roadmapId || !title) {
    return NextResponse.redirect(new URL("/app/clients", req.url));
  }

  const roadmap = await prisma.roadmap.findUnique({
    where: { id: roadmapId },
    include: { client: true, items: true },
  });

  if (!roadmap || roadmap.client.orgId !== orgId) {
    return NextResponse.redirect(new URL("/app/clients", req.url));
  }

  const bucket = (roadmap.items ?? []).filter((it) => String(it.horizon) === String(horizon));
  const maxOrder = bucket.reduce((m, it) => Math.max(m, Number(it.order ?? 0)), 0);
  const nextOrder = maxOrder + 1;

  await prisma.roadmapItem.create({
    data: {
      roadmapId,
      title,
      description,
      horizon,
      status,
      order: nextOrder,
      code: "", // required by schema
    },
  });

  return NextResponse.redirect(new URL(`/app/roadmaps/${roadmapId}`, req.url));
}
