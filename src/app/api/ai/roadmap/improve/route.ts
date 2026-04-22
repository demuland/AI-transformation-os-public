export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { callOpenAIJson } from "@/lib/ai/openai";
import { buildAiContext } from "@/lib/ai/buildAiContext";
import {
  roadmapSuggestionsPrompt,
  type RoadmapSuggestionsOut,
} from "@/lib/ai/prompts/roadmap-suggestions.v1";

const AI_MAX_RUNS_PER_DAY = Number(process.env.AI_MAX_RUNS_PER_DAY ?? "50");
const COOLDOWN_MS = 2 * 60 * 1000; // 2 minutes (match /run)

function startOfLocalDay(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

export async function POST(req: Request) {
  const { orgId } = await requireOrgContext();
  const form = await req.formData();
  const roadmapId = String(form.get("roadmapId") ?? "").trim();
  if (!roadmapId) return NextResponse.redirect(new URL("/app/clients", req.url));

  const roadmap = await prisma.roadmap.findUnique({ where: { id: roadmapId } });
  if (!roadmap || roadmap.orgId !== orgId) {
    return NextResponse.redirect(new URL("/app/clients", req.url));
  }

  const now = Date.now();
  const status = String(roadmap.aiStatus ?? "");
  const last = roadmap.aiUpdatedAt ? new Date(roadmap.aiUpdatedAt).getTime() : 0;

  // Prevent double-run (same pattern as /run)
  if (status.toLowerCase().startsWith("running:")) {
    return NextResponse.redirect(new URL(`/app/roadmaps/${roadmapId}?ai=running`, req.url));
  }

  // If already queued/ready recently, treat as cooldown too (optional but helps)
  if (status.toLowerCase() === "queued") {
    return NextResponse.redirect(new URL(`/app/roadmaps/${roadmapId}?ai=queued`, req.url));
  }

  // Cooldown using aiUpdatedAt
  if (last && now - last < COOLDOWN_MS) {
    return NextResponse.redirect(new URL(`/app/roadmaps/${roadmapId}?ai=cooldown`, req.url));
  }

  // Soft daily cap (same approximation as /run)
  const dayStart = startOfLocalDay();
  const todaysRunsApprox = await prisma.roadmap.count({
    where: {
      orgId,
      aiUpdatedAt: { gte: dayStart },
    },
  });

  if (todaysRunsApprox >= AI_MAX_RUNS_PER_DAY) {
    return NextResponse.redirect(new URL(`/app/roadmaps/${roadmapId}?ai=cap`, req.url));
  }

  // Set running status immediately
  await prisma.roadmap.update({
    where: { id: roadmap.id },
    data: { aiStatus: "running:improve", aiError: null, aiUpdatedAt: new Date() },
  });

  try {
    const ctx = await buildAiContext(roadmap.id, orgId);

    const out = await callOpenAIJson<RoadmapSuggestionsOut>({
      system: roadmapSuggestionsPrompt.system,
      user: roadmapSuggestionsPrompt.user(ctx),
      schemaName: roadmapSuggestionsPrompt.schemaName,
      schema: roadmapSuggestionsPrompt.schema,
      model: roadmapSuggestionsPrompt.model,
    });

    await prisma.roadmap.update({
      where: { id: roadmap.id },
      data: {
        aiStatus: "ready",
        aiSummary: String(out.summary ?? "").trim(),
        aiSuggestionsJson: JSON.stringify({ suggestions: out.suggestions ?? [] }),
        aiError: null,
        aiUpdatedAt: new Date(),
      },
    });
  } catch (e: any) {
    await prisma.roadmap.update({
      where: { id: roadmap.id },
      data: { aiStatus: "error", aiError: String(e?.message ?? e), aiUpdatedAt: new Date() },
    });
  }

  return NextResponse.redirect(new URL(`/app/roadmaps/${roadmap.id}`, req.url));
}
