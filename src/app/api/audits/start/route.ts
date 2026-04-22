// src/app/api/audits/start/route.ts
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function jsonError(message: string, status = 400) {
  return NextResponse.json({ ok: false, error: message }, { status });
}

export async function POST(req: Request) {
  const { orgId } = await requireOrgContext();

  let body: any;
  try {
    body = await req.json();
  } catch {
    return jsonError("Invalid JSON body.");
  }

  const clientId = String(body?.clientId ?? "").trim();
  const templateId = String(body?.templateId ?? "").trim();
  const forceNew = Boolean(body?.forceNew);

  if (!clientId) return jsonError("Missing clientId.");
  if (!templateId) return jsonError("Missing templateId.");

  // Ensure client belongs to org
  const client = await prisma.client.findFirst({
    where: { id: clientId, orgId },
    select: { id: true },
  });
  if (!client) return jsonError("Client not found.", 404);

  // Ensure template exists
  const template = await prisma.auditTemplate.findUnique({
    where: { id: templateId },
    select: { id: true },
  });
  if (!template) return jsonError("Template not found.", 404);

  if (!forceNew) {
    const existingDraft = await prisma.auditRun.findFirst({
      where: { orgId, clientId, templateId, status: "draft" },
      orderBy: { updatedAt: "desc" },
      select: { id: true, createdAt: true, updatedAt: true },
    });

    if (existingDraft) {
      return NextResponse.json({
        ok: true,
        mode: "resume",
        auditRunId: existingDraft.id,
        createdAt: existingDraft.createdAt,
        updatedAt: existingDraft.updatedAt,
      });
    }
  }

  const created = await prisma.auditRun.create({
    data: {
      orgId,
      clientId,
      templateId,
      status: "draft",
      overallScore: 0,
      notes: null,
      submittedAt: null,
    },
    select: { id: true, createdAt: true, updatedAt: true },
  });

  return NextResponse.json({
    ok: true,
    mode: "new",
    auditRunId: created.id,
    createdAt: created.createdAt,
    updatedAt: created.updatedAt,
  });
}
