import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { generateRoadmapV2 } from "@/lib/roadmap";
import { redirect } from "next/navigation";

type Horizon = "30" | "90" | "365";

type PlannedItem = {
  code?: string | null;
  title?: string | null;
  description?: string | null;
  horizon?: string | null;
};

function normH(h: any): Horizon {
  const s = String(h ?? "30");
  return s === "90" ? "90" : s === "365" ? "365" : "30";
}

function safeCode(raw: any, fallbackIndex: number): string {
  const c = String(raw?.code ?? "").trim();
  if (c) return c;

  // Deterministic fallback: GEN-<horizon>-<index>
  const h = normH(raw?.horizon);
  return `GEN-${h}-${String(fallbackIndex).padStart(3, "0")}`;
}

function safeTitle(raw: any): string {
  const t = String(raw?.title ?? "").trim();
  return t || "Untitled";
}

function safeDesc(raw: any): string | null {
  const d = String(raw?.description ?? "").trim();
  return d || null;
}

function normalizePlan(plan: any): Record<Horizon, PlannedItem[]> {
  const out: Record<Horizon, PlannedItem[]> = { "30": [], "90": [], "365": [] };
  if (!plan) return out;

  // Case 1: bucketed already: plan["30"], plan["90"], plan["365"]
  if (Array.isArray(plan["30"]) || Array.isArray(plan["90"]) || Array.isArray(plan["365"])) {
    (["30", "90", "365"] as const).forEach((h) => {
      const arr = Array.isArray(plan[h]) ? plan[h] : [];
      out[h] = arr.map((it: any) => ({
        code: it.code ?? it.interventionCode ?? it.key ?? null,
        title: it.title ?? it.name ?? null,
        description: it.description ?? it.details ?? it.why ?? null,
        horizon: h,
      }));
    });
    return out;
  }

  // Case 2: flat array returned
  if (Array.isArray(plan)) {
    for (const it of plan) {
      const h = normH(it?.horizon);
      out[h].push(it);
    }
    return out;
  }

  // Case 3: plan.items flat array
  if (Array.isArray(plan.items)) {
    for (const it of plan.items) {
      const h = normH(it?.horizon);
      out[h].push(it);
    }
    return out;
  }

  return out;
}

export default async function GenerateRoadmapPage({
  searchParams,
}: {
  searchParams: { clientId?: string; auditId?: string };
}) {
  const { orgId } = await requireOrgContext();

  const clientId = String(searchParams.clientId ?? "").trim();
  const auditId = String(searchParams.auditId ?? "").trim();

  if (!clientId || !auditId) {
    return <div className="card">Missing clientId/auditId.</div>;
  }

  // Validate tenant boundaries up front
  const audit = await prisma.auditRun.findFirst({
    where: { id: auditId, orgId, clientId },
    select: { id: true },
  });

  if (!audit) {
    return <div className="card">Audit not found.</div>;
  }

  // Generate plan (generator loads audit + scores + answers)
  const rawPlan = await generateRoadmapV2(auditId, orgId, clientId);
  const plan = normalizePlan(rawPlan);

  // Create roadmap + items atomically
  const roadmap = await prisma.$transaction(async (tx) => {
    const created = await tx.roadmap.create({
      data: {
        orgId,
        clientId,
        auditId,
      },
      select: { id: true },
    });

    let order = 0;
    let fallbackIndex = 0;

    for (const h of ["30", "90", "365"] as const) {
      const bucket = plan[h] ?? [];

      for (const raw of bucket) {
        const code = safeCode({ ...raw, horizon: h }, fallbackIndex++);
        const title = safeTitle(raw);
        const description = safeDesc(raw);

        await tx.roadmapItem.create({
          data: {
            roadmapId: created.id,
            horizon: h, // RoadmapItem.horizon is String in schema
            order: order++,
            code,
            title,
            description,
            status: "todo",
            aiNotes: null,
          },
        });
      }
    }

    return created;
  });

  redirect(`/app/roadmaps/${roadmap.id}`);
}
