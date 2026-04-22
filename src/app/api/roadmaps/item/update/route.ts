export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireUser, getActiveOrgId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function safeParseJsonObject(s: unknown): Record<string, any> {
  if (typeof s !== "string" || !s.trim()) return {};
  try {
    const obj = JSON.parse(s);
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
  } catch {
    return {};
  }
}

function toLines(text: string): string[] {
  return String(text ?? "")
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
}

/**
 * Your UI combines steps + checklist into a single textarea, using a literal "CHECKLIST:" divider.
 * This reverses that back into arrays for aiNotes.ai.enrichment.{steps,checklist}.
 */
function splitStepsAndChecklist(rawText: string): { steps: string[]; checklist: string[] } {
  const lines = String(rawText ?? "").split("\n");
  const idx = lines.findIndex((l) => l.trim().toUpperCase() === "CHECKLIST:");
  if (idx === -1) {
    return { steps: toLines(rawText), checklist: [] };
  }
  const a = lines.slice(0, idx).join("\n");
  const b = lines.slice(idx + 1).join("\n");
  return { steps: toLines(a), checklist: toLines(b) };
}

export async function POST(req: Request) {
  const user = await requireUser();
  const orgId = await getActiveOrgId(user.id);
  const form = await req.formData();

  const itemId = String(form.get("itemId") ?? "");
  const title = String(form.get("title") ?? "").trim();
  const description = String(form.get("description") ?? "").trim() || null;

  // keep string (schema requires)
  const code = String(form.get("code") ?? "").trim();

  const horizonIn = String(form.get("horizon") ?? "").trim();
  const statusIn = String(form.get("status") ?? "todo").trim();

  // ✅ NEW fields from UI
  const ownerIn = String(form.get("owner") ?? "").trim();
  const stepsText = String(form.get("steps") ?? "");
  const implNotesText = String(form.get("implNotes") ?? "");
  const notesIn = String(form.get("notes") ?? "").trim(); // client context / notes

  if (!orgId || !itemId || !title) {
    return NextResponse.redirect(new URL("/app/clients", req.url));
  }

  const item = await prisma.roadmapItem.findUnique({
    where: { id: itemId },
    include: { roadmap: { include: { client: true, items: true } } },
  });

  if (!item || item.roadmap.client.orgId !== orgId) {
    return NextResponse.redirect(new URL("/app/clients", req.url));
  }

  const prevH = String(item.horizon);
  const nextH = horizonIn && ["30", "90", "365"].includes(horizonIn) ? horizonIn : prevH;

  const horizonChanged = prevH !== nextH;

  let nextOrder = item.order;

  if (horizonChanged) {
    const inNew = (item.roadmap.items ?? []).filter(
      (x: any) => String(x.horizon) === String(nextH) && x.id !== item.id
    );
    const maxNew = inNew.reduce((m: number, x: any) => Math.max(m, Number(x.order ?? 0)), 0);
    nextOrder = maxNew + 1;
  }

  const status =
    statusIn === "done"
      ? "done"
      : statusIn === "blocked"
      ? "blocked"
      : statusIn === "in-progress"
      ? "in-progress"
      : "todo";

  // ✅ Update aiNotes JSON so UI can read owner/steps/risks, plus human notes.
  const aiObj = safeParseJsonObject(item.aiNotes);

  // Ensure nested structure exists
  aiObj.ai = aiObj.ai && typeof aiObj.ai === "object" ? aiObj.ai : {};
  aiObj.ai.human = aiObj.ai.human && typeof aiObj.ai.human === "object" ? aiObj.ai.human : {};
  aiObj.ai.enrichment =
    aiObj.ai.enrichment && typeof aiObj.ai.enrichment === "object" ? aiObj.ai.enrichment : {};

  // Human-entered fields
  if (ownerIn) aiObj.ai.human.owner = ownerIn;
  else aiObj.ai.human.owner = ""; // keep predictable; UI trims

  aiObj.ai.human.notes = notesIn || "";

  // Steps/checklist/risk arrays (so your UI reads them without needing legacy columns)
  const { steps, checklist } = splitStepsAndChecklist(stepsText);
  const risks = toLines(implNotesText);

  aiObj.ai.enrichment.steps = steps;
  aiObj.ai.enrichment.checklist = checklist;
  aiObj.ai.enrichment.risks = risks;

  await prisma.roadmapItem.update({
    where: { id: itemId },
    data: {
      title,
      description,
      code, // keep string
      horizon: nextH,
      order: nextOrder,
      status,
      aiNotes: JSON.stringify(aiObj),
    },
  });

  return NextResponse.redirect(new URL(`/app/roadmaps/${item.roadmap.id}`, req.url));
}
