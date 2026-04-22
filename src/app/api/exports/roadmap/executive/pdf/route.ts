// src/app/api/exports/roadmap/executive/pdf/route.ts
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit-log";
import { renderExecutiveRoadmapPdf, helpers } from "@/lib/pdf-phase4";
import { parseExecSummary } from "@/lib/ai/parseExecSummary";

function s(v: unknown) {
  return String(v ?? "").trim();
}

function horizonCoerce(v: unknown): "30" | "90" | "365" {
  const x = s(v) || "30";
  if (x === "90") return "90";
  if (x === "365") return "365";
  return "30";
}

function fmtDate(d = new Date()) {
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "2-digit" });
}

function shortWhy(v: unknown, maxLen = 220) {
  const t = s(v).replace(/\s+/g, " ");
  if (!t) return "";
  const firstSentence = (t.split(/(?<=[.!?])\s+/)[0] ?? t).trim();
  const out = firstSentence.length > maxLen ? firstSentence.slice(0, maxLen - 1) + "..." : firstSentence;
  return out;
}

export async function GET(req: Request) {
  const { orgId, user } = await requireOrgContext();
  const url = new URL(req.url);

  const roadmapId = s(url.searchParams.get("roadmapId"));
  if (!roadmapId) return new NextResponse("Missing roadmapId", { status: 400 });

  const roadmap = await prisma.roadmap.findUnique({
    where: { id: roadmapId },
    include: { client: true, items: true },
  });

  if (!roadmap || roadmap.orgId !== orgId) return new NextResponse("Not found", { status: 404 });

  const orderH = (h: "30" | "90" | "365") => (h === "30" ? 0 : h === "90" ? 1 : 2);

  const items = [...(roadmap.items ?? [])].sort((a: any, b: any) => {
    const ha = horizonCoerce(a.horizon);
    const hb = horizonCoerce(b.horizon);
    if (orderH(ha) !== orderH(hb)) return orderH(ha) - orderH(hb);
    return Number(a.order ?? 0) - Number(b.order ?? 0);
  });

  const outcomes = (["30", "90", "365"] as const).map((h) => ({
    horizon: h,
    label: helpers.horizonLabel(h),
    titles: items
      .filter((it: any) => horizonCoerce(it.horizon) === h)
      .map((it: any) => {
        const title = s(it.title) || "Roadmap Item";
        const why = shortWhy((it as any).description);
        return why ? `${title} - ${why}` : title;
      }),
  }));

  const bytesAny = await renderExecutiveRoadmapPdf({
    cover: {
      clientName: roadmap.client?.name ?? "Client",
      engagementName: "Executive Roadmap Summary",
      date: fmtDate(new Date()),
      agencyName: process.env.AGENCY_NAME ?? null,
    },
    executiveSummary: parseExecSummary((roadmap as any).aiSummary),
    outcomes,
  });

  const bytes = Uint8Array.from(bytesAny as unknown as Uint8Array);

  await logAudit({
    orgId,
    userId: user.id,
    entityType: "roadmap",
    entityId: roadmap.id,
    action: "export",
    metadata: {
      type: "roadmap_executive_pdf",
      roadmapId: roadmap.id,
      itemCount: items.length,
    },
  });

  return new NextResponse(bytes, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="roadmap-executive-${roadmap.id}.pdf"`,
      "Cache-Control": "no-store, max-age=0",
      Pragma: "no-cache",
    },
  });
}
