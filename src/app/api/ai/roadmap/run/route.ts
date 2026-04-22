// src/app/api/ai/roadmap/run/route.ts
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Kickoff should be fast; no need for 300s anymore
export const maxDuration = 30;

import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { qstashPublishJSON } from "@/lib/qstash";

const AI_MAX_RUNS_PER_DAY = Number(process.env.AI_MAX_RUNS_PER_DAY ?? "50");
const COOLDOWN_MS = 2 * 60 * 1000; // 2 minutes
const STUCK_MS = Number(process.env.AI_STUCK_MS ?? "120000"); // 2 minutes

function startOfLocalDay(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

function traceId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export async function POST(req: Request) {
  const tid = traceId();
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

  console.log(`[ai-run:${tid}] kickoff request`, { roadmapId, orgId, status, last });

  // If it's "running" but stale, assume it got killed previously and allow restart
  if (status.toLowerCase().startsWith("running:") && last && now - last > STUCK_MS) {
    console.warn(`[ai-run:${tid}] stale running status detected; resetting`, {
      roadmapId,
      status,
      ageMs: now - last,
    });

    await prisma.roadmap.update({
      where: { id: roadmapId },
      data: {
        aiStatus: "error",
        aiError: `Stale running status detected (likely server timeout). Previous status=${status}`,
        aiUpdatedAt: new Date(),
      },
    });
  } else {
    // Prevent double-run (fresh running)
    if (status.toLowerCase().startsWith("running:")) {
      return NextResponse.redirect(new URL(`/app/roadmaps/${roadmapId}?ai=running`, req.url));
    }
  }

  // Cooldown using aiUpdatedAt
  if (last && now - last < COOLDOWN_MS) {
    return NextResponse.redirect(new URL(`/app/roadmaps/${roadmapId}?ai=cooldown`, req.url));
  }

  // Soft daily cap without OrgUsage/AuditLog tables
  const dayStart = startOfLocalDay();
  const todaysRunsApprox = await prisma.roadmap.count({
    where: { orgId, aiUpdatedAt: { gte: dayStart } },
  });

  if (todaysRunsApprox >= AI_MAX_RUNS_PER_DAY) {
    return NextResponse.redirect(new URL(`/app/roadmaps/${roadmapId}?ai=cap`, req.url));
  }

  // Mark as starting (keeps your UI consistent immediately)
  await prisma.roadmap.update({
    where: { id: roadmapId },
    data: {
      aiStatus: "running:context",
      aiError: "",
      aiUpdatedAt: new Date(),
    },
  });

  console.log(`[ai-run:${tid}] enqueueing qstash worker`, { roadmapId });

  // Enqueue the first worker invocation (items phase)
  try {
    await qstashPublishJSON("/api/ai/roadmap/run/chunk", {
      roadmapId,
      orgId,
      phase: "items",
    });
  } catch (e: any) {
    const msg = String(e?.message ?? e);
    console.error(`[ai-run:${tid}] failed to enqueue qstash job`, { roadmapId, err: msg });

    await prisma.roadmap
      .update({
        where: { id: roadmapId },
        data: {
          aiStatus: "error",
          aiError: `Failed to enqueue background job: ${msg}`,
          aiUpdatedAt: new Date(),
        },
      })
      .catch(() => {});

    return NextResponse.redirect(new URL(`/app/roadmaps/${roadmapId}?ai=error`, req.url));
  }

  return NextResponse.redirect(new URL(`/app/roadmaps/${roadmapId}?ai=queued`, req.url));
}
