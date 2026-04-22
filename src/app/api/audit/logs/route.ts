export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireOrgContext } from "@/lib/auth";

export async function GET(req: Request) {
  const { orgId, user } = await requireOrgContext();
  const requesterId = user.id;

  const url = new URL(req.url);
  const roadmapId = url.searchParams.get("roadmapId");
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") ?? 30)));

  // IMPORTANT: This route assumes AuditLog has fields:
  // orgId, userId, entityType, entityId, action, metadata, createdAt
  const logs = await prisma.auditLog.findMany({
    where: roadmapId
      ? {
          orgId,
          OR: [
            // roadmap-level logs
            { entityType: "roadmap", entityId: roadmapId },

            // best-effort: metadata JSON string contains roadmapId
            { metadata: { contains: `"roadmapId":"${roadmapId}"` } },
            { metadata: { contains: `"roadmapId": "${roadmapId}"` } },
          ],
        }
      : { orgId },
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  return NextResponse.json({
    ok: true,
    orgId,
    requesterId,
    logs: logs.map((l) => ({
      id: l.id,
      createdAt: l.createdAt,
      orgId: l.orgId,
      userId: l.userId,
      entityType: l.entityType,
      entityId: l.entityId,
      action: l.action,
      metadata: l.metadata,
    })),
  });
}
