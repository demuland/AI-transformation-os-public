// src/lib/pdf-phase4.ts
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getHorizonDisplay, getHorizonLabel } from "@/lib/horizons";
import { type ExecSummaryParsed } from "@/lib/ai/parseExecSummary";

const PAGE: [number, number] = [612, 792];
const M = 54;
const CONTENT_W = PAGE[0] - M * 2;

const C = {
  navy:     rgb(0.059, 0.122, 0.239),
  navyMid:  rgb(0.102, 0.196, 0.376),
  gold:     rgb(0.722, 0.576, 0.227),
  white:    rgb(1, 1, 1),
  text:     rgb(0.102, 0.102, 0.122),
  muted:    rgb(0.29, 0.333, 0.408),
  faint:    rgb(0.533, 0.573, 0.627),
  border:   rgb(0.867, 0.886, 0.918),
  offWhite: rgb(0.969, 0.965, 0.949),
  itemBg:   rgb(0.973, 0.973, 0.973),
};

type TextStyle = {
  size: number;
  lh: number;
  color: any;
  bold: boolean;
  gapAfter?: number;
};

const ST: Record<string, TextStyle> = {
  coverBrand:  { size: 10,   lh: 14, color: C.gold,               bold: true,  gapAfter: 0 },
  coverClient: { size: 26,   lh: 34, color: C.white,              bold: true,  gapAfter: 8 },
  coverSub:    { size: 14,   lh: 20, color: rgb(0.8, 0.85, 0.93), bold: false, gapAfter: 6 },
  coverDate:   { size: 10,   lh: 14, color: rgb(0.65, 0.70, 0.78), bold: false, gapAfter: 0 },
  h1:          { size: 20,   lh: 28, color: C.navy,               bold: true,  gapAfter: 10 },
  h2:          { size: 15,   lh: 22, color: C.navy,               bold: true,  gapAfter: 8 },
  h3:          { size: 12,   lh: 18, color: C.navy,               bold: true,  gapAfter: 6 },
  label:       { size: 8,    lh: 12, color: C.gold,               bold: true,  gapAfter: 3 },
  meta:        { size: 9,    lh: 13, color: C.muted,              bold: false, gapAfter: 4 },
  body:        { size: 10.5, lh: 15, color: C.text,               bold: false, gapAfter: 6 },
  small:       { size: 9,    lh: 13, color: C.muted,              bold: false, gapAfter: 4 },
};

function winAnsiSafe(text: string): string {
  return String(text ?? "")
    .replace(/\r/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2014\u2013]/g, "-")
    .replace(/[\u2022\u00B7]/g, "-")
    .replace(/\u2192/g, "->")
    .replace(/\u2190/g, "<-")
    .replace(/[\u2713\u2714]/g, "OK")
    .replace(/\u00A0/g, " ")
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, "")
    .trim();
}

function norm(v: unknown): string {
  return winAnsiSafe(String(v ?? ""));
}

function safeOrDash(v: unknown): string {
  const t = norm(v);
  return t || "-";
}

function splitLines(text: string | null | undefined): string[] {
  return String(text ?? "")
    .split(/\r?\n/)
    .map((s) => norm(s))
    .filter(Boolean);
}

function horizonLabel(h: "30" | "90" | "365") {
  return getHorizonLabel(h);
}

function horizonDisplay(h: "30" | "90" | "365") {
  return getHorizonDisplay(h);
}

function categoryFromCode(code: string | null | undefined) {
  const c = norm(code);
  if (!c) return "General";
  const seg = c.split(/[.:\ /_-]+/)[0]?.trim();
  return seg ? seg.replace(/^\w/, (m: string) => m.toUpperCase()) : "General";
}

function breakLongWord(font: any, word: string, maxW: number, size: number): string[] {
  const parts: string[] = [];
  let cur = "";
  for (const ch of word) {
    const test = cur + ch;
    if (font.widthOfTextAtSize(test, size) <= maxW) {
      cur = test;
    } else {
      if (cur) parts.push(cur);
      cur = ch;
    }
  }
  if (cur) parts.push(cur);
  return parts.length ? parts : ["-"];
}

function wrapLines(font: any, text: string, maxW: number, size: number): string[] {
  const words = norm(text).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const wRaw of words) {
    const wParts =
      font.widthOfTextAtSize(wRaw, size) <= maxW
        ? [wRaw]
        : breakLongWord(font, wRaw, maxW, size);
    for (const w of wParts) {
      const test = line ? line + " " + w : w;
      if (font.widthOfTextAtSize(test, size) <= maxW) {
        line = test;
      } else {
        if (line) lines.push(line);
        line = w;
      }
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : ["-"];
}

export type ExecRoadmapDoc = {
  cover: { clientName: string; engagementName: string; date: string; agencyName?: string | null };
  executiveSummary: ExecSummaryParsed | null;
  outcomes: Array<{ horizon: "30" | "90" | "365"; label: string; titles: string[] }>;
};

export type HorizonDoc = {
  cover: { clientName: string; engagementName: string; date: string; agencyName?: string | null };
  horizon: "30" | "90" | "365";
  label: string;
  items: Array<{
    title: string;
    why: string;
    steps: string[];
    risks: string[];
    nextActions: string[];
    owner?: string | null;
  }>;
};

export type CategoryDoc = {
  cover: { clientName: string; engagementName: string; date: string; agencyName?: string | null };
  category: string;
  items: Array<{
    horizon: "30" | "90" | "365";
    title: string;
    why: string;
    steps: string[];
    risks: string[];
    nextActions: string[];
    owner?: string | null;
  }>;
};

export type ItemDeepDiveDoc = {
  cover: { clientName: string; engagementName: string; date: string; agencyName?: string | null };
  title: string;
  horizon: "30" | "90" | "365";
  category?: string | null;
  owner?: string | null;
  whyItMatters?: string | null;
  steps: string[];
  notes?: string | null;
  aiQna?: Array<{ q: string; a: string }>;
  risks?: string[];
  nextActions?: string[];
};

async function buildDrawer(pdf: PDFDocument) {
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  const pages: any[] = [];
  let page = pdf.addPage(PAGE);
  pages.push(page);
  let y = PAGE[1] - M;

  const newPage = () => {
    page = pdf.addPage(PAGE);
    pages.push(page);
    y = PAGE[1] - M;
  };

  const ensure = (need: number) => {
    if (y - need < M + 24) newPage();
  };

  const spacer = (h: number) => {
    ensure(h);
    y -= h;
  };

  const drawRect = (x: number, yy: number, w: number, h: number, color: any) => {
    page.drawRectangle({ x, y: yy, width: w, height: h, color });
  };

  const drawLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: any,
    thickness = 0.5
  ) => {
    page.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness, color });
  };

  const drawText = (
    text: string,
    style: TextStyle,
    opts?: { indent?: number; maxWidth?: number }
  ) => {
    const f = style.bold ? fontBold : font;
    const indent = opts?.indent ?? 0;
    const width = (opts?.maxWidth ?? CONTENT_W) - indent;
    const safe = safeOrDash(text);
    const lines = wrapLines(f, safe, width, style.size);

    for (const ln of lines) {
      ensure(style.lh);
      page.drawText(ln, {
        x: M + indent,
        y: y - style.size,
        size: style.size,
        font: f,
        color: style.color,
      });
      y -= style.lh;
    }
    y -= style.gapAfter ?? 6;
  };

  const hr = (tight = false) => {
    const gap = tight ? 10 : 16;
    ensure(gap + 4);
    drawLine(M, y - 6, M + CONTENT_W, y - 6, C.border, 0.75);
    y -= gap;
  };

  const sectionLabel = (text: string) => {
    ensure(18);
    drawText(text.toUpperCase(), ST.label);
  };

  const bullets = (items: string[], style: TextStyle = ST.body, bulletIndent = 16) => {
    const clean = (items ?? []).map((x) => norm(x)).filter(Boolean);
    if (!clean.length) {
      drawText("-", style);
      return;
    }
    for (const it of clean) {
      ensure(style.lh);
      page.drawText("-", {
        x: M,
        y: y - style.size,
        size: style.size,
        font,
        color: C.gold,
      });
      drawText(it, style, { indent: bulletIndent, maxWidth: CONTENT_W });
    }
  };

  const metaRow = (pairs: Array<{ k: string; v: string }>) => {
    const items = (pairs ?? []).filter((p) => norm(p?.v));
    if (!items.length) return;
    ensure(28);

    let x = M;
    const pillH = 18;
    const pad = 8;
    const gap = 8;

    for (const p of items) {
      const label = norm(p.k).toUpperCase();
      const val = norm(p.v);
      const lw = fontBold.widthOfTextAtSize(label, 7);
      const vw = font.widthOfTextAtSize(val, 8.5);
      const w = lw + vw + pad * 3 + 4;

      if (x + w > M + CONTENT_W) {
        x = M;
        y -= pillH + 4;
        ensure(pillH);
      }

      drawRect(x, y - pillH, w, pillH, C.offWhite);
      drawRect(x, y - pillH, 3, pillH, C.navy);

      page.drawText(label, {
        x: x + pad,
        y: y - pillH + (pillH - 7) / 2 + 1,
        size: 7,
        font: fontBold,
        color: C.gold,
      });
      page.drawText(val, {
        x: x + pad + lw + 4,
        y: y - pillH + (pillH - 8.5) / 2 + 1,
        size: 8.5,
        font,
        color: C.text,
      });

      x += w + gap;
    }
    y -= pillH + 10;
  };

  const cover = (cv: {
    clientName: string;
    engagementName: string;
    date: string;
    agencyName?: string | null;
  }) => {
    const brand = norm(cv.agencyName) || "Predictive Axis Labs";
    const client = norm(cv.clientName) || "Client";
    const subtitle = norm(cv.engagementName) || "Deliverable";
    const date = norm(cv.date);

    const headerH = 220;
    drawRect(0, PAGE[1] - headerH, PAGE[0], headerH, C.navy);
    drawRect(0, PAGE[1] - 4, PAGE[0], 4, C.gold);

    page.drawText(brand.toUpperCase(), {
      x: M,
      y: PAGE[1] - M - 2,
      size: ST.coverBrand.size,
      font: fontBold,
      color: C.gold,
    });

    const clientLines = wrapLines(fontBold, client, CONTENT_W, ST.coverClient.size);
    let cy = PAGE[1] - M - 30;
    for (const ln of clientLines) {
      page.drawText(ln, {
        x: M,
        y: cy,
        size: ST.coverClient.size,
        font: fontBold,
        color: C.white,
      });
      cy -= ST.coverClient.lh;
    }

    const subLines = wrapLines(font, subtitle, CONTENT_W, ST.coverSub.size);
    cy -= 4;
    for (const ln of subLines) {
      page.drawText(ln, {
        x: M,
        y: cy,
        size: ST.coverSub.size,
        font,
        color: ST.coverSub.color,
      });
      cy -= ST.coverSub.lh;
    }

    if (date) {
      page.drawText(date, {
        x: M,
        y: PAGE[1] - headerH + 14,
        size: ST.coverDate.size,
        font,
        color: ST.coverDate.color,
      });
    }

    y = PAGE[1] - headerH - 32;
  };

  const itemAccent = () => {
    ensure(6);
    drawLine(M - 10, y, M - 10, y - 2, C.gold, 2);
  };

  const finalize = () => {
    const total = pages.length;
    for (let i = 0; i < total; i++) {
      const txt = (i + 1) + " / " + total;
      const sz = 8;
      const w = font.widthOfTextAtSize(txt, sz);
      pages[i].drawText(txt, {
        x: PAGE[0] - M - w,
        y: M - 16,
        size: sz,
        font,
        color: C.faint,
      });
      pages[i].drawLine({
        start: { x: M, y: M - 6 },
        end: { x: PAGE[0] - M, y: M - 6 },
        thickness: 0.5,
        color: C.border,
      });
    }
  };

  return {
    drawText,
    bullets,
    hr,
    spacer,
    cover,
    metaRow,
    sectionLabel,
    itemAccent,
    finalize,
    drawRect,
    drawLine,
    font,
    fontBold,
  };
}

export async function renderExecutiveRoadmapPdf(doc: ExecRoadmapDoc): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const d = await buildDrawer(pdf);

  d.cover(doc.cover);

  d.sectionLabel("Executive Summary");

  if (!doc.executiveSummary) {
    d.drawText("No executive summary generated yet.", ST.body);
  } else if (!doc.executiveSummary.isStructured) {
    // Legacy flat string — render as-is
    d.drawText(norm(doc.executiveSummary.opening) || "-", ST.body);
  } else {
    // Structured format: opening paragraph + 3 themed sections
    if (doc.executiveSummary.opening) {
      d.drawText(norm(doc.executiveSummary.opening), ST.body);
    }
    for (const theme of doc.executiveSummary.themes) {
      d.spacer(10);
      d.itemAccent();
      d.drawText(norm(theme.headline), ST.h3);
      if (theme.body) {
        d.drawText(norm(theme.body), ST.body);
      }
    }
  }

  d.hr();

  d.sectionLabel("Outcomes by Horizon");
  d.spacer(6);

  for (const o of doc.outcomes) {
    d.drawText(norm(o.label) || "Outcome", ST.h3);
    d.bullets((o.titles ?? []).length ? o.titles : ["-"]);
    d.hr();
  }

  d.finalize();
  return pdf.save();
}

export async function renderHorizonPdf(doc: HorizonDoc): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const d = await buildDrawer(pdf);

  d.cover(doc.cover);

  const label = norm(doc.label) || horizonDisplay(doc.horizon);
  d.drawText(label, ST.h2);
  d.spacer(4);

  for (const it of doc.items) {
    d.hr();
    d.drawText(norm(it.title) || "Roadmap Item", ST.h3);

    const meta: Array<{ k: string; v: string }> = [];
    if (norm(it.owner)) meta.push({ k: "Owner", v: it.owner ?? "" });
    if (meta.length) d.metaRow(meta);

    d.sectionLabel("Description");
    d.drawText(norm(it.why) || "-", ST.body);

    d.sectionLabel("What to do");
    d.bullets(it.steps != null && it.steps.length ? it.steps : ["-"]);

    if (it.risks != null && it.risks.length) {
      d.sectionLabel("Dependencies & Risks");
      d.bullets(it.risks);
    }

    if (it.nextActions != null && it.nextActions.length) {
      d.sectionLabel("Next Actions");
      d.bullets(it.nextActions);
    }

    d.spacer(4);
  }

  d.finalize();
  return pdf.save();
}

export async function renderCategoryPdf(doc: CategoryDoc): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const d = await buildDrawer(pdf);

  d.cover(doc.cover);

  d.drawText("Category: " + (norm(doc.category) || "General"), ST.h2);
  d.spacer(4);

  const orderH = (h: string) => (h === "30" ? 0 : h === "90" ? 1 : 2);
  const items = [...doc.items].sort((a, b) => orderH(a.horizon) - orderH(b.horizon));

  for (const it of items) {
    d.hr();

    const headline = horizonLabel(it.horizon) + " - " + (norm(it.title) || "Roadmap Item");
    d.drawText(headline, ST.h3);

    const meta: Array<{ k: string; v: string }> = [];
    if (norm(it.owner)) meta.push({ k: "Owner", v: it.owner ?? "" });
    if (meta.length) d.metaRow(meta);

    d.sectionLabel("Description");
    d.drawText(norm(it.why) || "-", ST.body);

    d.sectionLabel("What to do");
    d.bullets(it.steps != null && it.steps.length ? it.steps : ["-"]);

    if (it.risks != null && it.risks.length) {
      d.sectionLabel("Dependencies & Risks");
      d.bullets(it.risks);
    }

    if (it.nextActions != null && it.nextActions.length) {
      d.sectionLabel("Next Actions");
      d.bullets(it.nextActions);
    }

    d.spacer(4);
  }

  d.finalize();
  return pdf.save();
}

export async function renderItemDeepDivePdf(doc: ItemDeepDiveDoc): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const d = await buildDrawer(pdf);

  d.cover(doc.cover);

  d.drawText(norm(doc.title) || "Roadmap Item", ST.h2);

  const meta: Array<{ k: string; v: string }> = [
    { k: "Phase", v: horizonLabel(doc.horizon) },
  ];
  if (norm(doc.category)) meta.push({ k: "Category", v: doc.category ?? "" });
  if (norm(doc.owner)) meta.push({ k: "Owner", v: doc.owner ?? "" });
  d.metaRow(meta);

  d.spacer(6);

  if (norm(doc.whyItMatters)) {
    d.sectionLabel("Description");
    d.drawText(norm(doc.whyItMatters) || "-", ST.body);
    d.hr();
  }

  d.sectionLabel("What to do");
  d.bullets(doc.steps != null && doc.steps.length ? doc.steps : ["-"]);
  d.hr();

  if (doc.risks != null && doc.risks.length) {
    d.sectionLabel("Dependencies & Risks");
    d.bullets(doc.risks);
    d.hr();
  }

  if (doc.nextActions != null && doc.nextActions.length) {
    d.sectionLabel("Next Actions");
    d.bullets(doc.nextActions);
    d.hr();
  }

  if (norm(doc.notes)) {
    d.sectionLabel("Notes");
    d.drawText(norm(doc.notes) || "-", ST.body);
    d.hr();
  }

  if (doc.aiQna != null && doc.aiQna.length) {
    d.sectionLabel("Q & A");
    for (const qa of doc.aiQna) {
      d.drawText("Q: " + safeOrDash(qa.q), { ...ST.small, bold: true });
      d.drawText(safeOrDash(qa.a), ST.body);
      d.spacer(2);
    }
    d.hr();
  }

  d.finalize();
  return pdf.save();
}

export const helpers = { splitLines, horizonLabel, categoryFromCode };
