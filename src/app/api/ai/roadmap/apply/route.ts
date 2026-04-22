export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function parseSuggestions(jsonText: string | null): any[] {
  if (!jsonText) return [];
  try {
    const obj = JSON.parse(jsonText);
    return Array.isArray(obj?.suggestions) ? obj.suggestions : [];
  } catch {
    return [];
  }
}

export async function POST(req: Request) {
  const { orgId } = await requireOrgContext();
  const form = await req.formData();
  const roadmapId = String(form.get("roadmapId") ?? "");
  const idx = Number(String(form.get("idx") ?? "0"));

  const roadmap = await prisma.roadmap.findUnique({
    where: { id: roadmapId },
    include: { items: true, client: true },
  });
  if (!roadmap || roadmap.orgId !== orgId) {
    return NextResponse.redirect(new URL("/app/clients", req.url));
  }

  const suggestions = parseSuggestions(roadmap.aiSuggestionsJson ?? null);
  const s = suggestions[idx];
  if (!s) return NextResponse.redirect(new URL(`/app/roadmaps/${roadmap.id}`, req.url));

  const type = String(s.type ?? "");
  const horizon = String(s.horizon ?? "30");
  const title = String(s.title ?? "").trim();
  const details = String(s.details ?? "").trim();

  if (type === "add" && title) {
    const nextOrder =
      (roadmap.items?.reduce((m: number, it: any) => Math.max(m, Number(it.order ?? 0)), 0) ?? 0) + 1;

    await prisma.roadmapItem.create({
      data: {
        roadmapId: roadmap.id,
        horizon,
        order: nextOrder,
        code: "",
        title,
        description: details || null,
        status: "todo",
      },
    });
  }

  if (type === "edit") {
    const targetId = String(s.targetItemId ?? "");
    if (targetId) {
      await prisma.roadmapItem.update({
        where: { id: targetId },
        data: {
          title: title || undefined,
          description: details || undefined,
        },
      }).catch(() => {});
    }
  }

  if (type === "remove") {
    const targetId = String(s.targetItemId ?? "");
    if (targetId) {
      await prisma.roadmapItem.delete({ where: { id: targetId } }).catch(() => {});
    }
  }

  // leave suggestions as-is for now (simple MVP)
  return NextResponse.redirect(new URL(`/app/roadmaps/${roadmap.id}`, req.url));
}
