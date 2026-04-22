// src/app/api/ai/roadmap/run/chunk/route.ts
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyQstashRequest, qstashPublishJSON } from "@/lib/qstash";

import { callOpenAIJson } from "@/lib/ai/openai";
import { buildAiContext } from "@/lib/ai/buildAiContext";

import { roadmapEnrichPrompt, type RoadmapEnrichOut } from "@/lib/ai/prompts/roadmap-enrich.v1";
import { executiveSummaryPrompt, type ExecSummaryOut } from "@/lib/ai/prompts/executive-summary.v1";
import { roadmapSuggestionsPrompt, type RoadmapSuggestionsOut } from "@/lib/ai/prompts/roadmap-suggestions.v1";

function resolveModel(explicit?: string) {
  return process.env.OPENAI_MODEL || explicit || "gpt-5-mini";
}

function safeParseJsonObject(s: unknown): Record<string, any> {
  if (typeof s !== "string" || !s.trim()) return {};
  try {
    const obj = JSON.parse(s);
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
  } catch {
    return {};
  }
}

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

function sortItems(a: any, b: any) {
  const ha = String(a.horizon ?? "");
  const hb = String(b.horizon ?? "");
  if (ha !== hb) return ha.localeCompare(hb);
  return Number(a.order ?? 0) - Number(b.order ?? 0);
}

async function scheduleNext(payload: any) {
  await qstashPublishJSON("/api/ai/roadmap/run/chunk", payload);
}

export async function POST(req: Request) {
  const raw = await req.text();

  //try {
  //  await verifyQstashRequest(req, raw);
  //} catch (e: any) {
  //  return NextResponse.json({ ok: false, error: String(e?.message ?? e) }, { status: 401 });
  //}

  let payload: any = {};
  try {
    payload = JSON.parse(raw || "{}");
  } catch {
    return NextResponse.json({ ok: false, error: "invalid json" }, { status: 400 });
  }

  const roadmapId = String(payload.roadmapId ?? "").trim();
  const orgId = String(payload.orgId ?? "").trim();
  const phase = String(payload.phase ?? "items");

  if (!roadmapId || !orgId) {
    return NextResponse.json({ ok: false, error: "missing roadmapId/orgId" }, { status: 400 });
  }

  const rm = await prisma.roadmap.findUnique({
    where: { id: roadmapId },
    include: { items: true },
  });

  if (!rm || rm.orgId !== orgId) {
    return NextResponse.json({ ok: false, error: "not found" }, { status: 404 });
  }

  if (String(rm.aiStatus ?? "").toLowerCase() === "ready") {
    return NextResponse.json({ ok: true, noop: true });
  }

  try {
    const ctx = await buildAiContext(roadmapId, orgId);

    if (phase === "summary") {
      await prisma.roadmap.update({
        where: { id: roadmapId },
        data: { aiStatus: "running:exec_summary", aiUpdatedAt: new Date(), aiError: null },
      });

      const summary = await callOpenAIJson<ExecSummaryOut>({
        system: executiveSummaryPrompt.system,
        user: executiveSummaryPrompt.user(ctx),
        schemaName: executiveSummaryPrompt.schemaName,
        schema: executiveSummaryPrompt.schema,
        model: resolveModel(executiveSummaryPrompt.model),
      });

      // Serialize structured { opening, themes } as JSON into the existing aiSummary text column.
      // No migration needed. parseExecSummary() handles both this and legacy flat strings.
      await prisma.roadmap.update({
        where: { id: roadmapId },
        data: {
          aiSummary: JSON.stringify({
            opening: String(summary.opening ?? "").trim(),
            themes: Array.isArray(summary.themes) ? summary.themes : [],
          }),
          aiStatus: "running:suggestions",
          aiUpdatedAt: new Date(),
          aiError: null,
        },
      });

      await scheduleNext({ roadmapId, orgId, phase: "suggestions" });
      return NextResponse.json({ ok: true, phase: "summary" });
    }

    if (phase === "suggestions") {
      await prisma.roadmap.update({
        where: { id: roadmapId },
        data: { aiStatus: "running:suggestions", aiUpdatedAt: new Date(), aiError: null },
      });

      const suggestions = await callOpenAIJson<RoadmapSuggestionsOut>({
        system: roadmapSuggestionsPrompt.system,
        user: roadmapSuggestionsPrompt.user(ctx),
        schemaName: roadmapSuggestionsPrompt.schemaName,
        schema: roadmapSuggestionsPrompt.schema,
        model: resolveModel(roadmapSuggestionsPrompt.model),
      });

      await prisma.roadmap.update({
        where: { id: roadmapId },
        data: {
          aiSuggestionsJson: JSON.stringify(suggestions),
          aiStatus: "ready",
          aiUpdatedAt: new Date(),
          aiError: null,
        },
      });

      return NextResponse.json({ ok: true, phase: "suggestions" });
    }

    // ===== items phase =====
    const CHUNK_SIZE = Number(process.env.AI_ENRICH_CHUNK_SIZE || 5);

    const items = (rm.items ?? []).slice().sort(sortItems);
    const remaining = items.filter((it: any) => !hasEnrichedSteps(it.aiNotes));

    if (remaining.length === 0) {
      await scheduleNext({ roadmapId, orgId, phase: "summary" });
      return NextResponse.json({ ok: true, phase: "items", done: true });
    }

    const batch = remaining.slice(0, CHUNK_SIZE);

    const total = items.length;
    const done = total - remaining.length;
    await prisma.roadmap.update({
      where: { id: roadmapId },
      data: {
        aiStatus: `running:enrich(${Math.min(done + batch.length, total)}/${total})`,
        aiUpdatedAt: new Date(),
        aiError: null,
      },
    });

    const ctxBatch = {
      ...ctx,
      roadmap: {
        ...ctx.roadmap,
        items: batch.map((x: any) => {
          const full = (ctx.roadmap.items ?? []).find((it: any) => String(it.id) === String(x.id));
          return {
            code: String(x.code),
            horizon: String(x.horizon),
            title: String(x.title ?? ""),
            description: x.description ?? null,
            whySelected: (full as any)?.whySelected ?? null,
          };
        }),
      },
    };

    const enrichChunk = await callOpenAIJson<RoadmapEnrichOut>({
      system: roadmapEnrichPrompt.system,
      user: roadmapEnrichPrompt.user(ctxBatch as any),
      schemaName: roadmapEnrichPrompt.schemaName,
      schema: roadmapEnrichPrompt.schema,
      model: resolveModel(roadmapEnrichPrompt.model),
    });

    const byCode = new Map<string, RoadmapEnrichOut["items"][number]>();
    for (const it of enrichChunk.items ?? []) {
      if (!it?.code || !it?.description) continue;
      byCode.set(String(it.code), {
        code: String(it.code),
        description: String(it.description).trim(),
        steps: Array.isArray(it.steps) ? it.steps.map(String).filter(Boolean) : [],
        risks: Array.isArray(it.risks) ? it.risks.map(String).filter(Boolean) : [],
        checklist: Array.isArray(it.checklist) ? it.checklist.map(String).filter(Boolean) : [],
      });
    }

    await prisma.$transaction(async (tx) => {
      for (const item of batch as any[]) {
        const enriched = byCode.get(String(item.code));
        if (!enriched) continue;

        const current = await tx.roadmapItem.findUnique({
          where: { id: item.id },
          select: { aiNotes: true },
        });

        const base = safeParseJsonObject(current?.aiNotes);

        const nextAiNotes = {
          ...base,
          ai: {
            ...(base.ai ?? {}),
            enrichment: {
              description: enriched.description,
              steps: enriched.steps,
              risks: enriched.risks,
              checklist: enriched.checklist,
            },
            meta: {
              ...(base.ai?.meta ?? {}),
              promptId: roadmapEnrichPrompt.id,
              updatedAt: new Date().toISOString(),
            },
          },
        };

        await tx.roadmapItem.update({
          where: { id: item.id },
          data: {
            description: enriched.description,
            aiNotes: JSON.stringify(nextAiNotes),
          },
        });
      }
    });

    await scheduleNext({ roadmapId, orgId, phase: "items" });

    return NextResponse.json({ ok: true, phase: "items", processed: batch.length });
  } catch (e: any) {
    const msg = String(e?.message ?? e);

    await prisma.roadmap
      .update({
        where: { id: roadmapId },
        data: { aiStatus: "error", aiError: msg, aiUpdatedAt: new Date() },
      })
      .catch(() => {});

    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
