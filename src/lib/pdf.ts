import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const PAGE: [number, number] = [612, 792]; // Letter
const M = 54;

const COLORS = {
  text: rgb(0.10, 0.10, 0.10),
  muted: rgb(0.35, 0.35, 0.35),
  line: rgb(0.86, 0.86, 0.86),
  title: rgb(0.05, 0.05, 0.05),
};

type TextStyle = { size: number; lh: number; color: any; bold: boolean };

const STYLES: Record<string, TextStyle> = {
  h1: { size: 20, lh: 28, color: COLORS.title, bold: true },
  h2: { size: 14, lh: 20, color: COLORS.title, bold: true },
  h3: { size: 12, lh: 18, color: COLORS.title, bold: true },
  body: { size: 11, lh: 16, color: COLORS.text, bold: false },
  small: { size: 9, lh: 13, color: COLORS.muted, bold: false },
};

export type RoadmapPdfDoc = {
  cover: {
    clientName: string;
    engagementName: string;
    date: string;
    agencyName?: string | null;
    agencyLogoUrl?: string | null;
  };
  executiveSummary: string | null;
  sections: Array<{
    horizon: "30" | "90" | "365";
    label: string;
    items: Array<{
      title: string;
      why: string;
      what: string[];
      risks: string[];
    }>;
  }>;
};

export type ItemPdfDoc = {
  header: { clientName: string; horizon: "30" | "90" | "365" };
  title: string;
  owner?: string | null;
  expandedSteps: string[];
  aiNotes?: string | null;
  nextActions: string[];
};

function wrapLines(font: any, text: string, maxW: number, size: number) {
  const words = String(text ?? "").replace(/\r/g, "").split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";

  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (font.widthOfTextAtSize(test, size) <= maxW) line = test;
    else {
      if (line) lines.push(line);
      line = w;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : ["—"];
}

export async function renderRoadmapPdf(doc: RoadmapPdfDoc): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let page = pdf.addPage(PAGE);
  let y = PAGE[1] - M;
  const maxW = PAGE[0] - M * 2;

  const newPage = () => {
    page = pdf.addPage(PAGE);
    y = PAGE[1] - M;
  };

  const ensure = (need: number) => {
    if (y - need < M) newPage();
  };

  const drawText = (text: string, style: TextStyle) => {
    const f = style.bold ? fontBold : font;
    const lines = wrapLines(f, text, maxW, style.size);
    ensure(lines.length * style.lh + 6);

    for (const ln of lines) {
      page.drawText(ln, {
        x: M,
        y: y - style.size,
        size: style.size,
        font: f,
        color: style.color,
      });
      y -= style.lh;
    }
    y -= 6;
  };

  const hr = () => {
    ensure(18);
    page.drawLine({
      start: { x: M, y: y - 6 },
      end: { x: M + maxW, y: y - 6 },
      thickness: 1,
      color: COLORS.line,
    });
    y -= 18;
  };

  const bullets = (items: string[]) => {
    for (const it of items) drawText(`• ${String(it ?? "").trim() || "—"}`, STYLES.body);
  };

  // COVER
  drawText("AI Transformation Roadmap", STYLES.h1);
  drawText(doc.cover.clientName, STYLES.h2);
  if (doc.cover.engagementName) drawText(doc.cover.engagementName, STYLES.body);
  drawText(doc.cover.date, STYLES.small);
  if (doc.cover.agencyName) drawText(doc.cover.agencyName, STYLES.small);
  hr();

  // Executive summary
  drawText("Executive summary", STYLES.h2);
  drawText((doc.executiveSummary ?? "").trim() || "No executive summary yet.", STYLES.body);
  hr();

  // Sections
  for (const sec of doc.sections) {
    drawText(sec.label, STYLES.h2);

    if (!sec.items.length) {
      drawText("No items in this horizon.", STYLES.body);
      hr();
      continue;
    }

    for (const it of sec.items) {
      drawText(it.title, STYLES.h3);

      drawText("Why it matters", STYLES.small);
      drawText(it.why, STYLES.body);

      drawText("What to do", STYLES.small);
      bullets(it.what.length ? it.what : ["—"]);

      if (it.risks.length) {
        drawText("Dependencies / risks", STYLES.small);
        bullets(it.risks);
      }

      hr();
    }
  }

  return await pdf.save();
}

export async function renderItemPdf(doc: ItemPdfDoc): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let page = pdf.addPage(PAGE);
  let y = PAGE[1] - M;
  const maxW = PAGE[0] - M * 2;

  const newPage = () => {
    page = pdf.addPage(PAGE);
    y = PAGE[1] - M;
  };

  const ensure = (need: number) => {
    if (y - need < M) newPage();
  };

  const drawText = (text: string, style: TextStyle) => {
    const f = style.bold ? fontBold : font;
    const lines = wrapLines(f, text, maxW, style.size);
    ensure(lines.length * style.lh + 6);

    for (const ln of lines) {
      page.drawText(ln, {
        x: M,
        y: y - style.size,
        size: style.size,
        font: f,
        color: style.color,
      });
      y -= style.lh;
    }
    y -= 6;
  };

  const hr = () => {
    ensure(18);
    page.drawLine({
      start: { x: M, y: y - 6 },
      end: { x: M + maxW, y: y - 6 },
      thickness: 1,
      color: COLORS.line,
    });
    y -= 18;
  };

  const bullets = (items: string[]) => {
    for (const it of items) drawText(`• ${String(it ?? "").trim() || "—"}`, STYLES.body);
  };

  drawText("Roadmap Item", STYLES.h1);
  drawText(`${doc.header.clientName} · ${doc.header.horizon}-day horizon`, STYLES.small);
  hr();

  drawText(doc.title, STYLES.h2);
  if (doc.owner) drawText(`Owner: ${doc.owner}`, STYLES.small);
  hr();

  drawText("Expanded steps", STYLES.h2);
  bullets(doc.expandedSteps.length ? doc.expandedSteps : ["—"]);
  hr();

  if ((doc.aiNotes ?? "").trim()) {
    drawText("AI notes / Q&A", STYLES.h2);
    drawText(String(doc.aiNotes ?? ""), STYLES.body);
    hr();
  }

  drawText("Next actions", STYLES.h2);
  bullets(doc.nextActions.length ? doc.nextActions : ["—"]);
  hr();

  return await pdf.save();
}
