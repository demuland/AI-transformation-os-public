import { prisma } from "@/lib/prisma";

export async function logAudit(args: {
  orgId: string;
  userId?: string | null;
  entityType: "audit" | "roadmap" | "item";
  entityId: string;
  action: "create" | "edit" | "AI_run" | "export";
  metadata?: any;
}) {
  const meta = args.metadata === undefined ? null : safeJson(args.metadata);

  await prisma.auditLog.create({
    data: {
      orgId: args.orgId,
      userId: args.userId ?? null,
      entityType: args.entityType,
      entityId: args.entityId,
      action: args.action,
      metadata: meta,
    },
  });
}

function safeJson(v: any) {
  try {
    return JSON.stringify(v);
  } catch {
    return String(v ?? "");
  }
}
