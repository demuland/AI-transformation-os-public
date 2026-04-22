export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit-log";
import { renderHorizonPdf, helpers } from "@/lib/pdf-phase4";

function s(v: unknown) {
  return String(v ?? "").trim();
}

/**
 * Accept the exact UI strings you’re using (ex: "30-day", "12-month"),
 * plus bare numeric values.
 * This is the root fix for 30/365 failing when the UI sends labels.
 */
function normH(raw: unknown): "30" | "90" | "365" {
  const v = s(raw).toLowerCase();

  // common UI forms
  if (v === "30" || v === "30-day" || v === "30 day" || v === "30-day plan" || v === "30 day plan") return "30";
  if (v === "90" || v === "90-day" || v === "90 day" || v === "90-day plan" || v === "90 day plan") return "90";
  if (v === "365" || v === "12-month" || v === "12 month" || v === "12-month plan" || v === "12 month plan") return "365";

  // fallback: pull numeric token if present
  const m = v.match(/(30|90|365)/);
  if (m?.[1] === "90") return "90";
  if (m?.[1] === "365") return "365";
  return "30";
}

function fmtDate(d = new Date()) {
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "2-digit" });
}

function safeJsonObject(raw: unknown): Record<string, any> {
  if (typeof raw !== "string" || !raw.trim()) return {};
  try {
    const obj = JSON.parse(raw);
    return obj && typeof obj === "object" && !Array.isArray(obj) ? obj : {};
  } catch {
    return {};
  }
}

function arrToLines(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.map(String).map((x) => x.trim()).filter(Boolean);
}

function coalesceLines(primary: string[], fallback: string[]) {
  return primary.length ? primary : fallback;
}

const DEFAULT_STEPS = [
  "Confirm scope, owner, and success criteria.",
  "Implement in a small, testable slice first.",
  "Validate impact and document the workflow.",
];

export async function GET(req: Request) {
  const url = new URL(req.url);
  const roadmapId = s(url.searchParams.get("roadmapId"));
  const horizonRaw = url.searchParams.get("horizon");
  const horizon = normH(horizonRaw);

  if (!roadmapId) return new NextResponse("Missing roadmapId", { status: 400 });

  try {
    const { orgId, user } = await requireOrgContext();

    const roadmap = await prisma.roadmap.findUnique({
      where: { id: roadmapId },
      include: { client: true, items: true },
    });

    if (!roadmap || roadmap.orgId !== orgId) return new NextResponse("Not found", { status: 404 });

    const items = [...(roadmap.items ?? [])]
      .filter((it: any) => normH(it.horizon) === horizon)
      .sort((a: any, b: any) => Number(a.order ?? 0) - Number(b.order ?? 0));

    const mapped = items.map((it: any) => {
      const ai = safeJsonObject((it as any).aiNotes);

      const title = s(it.title) || "Roadmap Item";

      // ✅ You asked: “just have description instead of why this matters”
      // We still must pass `why` to the PDF renderer, but it’s literally just description.
      const descriptionOnly = s(it.description);

      const stepsLegacy = helpers.splitLines((it as any).steps);
      const risksLegacy = helpers.splitLines((it as any).risks);
      const nextLegacy = helpers.splitLines((it as any).nextActions);

      // keep AI arrays as optional (won’t be used pre-enrichment unless present)
      const stepsAi = arrToLines(ai?.ai?.enrichment?.steps);
      const risksAi = arrToLines(ai?.ai?.enrichment?.risks);
      const nextAi = arrToLines(ai?.ai?.enrichment?.nextActions);

      const owner =
        s((it as any).owner) ||
        s(ai?.owner) ||
        s(ai?.ai?.human?.owner) ||
        s(ai?.ai?.owner) ||
        "";

      const stepsOut = coalesceLines(stepsAi, stepsLegacy);

      return {
        title,
        why: descriptionOnly || "", // no label; renderer may still label it, but content is clean
        // ✅ Fix “What to do • —” pre-enrichment
        steps: stepsOut.length ? stepsOut : DEFAULT_STEPS,
        risks: coalesceLines(risksAi, risksLegacy),
        nextActions: coalesceLines(nextAi, nextLegacy),
        owner: owner ? owner : null,
      };
    });

    const label = helpers.horizonLabel(horizon);

    const bytesAny = await renderHorizonPdf({
      cover: {
        clientName: roadmap.client?.name ?? "Client",
        engagementName: label,
        date: fmtDate(new Date()),
        agencyName: process.env.AGENCY_NAME ?? null,
      },
      horizon,
      label,
      items: mapped,
    });

    const bytes = Uint8Array.from(bytesAny as unknown as Uint8Array);

    await logAudit({
      orgId,
      userId: user.id,
      entityType: "roadmap",
      entityId: roadmap.id,
      action: "export",
      metadata: {
        type: "roadmap_horizon_pdf",
        horizon,
        horizonParamRaw: String(horizonRaw ?? ""),
        roadmapId: roadmap.id,
        itemCount: mapped.length,
      },
    });

    return new NextResponse(bytes, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="roadmap-${horizon}-${roadmap.id}.pdf"`,
        "Cache-Control": "no-store, max-age=0",
        Pragma: "no-cache",
      },
    });
  } catch (e: any) {
    console.error("HORIZON_PDF_EXPORT_ERROR", {
      message: e?.message,
      stack: e?.stack,
      roadmapId,
      horizon,
      horizonRaw: String(horizonRaw ?? ""),
    });
    return new NextResponse("Failed to generate PDF", { status: 500 });
  }
}
