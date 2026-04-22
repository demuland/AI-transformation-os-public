// src/app/api/audits/[auditId]/answers/route.ts
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function jsonError(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

type AnswerInput = {
  questionId: string;
  score: number | null;
  evidence: string | null;
};

function normalizeAnswer(x: any): AnswerInput | null {
  const questionId = String(x?.questionId ?? "").trim();
  if (!questionId) return null;

  const rawScore = x?.score;
  const score =
    rawScore === null || rawScore === undefined || rawScore === ""
      ? null
      : Number(rawScore);

  if (score !== null && !Number.isFinite(score)) return null;

  const evidenceRaw = x?.evidence;
  const evidence =
    evidenceRaw === null || evidenceRaw === undefined
      ? null
      : String(evidenceRaw).trim() || null;

  return { questionId, score, evidence };
}

export async function PATCH(req: Request, ctx: { params: { auditId: string } }) {
  const { orgId } = await requireOrgContext();
  const auditId = String(ctx?.params?.auditId ?? "").trim();
  if (!auditId) return jsonError("Missing auditId.");

  // Ensure the run belongs to the org and is still editable
  const run = await prisma.auditRun.findFirst({
    where: { id: auditId, orgId },
    select: { id: true, status: true },
  });
  if (!run) return jsonError("Audit run not found.", 404);
  if (run.status !== "draft") return jsonError("Audit is not editable.", 409);

  let body: any;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON body.");
  }

  let items: AnswerInput[] = [];

  if (Array.isArray(body?.answers)) {
    items = body.answers
      .map(normalizeAnswer)
      .filter((x: AnswerInput | null): x is AnswerInput => !!x);
  } else {
    const one = normalizeAnswer(body);
    if (one) items = [one];
  }

  if (items.length === 0) return jsonError("No valid answers provided.");

  // Optional: validate questionIds belong to this run's template to prevent garbage writes
  const runTemplate = await prisma.auditRun.findFirst({
    where: { id: auditId, orgId },
    select: { templateId: true },
  });

  const validQuestions = await prisma.auditQuestion.findMany({
    where: { section: { templateId: runTemplate!.templateId } },
    select: { id: true },
  });
  const validSet = new Set(validQuestions.map((q) => q.id));

  items = items.filter((a) => validSet.has(a.questionId));
  if (items.length === 0) return jsonError("No answers matched template questions.");

  // Upsert each (uses @@unique([auditId, questionId]))
  // Prisma generates a compound where input like: auditId_questionId
  const saved: string[] = [];

  for (const a of items) {
    await prisma.auditAnswer.upsert({
      where: {
        auditId_questionId: {
          auditId,
          questionId: a.questionId,
        },
      },
      create: {
        auditId,
        questionId: a.questionId,
        score: a.score,
        evidence: a.evidence,
      },
      update: {
        score: a.score,
        evidence: a.evidence,
      },
    });
    saved.push(a.questionId);
  }

  // Touch updatedAt on the run (helps UI show “last saved”)
  await prisma.auditRun.update({
    where: { id: auditId },
    data: {}, // updatedAt @updatedAt will bump automatically
  });

  return NextResponse.json({
    ok: true,
    auditId,
    savedCount: saved.length,
    savedQuestionIds: saved,
  });
}
