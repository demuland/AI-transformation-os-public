"use client";

import Link from "next/link";
import { useMemo, useState, useEffect } from "react";
import AiAssistClient from "./AiAssistClient";
import { getHorizonLabel } from "@/lib/horizons";


type RoadmapDTO = {
  id: string;
  clientId: string;
  orgId: string;
  aiSummary: string;
  aiSuggestionsJson: any;
  aiStatus: string;
  aiError: string;
  aiUpdatedAt: string | null;
  client: { name: string; industry: string };
};

type ItemDTO = {
  id: string;
  roadmapId: string;
  title: string;
  description: string | null;
  horizon: string; // "30" | "90" | "365"
  status: string; // "todo" | "in-progress" | "blocked" | "done"
  order: number;

  owner: string | null;
  steps: string | null;
  implNotes: string | null;
  code: string | null; // used to derive "category"
  aiNotes: string | null;

  // ✅ NEW: human/client notes (do NOT store in code)
  notes?: string | null;
};

type GroupMode = "horizon" | "category";

function safeParseSuggestions(raw: any): any[] {
  if (!raw) return [];
  try {
    const j = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (Array.isArray(j)) return j;
    if (Array.isArray(j?.suggestions)) return j.suggestions;
    if (Array.isArray(j?.data?.suggestions)) return j.data.suggestions;
    if (Array.isArray(j?.output?.suggestions)) return j.output.suggestions;
    return [];
  } catch {
    return [];
  }
}

function horizonLabel(h: string) {
  return getHorizonLabel(String(h ?? ""));
}

function statusLabel(s: string) {
  const v = String(s || "todo");
  if (v === "done") return "Done";
  if (v === "blocked") return "Blocked";
  if (v === "in-progress") return "In progress";
  return "To do";
}

function statusPill(status: string) {
  return <span className="badge">{statusLabel(status)}</span>;
}

/**
 * Derive "category" from item.code (DB-backed).
 * Examples:
 * - workflows_processes_process_inventory_30_... -> workflows_processes
 * Fallback: "general"
 */
function deriveCategory(code: string | null | undefined) {
  const c = String(code ?? "").trim();
  if (!c) return "general";
  const parts = c.split("_").filter(Boolean);
  if (parts.length >= 2) return `${parts[0]}_${parts[1]}`;
  return parts[0] || "general";
}

function prettyCategory(cat: string) {
  return cat
    .split("_")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" / ");
}

type Draft = {
  title: string;
  description: string;
  owner: string;
  status: string;
  horizon: string;
  steps: string;
  implNotes: string;
  code: string;

  // ✅ NEW: human/client notes draft
  notes: string;
};

function safeParseJsonObject(s: unknown): Record<string, any> {
  if (typeof s !== "string" || !s.trim()) return {};
  try {
    const obj = JSON.parse(s);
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
 * Modern setup:
 * - RoadmapItem has ONLY: title/description/status/horizon/order/code/aiNotes
 * - Steps + risks + owner are stored inside aiNotes JSON (ai.enrichment / ai.human)
 * This function reads them so the UI still shows the same fields.
 */
function readModernItemFields(it: ItemDTO): { owner: string; steps: string; implNotes: string } {
  const raw = safeParseJsonObject(it.aiNotes);

  const owner =
    String(it.owner ?? "").trim() ||
    String(raw?.owner ?? raw?.ai?.human?.owner ?? raw?.ai?.owner ?? "").trim();

  const stepsArr = arrToLines(raw?.ai?.enrichment?.steps);
  const checklistArr = arrToLines(raw?.ai?.enrichment?.checklist);
  const risksArr = arrToLines(raw?.ai?.enrichment?.risks);

  const steps =
    stepsArr.length || checklistArr.length
      ? [
          ...(stepsArr.length ? stepsArr : []),
          ...(checklistArr.length ? ["", "CHECKLIST:", ...checklistArr] : []),
        ]
          .join("\n")
          .trim()
      : String(it.steps ?? "").trim();

  const implNotes = risksArr.length ? risksArr.join("\n").trim() : String(it.implNotes ?? "").trim();

  return { owner, steps, implNotes };
}

function hasDepth(it: ItemDTO): boolean {
  const legacy = String(it.steps ?? "").trim().length > 0 || String(it.implNotes ?? "").trim().length > 0;
  if (legacy) return true;

  const raw = safeParseJsonObject(it.aiNotes);
  const steps = arrToLines(raw?.ai?.enrichment?.steps);
  const checklist = arrToLines(raw?.ai?.enrichment?.checklist);
  const risks = arrToLines(raw?.ai?.enrichment?.risks);
  const qa = Array.isArray(raw?.ai?.qaHistory) ? raw.ai.qaHistory.length : 0;

  // ✅ IMPORTANT: do NOT treat "aiNotes exists" as depth; only real enrichment signals count.
  return steps.length > 0 || checklist.length > 0 || risks.length > 0 || qa > 0;
}

function toDraft(it: ItemDTO): Draft {
  const m = readModernItemFields(it);
  return {
    title: it.title ?? "",
    description: it.description ?? "",
    owner: m.owner ?? "",
    status: it.status ?? "todo",
    horizon: String(it.horizon ?? "30"),
    steps: m.steps ?? "",
    implNotes: m.implNotes ?? "",
    code: it.code ?? "",
    notes: String((it as any).notes ?? "").trim(), // ✅ human notes
  };
}

function extractEnrichment(raw: Record<string, any>) {
  const whyArr = Array.isArray(raw?.why) ? raw.why : [];
  const why0 = whyArr[0] ?? null;

  const steps = arrToLines(raw?.ai?.enrichment?.steps);
  const checklist = arrToLines(raw?.ai?.enrichment?.checklist);
  const risks = arrToLines(raw?.ai?.enrichment?.risks);

  const whyText = (() => {
    if (!why0) return "";
    const sub = String(why0?.subKey ?? "").replace(/_/g, " ").trim();
    const cat = String(why0?.category ?? "").replace(/_/g, " ").trim();
    const score = why0?.score != null ? Math.round(Number(why0.score)) : null;
    const max = why0?.maxScore != null ? Math.round(Number(why0.maxScore)) : null;

    const parts: string[] = [];
    if (sub) parts.push(sub);
    if (cat) parts.push(cat);
    if (score != null && max != null) parts.push(`${score}/${max}`);
    return parts.join(" · ");
  })();

  const qaCount = Array.isArray(raw?.ai?.qaHistory) ? raw.ai.qaHistory.length : 0;

  return { whyText, steps, checklist, risks, qaCount };
}

export default function RoadmapWorkspaceClient({
  roadmap,
  items,
}: {
  roadmap: RoadmapDTO;
  items: ItemDTO[];
}) {
  const [groupMode, setGroupMode] = useState<GroupMode>("horizon");
  const [activeH, setActiveH] = useState<"30" | "90" | "365">("30");
  const [activeCat, setActiveCat] = useState<string>("");
  const [q, setQ] = useState("");

  // Export controls
  const [exportHorizon, setExportHorizon] = useState<"30" | "90" | "365">("30");
  const [exportCategoryPretty, setExportCategoryPretty] = useState<string>("General");

  const suggestions = useMemo(
    () => safeParseSuggestions(roadmap.aiSuggestionsJson),
    [roadmap.aiSuggestionsJson]
  );

  const sortedItems = useMemo(() => {
    const ho = (h: string) => (h === "30" ? 0 : h === "90" ? 1 : 2);
    return [...items].sort((a, b) => {
      const ha = String(a.horizon ?? "30");
      const hb = String(b.horizon ?? "30");
      if (ho(ha) !== ho(hb)) return ho(ha) - ho(hb);
      return Number(a.order ?? 0) - Number(b.order ?? 0);
    });
  }, [items]);

  const itemsByH = useMemo(() => {
    const byH: Record<"30" | "90" | "365", ItemDTO[]> = { "30": [], "90": [], "365": [] };
    for (const it of sortedItems) {
      const h = String(it.horizon ?? "30") as "30" | "90" | "365";
      byH[h].push(it);
    }
    return byH;
  }, [sortedItems]);

  const laneCounts = useMemo(
    () => ({
      "30": itemsByH["30"].length,
      "90": itemsByH["90"].length,
      "365": itemsByH["365"].length,
    }),
    [itemsByH]
  );

  const itemsByCategory = useMemo(() => {
    const map = new Map<string, ItemDTO[]>();
    for (const it of sortedItems) {
      const cat = deriveCategory(it.code);
      const list = map.get(cat) ?? [];
      list.push(it);
      map.set(cat, list);
    }
    return map;
  }, [sortedItems]);

  const categoryList = useMemo(() => {
    const cats = Array.from(itemsByCategory.keys());
    cats.sort((a, b) => a.localeCompare(b));
    return cats;
  }, [itemsByCategory]);

  useEffect(() => {
    if (activeCat) return;
    const first = categoryList[0];
    if (first) setActiveCat(first);
  }, [categoryList, activeCat]);

  const categoryCounts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const cat of categoryList) out[cat] = itemsByCategory.get(cat)?.length ?? 0;
    return out;
  }, [categoryList, itemsByCategory]);

  const baseList = useMemo(() => {
    if (groupMode === "horizon") return itemsByH[activeH] ?? [];
    return itemsByCategory.get(activeCat) ?? [];
  }, [groupMode, itemsByH, activeH, itemsByCategory, activeCat]);

  const filteredList = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return baseList;

    return baseList.filter((it) => {
      const m = readModernItemFields(it);
      const hay = [
        it.title,
        it.description ?? "",
        (it as any).notes ?? "", // ✅ include human notes in search
        m.owner ?? "",
        m.steps ?? "",
        m.implNotes ?? "",
        it.code ?? "",
        // ✅ keep aiNotes searchable for dev purposes, but not displayed raw
        it.aiNotes ?? "",
      ]
        .join("\n")
        .toLowerCase();
      return hay.includes(query);
    });
  }, [baseList, q]);

  const [selectedId, setSelectedId] = useState<string>(() => {
    const first = items.find((x) => String(x.horizon) === "30") ?? items[0];
    return first?.id ?? "";
  });

  const selected = useMemo(
    () => sortedItems.find((x) => x.id === selectedId) ?? null,
    [sortedItems, selectedId]
  );

  // Keep selection valid when filters change
  useEffect(() => {
    if (!selectedId) {
      const first = filteredList[0];
      if (first) setSelectedId(first.id);
      return;
    }
    const stillVisible = filteredList.some((x) => x.id === selectedId);
    if (stillVisible) return;

    const first = filteredList[0];
    if (first) setSelectedId(first.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupMode, activeH, activeCat, q, filteredList.length]);

  // Controlled draft for the right-pane form
  const [draft, setDraft] = useState<Draft | null>(() => (selected ? toDraft(selected) : null));

  useEffect(() => {
    if (!selected) {
      setDraft(null);
      return;
    }
    setDraft(toDraft(selected));
  }, [selectedId]); // keyed to selection

  // Export category options (pretty labels)
  const exportCategoryOptions = useMemo(() => {
    const set = new Set<string>();
    set.add("General");
    for (const it of sortedItems) {
      const pretty = prettyCategory(deriveCategory(it.code));
      if (pretty) set.add(pretty);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [sortedItems]);

  // Ensure export category has a valid default
  useEffect(() => {
    if (exportCategoryOptions.length === 0) return;
    if (exportCategoryOptions.includes(exportCategoryPretty)) return;
    setExportCategoryPretty(exportCategoryOptions[0] ?? "General");
  }, [exportCategoryOptions, exportCategoryPretty]);

  // Convenience: compute selected badges once
  const selectedMeta = useMemo(() => {
    if (!selected) return null;
    const m = readModernItemFields(selected);
    const catRaw = deriveCategory(selected.code);
    return { owner: m.owner, catRaw, catPretty: prettyCategory(catRaw) };
  }, [selected]);

  // ✅ Parse enrichment once for selected item (used in UI + depth)
  const selectedEnrichment = useMemo(() => {
    if (!selected) return null;
    const raw = safeParseJsonObject(selected.aiNotes);
    return extractEnrichment(raw);
  }, [selected?.id, selected?.aiNotes]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Sticky header */}
      <div className="card" style={{ position: "sticky", top: 10, zIndex: 5 }}>
        <div
          className="row"
          style={{
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ minWidth: 260 }}>
            <div style={{ fontSize: 20, fontWeight: 900, lineHeight: 1.1 }}>
              Roadmap — {roadmap.client?.name ?? "Client"}
            </div>
            <div className="small">{roadmap.client?.industry ? roadmap.client.industry : ""}</div>
          </div>

          <div className="row" style={{ gap: 10, flexWrap: "wrap", justifyContent: "flex-end" }}>
            <Link className="badge" href={`/app/clients/${roadmap.clientId}`}>
              Back to Client
            </Link>
          </div>
        </div>
      </div>

      {/* Exports bar */}
      <div className="card" style={{ padding: 12 }}>
        <div className="row" style={{ gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ fontWeight: 900, marginRight: 6 }}>Exports</div>

          <a
            className="badge"
            href={`/api/exports/roadmap/executive/pdf?roadmapId=${roadmap.id}`}
            target="_blank"
            rel="noreferrer"
            title="Executive summary PDF"
          >
            Executive PDF
          </a>

          <label className="small" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            Horizon
            <select
              className="input"
              value={exportHorizon}
              onChange={(e) => setExportHorizon(e.target.value as any)}
              style={{ width: 140 }}
            >
              <option value="30">{horizonLabel("30")}</option>
              <option value="90">{horizonLabel("90")}</option>
              <option value="365">{horizonLabel("365")}</option>
            </select>
          </label>

          <a
            className="badge"
            href={`/api/exports/roadmap/horizon/pdf?roadmapId=${roadmap.id}&horizon=${exportHorizon}`}
            target="_blank"
            rel="noreferrer"
            title="Export only the selected horizon lane"
          >
            Horizon PDF
          </a>

          <label className="small" style={{ display: "flex", alignItems: "center", gap: 6 }}>
            Category
            <select
              className="input"
              value={exportCategoryPretty}
              onChange={(e) => setExportCategoryPretty(e.target.value)}
              style={{ minWidth: 240 }}
            >
              {exportCategoryOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>

          <a
            className="badge"
            href={`/api/exports/roadmap/category/pdf?roadmapId=${roadmap.id}&category=${encodeURIComponent(
              exportCategoryPretty
            )}`}
            target="_blank"
            rel="noreferrer"
            title="Export only items matching the selected category"
          >
            Category PDF
          </a>
        </div>

        <div className="small" style={{ marginTop: 8, opacity: 0.9 }}>
          Tip: Horizon/Category exports are designed for client-ready “slices” you can send without editing.
        </div>
      </div>

      {/* AI + Executive Summary */}
      <details className="card" open>
        <summary style={{ cursor: "pointer", fontWeight: 900 }}>
          AI + Executive Summary{" "}
          {roadmap.aiStatus ? <span className="small">· {roadmap.aiStatus}</span> : null}
        </summary>

        <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="card" style={{ padding: 12 }}>
            <div
              className="row"
              style={{
                justifyContent: "space-between",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap",
              }}
            >
              <div>
                <div style={{ fontWeight: 900 }}>AI Assist</div>
                <div className="small">
                  Status: {roadmap.aiStatus || "—"}
                  {roadmap.aiUpdatedAt ? ` · updated ${new Date(roadmap.aiUpdatedAt).toLocaleString()}` : ""}
                  {roadmap.aiError ? ` · error: ${roadmap.aiError}` : ""}
                </div>
              </div>

              <form action="/api/ai/roadmap/run" method="post">
                <input type="hidden" name="roadmapId" value={roadmap.id} />
                <button className="btn" type="submit">
                  AI Assist (customize & deepen)
                </button>
              </form>
            </div>

            <div style={{ marginTop: 10 }}>
              <AiAssistClient
                roadmapId={roadmap.id}
                initialStatus={roadmap.aiStatus}
                initialError={roadmap.aiError}
                initialUpdatedAt={roadmap.aiUpdatedAt}
              />
            </div>
          </div>

          <div className="card" style={{ padding: 12 }}>
            <div style={{ fontWeight: 900, marginBottom: 6 }}>Executive Summary</div>
            {roadmap.aiSummary?.trim() ? (
              <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", wordBreak: "break-word" }}>
                {roadmap.aiSummary}
              </div>
            ) : (
              <div className="small">No executive summary yet. Run AI Assist to generate it.</div>
            )}
          </div>

          <details className="card" style={{ padding: 12 }} open={suggestions.length > 0}>
            <summary style={{ cursor: "pointer", fontWeight: 900 }}>
              AI Suggestions <span className="small">({suggestions.length})</span>
            </summary>

            <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 10 }}>
              {suggestions.length === 0 ? (
                <div className="small">No suggestions yet. Run AI Assist to generate them.</div>
              ) : (
                suggestions.slice(0, 25).map((s: any, idx: number) => (
                  <div key={idx} className="card" style={{ padding: 12 }}>
                    <div style={{ fontWeight: 800 }}>
                      {String(s?.type ?? "suggestion").toUpperCase()}
                      {s?.horizon ? ` · ${horizonLabel(String(s.horizon))}` : ""}
                    </div>
                    <div style={{ marginTop: 6, fontWeight: 800 }}>{String(s?.title ?? "")}</div>

                    {s?.details ? (
                      <div
                        style={{
                          marginTop: 6,
                          whiteSpace: "pre-wrap",
                          overflowWrap: "anywhere",
                          wordBreak: "break-word",
                        }}
                      >
                        {String(s.details)}
                      </div>
                    ) : null}

                    {s?.rationale ? (
                      <div
                        className="small"
                        style={{
                          marginTop: 6,
                          whiteSpace: "pre-wrap",
                          overflowWrap: "anywhere",
                          wordBreak: "break-word",
                        }}
                      >
                        {String(s.rationale)}
                      </div>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </details>
        </div>
      </details>

      {/* Main workspace */}
      <div style={{ display: "grid", gridTemplateColumns: "420px 1fr", gap: 14, alignItems: "start" }}>
        {/* Left: list */}
        <div className="card" style={{ position: "sticky", top: 88, alignSelf: "start" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="badge"
                  onClick={() => setGroupMode("horizon")}
                  style={{ border: groupMode === "horizon" ? "2px solid rgba(255,255,255,0.22)" : undefined }}
                >
                  Group: Horizon
                </button>
                <button
                  type="button"
                  className="badge"
                  onClick={() => setGroupMode("category")}
                  style={{ border: groupMode === "category" ? "2px solid rgba(255,255,255,0.22)" : undefined }}
                >
                  Group: Category
                </button>
              </div>
            </div>

            {groupMode === "horizon" ? (
              <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="badge"
                  onClick={() => setActiveH("30")}
                  style={{ border: activeH === "30" ? "2px solid rgba(255,255,255,0.22)" : undefined }}
                >
                  {horizonLabel("30")} · {laneCounts["30"]}
                </button>
                <button
                  type="button"
                  className="badge"
                  onClick={() => setActiveH("90")}
                  style={{ border: activeH === "90" ? "2px solid rgba(255,255,255,0.22)" : undefined }}
                >
                  {horizonLabel("90")} · {laneCounts["90"]}
                </button>
                <button
                  type="button"
                  className="badge"
                  onClick={() => setActiveH("365")}
                  style={{ border: activeH === "365" ? "2px solid rgba(255,255,255,0.22)" : undefined }}
                >
                  {horizonLabel("365")} · {laneCounts["365"]}
                </button>
              </div>
            ) : (
              <div
                style={{
                  display: "flex",
                  gap: 8,
                  flexWrap: "wrap",
                  maxHeight: 120,
                  overflow: "auto",
                  paddingRight: 4,
                }}
              >
                {categoryList.length === 0 ? (
                  <div className="small">No categories found.</div>
                ) : (
                  categoryList.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className="badge"
                      onClick={() => setActiveCat(cat)}
                      style={{ border: activeCat === cat ? "2px solid rgba(255,255,255,0.22)" : undefined }}
                      title={cat}
                    >
                      {prettyCategory(cat)} · {categoryCounts[cat] ?? 0}
                    </button>
                  ))
                )}
              </div>
            )}

            <input
              className="input"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search title / notes / steps / owner…"
            />

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 8,
                maxHeight: "58vh",
                overflow: "auto",
                paddingRight: 4,
              }}
            >
              {filteredList.length === 0 ? (
                <div className="small">No items match.</div>
              ) : (
                filteredList.map((it) => {
                  const isSel = it.id === selectedId;
                  const cat = deriveCategory(it.code);
                  const m = readModernItemFields(it);

                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => setSelectedId(it.id)}
                      className="card"
                      style={{
                        textAlign: "left",
                        padding: 12,
                        cursor: "pointer",
                        border: isSel ? "2px solid rgba(255,255,255,0.22)" : undefined,
                        boxShadow: isSel ? "0 0 0 4px rgba(255,255,255,0.06)" : undefined,
                      }}
                    >
                      <div style={{ fontWeight: 900, lineHeight: 1.2 }}>{it.title}</div>

                      {it.description ? (
                        <div
                          className="small"
                          style={{
                            marginTop: 6,
                            whiteSpace: "pre-wrap",
                            overflowWrap: "anywhere",
                            wordBreak: "break-word",
                          }}
                        >
                          {it.description}
                        </div>
                      ) : null}

                      <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                        {statusPill(it.status)}
                        <span className="badge">{horizonLabel(String(it.horizon))}</span>
                        <span className="badge">{prettyCategory(cat)}</span>
                        {m.owner ? <span className="badge">Owner: {m.owner}</span> : null}
                        {hasDepth(it) ? <span className="badge">Has depth</span> : null}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <div className="card" style={{ padding: 12 }}>
              <div style={{ fontWeight: 900, marginBottom: 8 }}>Add Item</div>
              <form
                action="/api/roadmaps/item/add"
                method="post"
                style={{ display: "flex", flexDirection: "column", gap: 8 }}
              >
                <input type="hidden" name="roadmapId" value={roadmap.id} />
                <input className="input" name="title" placeholder="Title" required />
                <input className="input" name="description" placeholder="Short description (optional)" />
                <input className="input" name="owner" placeholder="Owner (optional)" />
                <select className="input" name="horizon" defaultValue={activeH}>
                  <option value="30">{horizonLabel("30")}</option>
                  <option value="90">{horizonLabel("90")}</option>
                  <option value="365">{horizonLabel("365")}</option>
                </select>
                <button className="btn" type="submit">
                  Add
                </button>
              </form>
            </div>
          </div>
        </div>

        {/* Right: selected item */}
        <div className="card" style={{ minWidth: 0 }}>
          {!selected || !draft ? (
            <div className="small">Select an item.</div>
          ) : (
            <div key={selected.id} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div
                className="row"
                style={{
                  justifyContent: "space-between",
                  alignItems: "flex-start",
                  gap: 12,
                  flexWrap: "wrap",
                }}
              >
                <div style={{ minWidth: 260 }}>
                  <div style={{ fontSize: 18, fontWeight: 900, lineHeight: 1.2 }}>{selected.title}</div>
                  <div className="row" style={{ gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                    {statusPill(selected.status)}
                    <span className="badge">{horizonLabel(String(selected.horizon))}</span>
                    <span className="badge">{selectedMeta?.catPretty ?? "General"}</span>
                    {selectedMeta?.owner ? <span className="badge">Owner: {selectedMeta.owner}</span> : null}
                  </div>
                </div>

                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  <a
                    className="badge"
                    href={`/api/exports/roadmap-item/pdf?itemId=${selected.id}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Item PDF
                  </a>

                  <a
                    className="badge"
                    href={`/api/exports/roadmap/horizon/pdf?roadmapId=${roadmap.id}&horizon=${encodeURIComponent(
                      String(selected.horizon ?? "30")
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    title="Export this item's horizon lane"
                  >
                    This Horizon PDF
                  </a>

                  <a
                    className="badge"
                    href={`/api/exports/roadmap/category/pdf?roadmapId=${roadmap.id}&category=${encodeURIComponent(
                      selectedMeta?.catPretty ?? "General"
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    title="Export this item's category"
                  >
                    This Category PDF
                  </a>
                </div>
              </div>

              {/* Edit */}
              <div className="card" style={{ padding: 12 }}>
                <div style={{ fontWeight: 900, marginBottom: 10 }}>Edit</div>

                <form
                  action="/api/roadmaps/item/update"
                  method="post"
                  style={{ display: "flex", flexDirection: "column", gap: 10 }}
                >
                  <input type="hidden" name="itemId" value={selected.id} />

                  <div>
                    <div className="small" style={{ fontWeight: 800, marginBottom: 4 }}>
                      Title
                    </div>
                    <input
                      className="input"
                      name="title"
                      value={draft.title}
                      onChange={(e) => setDraft((d) => (d ? { ...d, title: e.target.value } : d))}
                      required
                    />
                  </div>

                  <div>
                    <div className="small" style={{ fontWeight: 800, marginBottom: 4 }}>
                      Description
                    </div>
                    <textarea
                      className="input"
                      name="description"
                      value={draft.description}
                      onChange={(e) => setDraft((d) => (d ? { ...d, description: e.target.value } : d))}
                      style={{ minHeight: 90, width: "100%" }}
                    />
                  </div>

                  <div className="row" style={{ gap: 10, flexWrap: "wrap" }}>
                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div className="small" style={{ fontWeight: 800, marginBottom: 4 }}>
                        Owner
                      </div>
                      <input
                        className="input"
                        name="owner"
                        value={draft.owner}
                        onChange={(e) => setDraft((d) => (d ? { ...d, owner: e.target.value } : d))}
                        placeholder="e.g., Ops Lead"
                      />
                    </div>

                    <div style={{ flex: 1, minWidth: 220 }}>
                      <div className="small" style={{ fontWeight: 800, marginBottom: 4 }}>
                        Status
                      </div>
                      <select
                        className="input"
                        name="status"
                        value={draft.status}
                        onChange={(e) => setDraft((d) => (d ? { ...d, status: e.target.value } : d))}
                      >
                        <option value="todo">todo</option>
                        <option value="in-progress">in-progress</option>
                        <option value="blocked">blocked</option>
                        <option value="done">done</option>
                      </select>
                    </div>

                    <div style={{ flex: 1, minWidth: 180 }}>
                      <div className="small" style={{ fontWeight: 800, marginBottom: 4 }}>
                        Horizon
                      </div>
                      <select
                        className="input"
                        name="horizon"
                        value={draft.horizon}
                        onChange={(e) => setDraft((d) => (d ? { ...d, horizon: e.target.value } : d))}
                      >
                        <option value="30">{horizonLabel("30")}</option>
                        <option value="90">{horizonLabel("90")}</option>
                        <option value="365">{horizonLabel("365")}</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="small" style={{ fontWeight: 800, marginBottom: 4 }}>
                      Steps / checklist
                    </div>
                    <textarea
                      className="input"
                      name="steps"
                      value={draft.steps}
                      onChange={(e) => setDraft((d) => (d ? { ...d, steps: e.target.value } : d))}
                      style={{ minHeight: 120, width: "100%" }}
                    />
                  </div>

                  <div>
                    <div className="small" style={{ fontWeight: 800, marginBottom: 4 }}>
                      Implementation notes
                    </div>
                    <textarea
                      className="input"
                      name="implNotes"
                      value={draft.implNotes}
                      onChange={(e) => setDraft((d) => (d ? { ...d, implNotes: e.target.value } : d))}
                      style={{ minHeight: 150, width: "100%" }}
                    />
                  </div>

                  {/* ✅ FIXED: this is human/client notes, NOT code */}
                  <div>
                    <div className="small" style={{ fontWeight: 800, marginBottom: 4 }}>
                      Client context / notes
                    </div>
                    <textarea
                      className="input"
                      name="notes"
                      value={draft.notes}
                      onChange={(e) => setDraft((d) => (d ? { ...d, notes: e.target.value } : d))}
                      style={{ minHeight: 140, width: "100%" }}
                      placeholder="Client constraints, current tools, politics, deadlines, context, etc."
                    />
                  </div>

                  {/* ✅ Keep code hidden (category key) so it can't be accidentally edited */}
                  <input type="hidden" name="code" value={draft.code} />

                  <div className="row" style={{ justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                    <button className="btn" type="submit">
                      Save
                    </button>
                  </div>
                </form>

                <form action="/api/roadmaps/item/delete" method="post" style={{ marginTop: 10 }}>
                  <input type="hidden" name="itemId" value={selected.id} />
                  <button className="btn" type="submit">
                    Delete
                  </button>
                </form>
              </div>

              {/* ✅ Enrichment: show friendly view, not raw JSON */}
              <div className="card" style={{ padding: 12 }}>
                <div className="row" style={{ justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ fontWeight: 900 }}>Enrichment</div>
                  {selectedEnrichment?.qaCount ? (
                    <span className="badge">Q&amp;A: {selectedEnrichment.qaCount}</span>
                  ) : null}
                </div>

                {selectedEnrichment?.whyText ? (
                  <div className="small" style={{ marginTop: 8, opacity: 0.92 }}>
                    <b>Why this was recommended:</b> {selectedEnrichment.whyText}
                  </div>
                ) : null}

                {selectedEnrichment &&
                (selectedEnrichment.steps.length ||
                  selectedEnrichment.checklist.length ||
                  selectedEnrichment.risks.length) ? (
                  <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 12 }}>
                    {selectedEnrichment.steps.length ? (
                      <div className="card" style={{ padding: 12 }}>
                        <div className="small" style={{ fontWeight: 900, marginBottom: 6 }}>
                          Steps
                        </div>
                        <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                          {selectedEnrichment.steps.map((x) => `• ${x}`).join("\n")}
                        </div>
                      </div>
                    ) : null}

                    {selectedEnrichment.checklist.length ? (
                      <div className="card" style={{ padding: 12 }}>
                        <div className="small" style={{ fontWeight: 900, marginBottom: 6 }}>
                          Checklist
                        </div>
                        <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                          {selectedEnrichment.checklist.map((x) => `□ ${x}`).join("\n")}
                        </div>
                      </div>
                    ) : null}

                    {selectedEnrichment.risks.length ? (
                      <div className="card" style={{ padding: 12 }}>
                        <div className="small" style={{ fontWeight: 900, marginBottom: 6 }}>
                          Risks / dependencies
                        </div>
                        <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
                          {selectedEnrichment.risks.map((x) => `• ${x}`).join("\n")}
                        </div>
                      </div>
                    ) : null}

                    {/* Optional debug disclosure */}
                    <details className="card" style={{ padding: 12 }}>
                      <summary className="small" style={{ cursor: "pointer", fontWeight: 800 }}>
                        Debug (raw AI trace)
                      </summary>
                      <textarea
                        className="input"
                        readOnly
                        value={String(selected.aiNotes ?? "")}
                        style={{
                          width: "100%",
                          minHeight: 180,
                          marginTop: 10,
                          overflow: "auto",
                          whiteSpace: "pre-wrap",
                          overflowWrap: "anywhere",
                          wordBreak: "break-word",
                          resize: "vertical",
                          opacity: 0.92,
                        }}
                      />
                    </details>
                  </div>
                ) : (
                  <div className="small" style={{ marginTop: 10 }}>
                    No enrichment yet for this item. Run AI Assist or ask a question below.
                  </div>
                )}
              </div>

              {/* Ask AI */}
              <div className="card" style={{ padding: 12 }}>
                <div style={{ fontWeight: 900, marginBottom: 8 }}>Ask AI about this item</div>
                <form action="/api/ai/item/ask" method="post" className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  <input type="hidden" name="itemId" value={selected.id} />
                  <input
                    className="input"
                    name="question"
                    placeholder="What do you want help with?"
                    required
                    style={{ flex: 1, minWidth: 260 }}
                  />
                  <button className="btn" type="submit">
                    Ask
                  </button>
                </form>
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="small" style={{ opacity: 0.85 }}>
        Use the list to jump between items quickly, edit details, and export client-ready PDFs without rewriting deliverables manually.
      </div>
    </div>
  );
}
