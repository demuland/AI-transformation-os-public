export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { callOpenAIJson } from "@/lib/ai/openai";
import { buildAiContext } from "@/lib/ai/buildAiContext";
import { itemQaPrompt, type ItemQaOut } from "@/lib/ai/prompts/item-qa.v1";

const QA_COOLDOWN_MS = Number(process.env.AI_QA_COOLDOWN_MS ?? "8000"); // 8s
const QA_MAX_PER_ITEM_PER_DAY = Number(process.env.AI_QA_MAX_PER_ITEM_PER_DAY ?? "50");

function safeParseJsonObject(s: unknown): Record<string, any> {
  if (typeof s !== "string" || !s.trim()) return {};
  try {
    const obj = JSON.parse(s);
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
  } catch {
    return {};
  }
}

function dayKey(d = new Date()) {
  // local day key: YYYY-MM-DD
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

export async function POST(req: Request) {
  const { orgId } = await requireOrgContext();
  const form = await req.formData();
  const itemId = String(form.get("itemId") ?? "").trim();
  const question = String(form.get("question") ?? "").trim();

  if (!itemId || !question) {
    return NextResponse.redirect(new URL("/app/clients", req.url));
  }

  const item = await prisma.roadmapItem.findUnique({
    where: { id: itemId },
    include: { roadmap: true },
  });

  if (!item) return NextResponse.redirect(new URL("/app/clients", req.url));

  // ownership check via roadmap orgId
  const roadmap = await prisma.roadmap.findUnique({ where: { id: item.roadmapId } });
  if (!roadmap || roadmap.orgId !== orgId) {
    return NextResponse.redirect(new URL("/app/clients", req.url));
  }

  const now = Date.now();
  const today = dayKey(new Date());

  // Read existing aiNotes meta
  const base = safeParseJsonObject(item.aiNotes);
  const baseAi = (base.ai ?? {}) as any;
  const meta = (baseAi.meta ?? {}) as any;

  // Prevent double-run
  if (meta.qaRunning) {
    return NextResponse.redirect(new URL(`/app/roadmaps/${item.roadmapId}?qa=running`, req.url));
  }

  // Cooldown
  const lastAt = meta.qaLastAt ? new Date(String(meta.qaLastAt)).getTime() : 0;
  if (lastAt && now - lastAt < QA_COOLDOWN_MS) {
    return NextResponse.redirect(new URL(`/app/roadmaps/${item.roadmapId}?qa=cooldown`, req.url));
  }

  // Soft daily cap (per item)
  const prevDayKey = String(meta.qaDayKey ?? "");
  const prevCount = Number(meta.qaDayCount ?? 0);
  const nextCount = prevDayKey === today ? prevCount + 1 : 1;

  if (prevDayKey === today && prevCount >= QA_MAX_PER_ITEM_PER_DAY) {
    return NextResponse.redirect(new URL(`/app/roadmaps/${item.roadmapId}?qa=cap`, req.url));
  }

  // Mark running immediately (so concurrent clicks are blocked)
  const pre = {
    ...base,
    ai: {
      ...baseAi,
      meta: {
        ...meta,
        qaRunning: true,
        qaLastAt: new Date().toISOString(),
        qaDayKey: today,
        qaDayCount: nextCount,
      },
    },
  };

  await prisma.roadmapItem.update({
    where: { id: item.id },
    data: { aiNotes: JSON.stringify(pre) },
  });

  // build full context via new system
  const ctx = await buildAiContext(item.roadmapId, orgId);

  const user = `
${itemQaPrompt.user(ctx)}

Roadmap item:
- ID: ${item.id}
- CODE: ${item.code}
- HORIZON: ${String(item.horizon)}
- TITLE: ${item.title}
- DESCRIPTION: ${item.description ?? ""}
- STATUS: ${item.status}

Question:
${question}

Return JSON only.
`.trim();

  let answer = "";
  let error: string | null = null;

  try {
    const out = await callOpenAIJson<ItemQaOut>({
      system: itemQaPrompt.system,
      user,
      schemaName: itemQaPrompt.schemaName,
      schema: itemQaPrompt.schema,
      model: itemQaPrompt.model,
    });
    answer = String(out?.answer ?? "").trim();
  } catch (e: any) {
    error = String(e?.message ?? e);
  }

  // Re-read latest aiNotes (in case anything else updated it)
  const latest = await prisma.roadmapItem.findUnique({
    where: { id: item.id },
    select: { aiNotes: true },
  });

  const latestBase = safeParseJsonObject(latest?.aiNotes);
  const latestAi = (latestBase.ai ?? {}) as any;
  const latestMeta = (latestAi.meta ?? {}) as any;

  const next = {
    ...latestBase,
    ai: {
      ...latestAi,
      qaHistory: [
        ...((latestAi?.qaHistory ?? []) as any[]),
        {
          at: new Date().toISOString(),
          question,
          answer: error ? "" : answer,
          error: error ?? undefined,
          promptId: itemQaPrompt.id,
          model: itemQaPrompt.model,
        },
      ],
      meta: {
        ...latestMeta,
        qaRunning: false, // clear running flag
        qaLastAt: new Date().toISOString(),
        qaDayKey: today,
        qaDayCount: nextCount,
      },
    },
  };

  await prisma.roadmapItem.update({
    where: { id: item.id },
    data: { aiNotes: JSON.stringify(next) },
  });

  return NextResponse.redirect(new URL(`/app/roadmaps/${item.roadmapId}`, req.url));
}
