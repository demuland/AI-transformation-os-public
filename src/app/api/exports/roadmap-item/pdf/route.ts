export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit-log";
import { renderItemDeepDivePdf, helpers } from "@/lib/pdf-phase4";

/**
 * Safer string helpers
 */
function s(v: unknown): string {
  return String(v ?? "").trim();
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

/**
 * "Modern" item fields sometimes live inside item.aiNotes JSON:
 * - owner can be item.owner or aiNotes.owner / ai.human.owner / ai.owner
 * - steps/risk/nextActions can be ai.enrichment.* arrays, or legacy fields
 */
function readItemFields(item: any) {
  const raw = safeJsonObject(item?.aiNotes);

  const owner =
    s(item?.owner) ||
    s(raw?.owner) ||
    s(raw?.ai?.human?.owner) ||
    s(raw?.ai?.owner) ||
    "";

  const steps =
    arrToLines(raw?.ai?.enrichment?.steps).length
      ? arrToLines(raw?.ai?.enrichment?.steps)
      : helpers.splitLines(item?.steps);

  const risks =
    arrToLines(raw?.ai?.enrichment?.risks).length
      ? arrToLines(raw?.ai?.enrichment?.risks)
      : helpers.splitLines(item?.risks ?? item?.implNotes);

  const nextActions =
    arrToLines(raw?.ai?.enrichment?.nextActions).length
      ? arrToLines(raw?.ai?.enrichment?.nextActions)
      : helpers.splitLines(item?.nextActions);

  const notes =
    s(item?.notes) ||
    s(raw?.ai?.human?.notes) ||
    s(raw?.notes) ||
    s(item?.aiNotes) || // as a fallback, but trimmed
    "";

  // Optional: if you later want to include AI Q&A history in the export
  // const qaHistory = Array.isArray(raw?.ai?.qaHistory) ? raw.ai.qaHistory : [];

  return {
    owner: owner || null,
    steps,
    risks,
    nextActions,
    notes: notes || null,
  };
}

function horizonCoerce(v: unknown): "30" | "90" | "365" {
  const x = s(v) || "30";
  if (x === "90") return "90";
  if (x === "365") return "365";
  return "30";
}

function safeFileSlug(v: string, maxLen = 60) {
  const base = (v || "roadmap-item")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maxLen);
  return base || "roadmap-item";
}

function fmtDate(d = new Date()) {
  // clean, locale-safe format
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "2-digit" });
}

export async function GET(req: Request) {
  const { orgId, user } = await requireOrgContext();

  const url = new URL(req.url);
  const itemId = s(url.searchParams.get("itemId"));
  if (!itemId) return new NextResponse("Missing itemId", { status: 400 });

  const item = await prisma.roadmapItem.findUnique({
    where: { id: itemId },
    include: { roadmap: { include: { client: true } } },
  });

  if (!item || !item.roadmap || item.roadmap.orgId !== orgId) {
    return new NextResponse("Not found", { status: 404 });
  }

  const title = s(item.title) || "Roadmap Item";
  const horizon = horizonCoerce(item.horizon);
  const category = s((item as any).category) || null; // keep if present
  const clientName = s(item.roadmap.client?.name) || "Client";

  // Pull fields from either legacy columns or modern aiNotes JSON
  const fields = readItemFields(item);

  // Strong defaults (so the export never looks empty)
  const steps =
    fields.steps.length > 0
      ? fields.steps
      : [
          "Define scope, success criteria, and baseline.",
          "Assign owner and timeline; align stakeholders.",
          "Implement and validate against success criteria.",
          "Document the change and set a review cadence.",
        ];

  const risks = fields.risks; // can be empty
  const nextActions = fields.nextActions; // can be empty

  const bytesAny = await renderItemDeepDivePdf({
    cover: {
      clientName,
      // FIX: use the *item title* (not a hardcoded engagement name)
      engagementName: title,
      date: fmtDate(new Date()),
      // optional brand (nice “product feel”)
      agencyName: process.env.AGENCY_NAME ?? "AI Transformation OS",
    },

    // Body fields
    title,
    horizon,
    category,
    owner: fields.owner,
    whyItMatters: s(item.description) || null,

    steps,
    risks,
    nextActions,

    notes: fields.notes,

    // Pre-enrichment: leave empty; later you can wire qaHistory here
    aiQna: [],
  });

  const bytes = Uint8Array.from(bytesAny as unknown as Uint8Array);

  // Better audit metadata for reporting later
  await logAudit({
    orgId,
    userId: user.id,
    entityType: "item",
    entityId: item.id,
    action: "export",
    metadata: {
      type: "roadmap_item_deep_dive_pdf",
      clientName,
      roadmapId: item.roadmapId,
      horizon,
    },
  });

  const filename = `${safeFileSlug(title)}-${item.id}.pdf`;

  return new NextResponse(bytes, {
    headers: {
      "Content-Type": "application/pdf",
      // attachment forces download; inline opens in browser. inline is fine for “preview + share”.
      "Content-Disposition": `inline; filename="${filename}"`,
      "Cache-Control": "no-store, max-age=0",
      "Pragma": "no-cache",
    },
  });
}
