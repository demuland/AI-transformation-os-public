export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit-log";
import { renderCategoryPdf, helpers } from "@/lib/pdf-phase4";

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

function safeSlug(v: string, maxLen = 50) {
  const out = (v || "general")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLen);
  return out || "general";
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

export async function GET(req: Request) {
  const url = new URL(req.url);

  const roadmapId = s(url.searchParams.get("roadmapId"));
  const categoryRaw = s(url.searchParams.get("category")) || "General";

  if (!roadmapId) return new NextResponse("Missing roadmapId", { status: 400 });

  try {
    const { orgId, user } = await requireOrgContext();

    const roadmap = await prisma.roadmap.findUnique({
      where: { id: roadmapId },
      include: { client: true, items: true },
    });

    if (!roadmap || roadmap.orgId !== orgId) return new NextResponse("Not found", { status: 404 });

    // ✅ Critical fix: normalize incoming category the same way we normalize item codes.
    // "Tooling / Systems" becomes "Tooling" (or whatever your helper returns).
    const categoryNorm = helpers.categoryFromCode(categoryRaw);
    const categoryNormLower = categoryNorm.toLowerCase();

    const items = [...(roadmap.items ?? [])]
      .filter((it: any) => {
        const itemCat = helpers.categoryFromCode(String((it as any).code ?? ""));
        return itemCat.toLowerCase() === categoryNormLower;
      })
      .sort((a: any, b: any) => Number(a.order ?? 0) - Number(b.order ?? 0));

    const mapped = items.map((it: any) => {
      const ai = safeJsonObject((it as any).aiNotes);

      const stepsLegacy = helpers.splitLines((it as any).steps);
      const risksLegacy = helpers.splitLines((it as any).risks);
      const nextLegacy = helpers.splitLines((it as any).nextActions);

      const stepsAi = arrToLines(ai?.ai?.enrichment?.steps);
      const risksAi = arrToLines(ai?.ai?.enrichment?.risks);
      const nextAi = arrToLines(ai?.ai?.enrichment?.nextActions);

      const title = s(it.title) || "Roadmap Item";

      const why =
        s(it.description) ||
        s(ai?.ai?.enrichment?.whyItMatters) ||
        "Improves readiness in this area and reduces delivery risk.";

      const owner =
        s((it as any).owner) ||
        s(ai?.owner) ||
        s(ai?.ai?.human?.owner) ||
        s(ai?.ai?.owner) ||
        "";

      return {
        horizon: horizonCoerce(it.horizon),
        title,
        why,
        steps: coalesceLines(stepsAi, stepsLegacy),
        risks: coalesceLines(risksAi, risksLegacy),
        nextActions: coalesceLines(nextAi, nextLegacy),
        owner: owner ? owner : null,
      };
    });

    // Display the original label on cover (what user clicked),
    // but pass the normalized category into the renderer so it matches item grouping.
    const coverTitle = `Category: ${categoryRaw}`;
    const bytesAny = await renderCategoryPdf({
      cover: {
        clientName: roadmap.client?.name ?? "Client",
        engagementName: coverTitle,
        date: fmtDate(new Date()),
        agencyName: process.env.AGENCY_NAME ?? null,
      },
      category: categoryRaw, // keep UI-facing category label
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
        type: "roadmap_category_pdf",
        category: categoryRaw,
        categoryNorm,
        roadmapId: roadmap.id,
        itemCount: mapped.length,
      },
    });

    const filename = `roadmap-category-${safeSlug(categoryNorm)}-${roadmap.id}.pdf`;

    return new NextResponse(bytes, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${filename}"`,
        "Cache-Control": "no-store, max-age=0",
        Pragma: "no-cache",
      },
    });
  } catch (e: any) {
    console.error("CATEGORY_PDF_EXPORT_ERROR", {
      message: e?.message,
      stack: e?.stack,
      roadmapId,
      categoryRaw,
    });
    return new NextResponse("Failed to generate PDF", { status: 500 });
  }
}
