// src/app/api/audits/[auditId]/route.ts
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function jsonError(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

export async function GET(_req: Request, ctx: { params: { auditId: string } }) {
  const { orgId } = await requireOrgContext();
  const auditId = String(ctx?.params?.auditId ?? "").trim();
  if (!auditId) return jsonError("Missing auditId.");

  const run = await prisma.auditRun.findFirst({
    where: { id: auditId, orgId },
    include: {
      template: {
        include: {
          sections: { include: { questions: true } },
        },
      },
      answers: true,
    },
  });

  if (!run) return jsonError("Audit run not found.", 404);

  // Key answers by questionId so the UI can prefill instantly
  const answersByQuestionId: Record<
    string,
    { score: number | null; evidence: string | null }
  > = {};

  for (const a of run.answers) {
    answersByQuestionId[a.questionId] = {
      score: a.score ?? null,
      evidence: a.evidence ?? null,
    };
  }

  return NextResponse.json({
    ok: true,
    audit: {
      id: run.id,
      orgId: run.orgId,
      clientId: run.clientId,
      templateId: run.templateId,
      status: run.status,
      createdAt: run.createdAt,
      updatedAt: run.updatedAt,
      submittedAt: run.submittedAt,
      notes: run.notes ?? null,
      overallScore: run.overallScore ?? 0,
    },
    template: run.template, // includes sections + questions
    answersByQuestionId,
  });
}
