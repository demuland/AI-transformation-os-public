// roadmap/status/route
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function hasEnrichedSteps(aiNotes: unknown): boolean {
  if (typeof aiNotes !== "string" || !aiNotes.trim()) return false;
  try {
    const obj = JSON.parse(aiNotes);
    const steps = obj?.ai?.enrichment?.steps;
    return Array.isArray(steps) && steps.some((s: any) => String(s).trim().length > 0);
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  const { orgId } = await requireOrgContext();
  const form = await req.formData();
  const roadmapId = String(form.get("roadmapId") ?? "").trim();
  if (!roadmapId) return NextResponse.json({ ok: false, error: "missing roadmapId" }, { status: 400 });

  const roadmap = await prisma.roadmap.findUnique({
    where: { id: roadmapId },
    select: {
      id: true,
      orgId: true,
      aiStatus: true,
      aiError: true,
      aiUpdatedAt: true,
      aiSummary: true,
      aiSuggestionsJson: true,
      items: { select: { aiNotes: true } },
    },
  });

  if (!roadmap || roadmap.orgId !== orgId) {
    return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });
  }

  const deepenedCount = (roadmap.items ?? []).filter((it: any) => hasEnrichedSteps(it.aiNotes)).length;

  return NextResponse.json({
    ok: true,
    aiStatus: roadmap.aiStatus ?? "",
    aiError: roadmap.aiError ?? "",
    aiUpdatedAt: roadmap.aiUpdatedAt ? roadmap.aiUpdatedAt.toISOString() : null,
    aiSummary: roadmap.aiSummary ?? "",
    hasSuggestions: !!roadmap.aiSuggestionsJson,
    deepenedCount,
    totalItems: (roadmap.items ?? []).length,
  });
}
