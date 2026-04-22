"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type RouteMeta = { key: string; options: string[] };

type QuestionMeta = {
  kind: "score" | "route" | "notes";
  subKey: string | null;
  route: RouteMeta | null;
  label: string;
};

type Question = {
  id: string;
  prompt: string;
  meta: QuestionMeta;
};

type Section = {
  id: string;
  name: string;
  questions: Question[];
};

type EngagementContextPrefill = {
  primaryObjective: string;
  secondaryObjectives: string;
  successDefinition: string;

  changeTolerance: string;
  budgetSensitivity: string;
  riskPosture: string;
  exclusions: string;

  currentTools: string;
  toolsToAdopt: string;
  toolsToAvoid: string;
  automationAppetite: string;
  requestedAutomations: string;

  painPoints: string;
  priorAttempts: string;
  landmines: string;
};

type SavedAnswer = { score: number | null; evidence: string | null };

export default function AuditFormClient(props: {
  clientId: string;
  templateId: string;
  sections: Section[];
  engagementContext: EngagementContextPrefill;
}) {
  const { clientId, templateId, sections, engagementContext } = props;

  const [auditId, setAuditId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  // Store current form values for q_ and e_ fields
  const [values, setValues] = useState<Record<string, string>>({});

  const debounceTimer = useRef<number | null>(null);
  const pendingQueue = useRef<Map<string, { questionId: string; score: number | null; evidence: string | null }>>(
    new Map()
  );

  const allQuestionIds = useMemo(() => {
    const ids: string[] = [];
    for (const s of sections) for (const q of s.questions) ids.push(q.id);
    return ids;
  }, [sections]);

  async function startOrResume(forceNew = false) {
    const res = await fetch("/api/audits/start", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clientId, templateId, forceNew }),
    });
    const data = await res.json();
    if (!data?.ok) throw new Error(data?.error || "Failed to start audit.");
    return String(data.auditRunId);
  }

  async function loadPrefill(id: string) {
    const res = await fetch(`/api/audits/${id}`, { method: "GET" });
    const data = await res.json();
    if (!data?.ok) throw new Error(data?.error || "Failed to load audit.");
    const byQ: Record<string, SavedAnswer> = data.answersByQuestionId || {};

    const next: Record<string, string> = {};

    // Fill q_ and e_ fields based on saved answers:
    // - score/route uses q_{id} select
    // - evidence uses e_{id}
    for (const qid of allQuestionIds) {
      const a = byQ[qid];
      if (!a) continue;

      // If a.score is present, that populates q_
      if (a.score !== null && a.score !== undefined) {
        next[`q_${qid}`] = String(a.score);
      }

      // Evidence for any type is stored in evidence
      if (a.evidence) {
        next[`e_${qid}`] = a.evidence;
      }
    }

    setValues((prev) => ({ ...prev, ...next }));
  }

  function queueAutosave(questionId: string, score: number | null, evidence: string | null) {
    if (!auditId) return;

    // De-dupe per question
    pendingQueue.current.set(questionId, { questionId, score, evidence });

    setSaveState("saving");
    if (debounceTimer.current) window.clearTimeout(debounceTimer.current);

    debounceTimer.current = window.setTimeout(async () => {
      const batch = Array.from(pendingQueue.current.values());
      pendingQueue.current.clear();

      try {
        const r = await fetch(`/api/audits/${auditId}/answers`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ answers: batch }),
        });
        const d = await r.json();
        if (!d?.ok) throw new Error(d?.error || "Autosave failed.");
        setSaveState("saved");
        window.setTimeout(() => setSaveState("idle"), 1200);
      } catch {
        setSaveState("error");
      }
    }, 500);
  }

  // Initial start/resume + prefill
  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        setLoading(true);
        const id = await startOrResume(false);
        if (cancelled) return;
        setAuditId(id);
        await loadPrefill(id);
      } catch (e) {
        // If anything fails, keep the form usable but without autosave
        console.error(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      if (debounceTimer.current) window.clearTimeout(debounceTimer.current);
    };
  }, [clientId, templateId]); // restart if switching clients/templates

  // Helpers to wire inputs
  function onChangeField(name: string, value: string) {
    setValues((prev) => ({ ...prev, [name]: value }));

    // Only autosave q_ and e_ fields
    if (!auditId) return;

    if (name.startsWith("q_")) {
      const questionId = name.slice(2);
      const meta = findQuestionMeta(questionId);
      if (!meta) return;

      // For score questions, q_ stores score number
      // For route questions, q_ stores a string option -> we store in evidence only (or keep score null)
      if (meta.kind === "score") {
        const n = value ? Number(value) : null;
        const ev = values[`e_${questionId}`] ?? null;
        queueAutosave(questionId, Number.isFinite(n as any) ? (n as number) : null, ev);
      } else {
        // route / notes: store score null, evidence captures text (and route is handled on submit)
        const ev = meta.kind === "route" ? null : value || null;
        const existingEvidence = values[`e_${questionId}`] ?? null;
        queueAutosave(questionId, null, meta.kind === "notes" ? ev : existingEvidence);
      }
    }

    if (name.startsWith("e_")) {
      const questionId = name.slice(2);
      const meta = findQuestionMeta(questionId);
      if (!meta) return;

      const qVal = values[`q_${questionId}`] ?? "";
      const score = meta.kind === "score" ? (qVal ? Number(qVal) : null) : null;
      queueAutosave(questionId, Number.isFinite(score as any) ? (score as number) : null, value || null);
    }
  }

  function findQuestionMeta(questionId: string): QuestionMeta | null {
    for (const s of sections) {
      for (const q of s.questions) {
        if (q.id === questionId) return q.meta;
      }
    }
    return null;
  }

  async function handleStartNew() {
    try {
      setLoading(true);
      const id = await startOrResume(true);
      setAuditId(id);
      setValues({}); // clear local values
      await loadPrefill(id); // should be empty draft
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "center" }}>
        <div className="small">
          {loading ? "Loading…" : auditId ? `Draft ready.` : "Draft not initialized."}
          {" "}
          {saveState === "saving" && "Saving…"}
          {saveState === "saved" && "Saved"}
          {saveState === "error" && "Save failed (check connection)."}
        </div>

        <button type="button" onClick={handleStartNew}>
          Start New Audit
        </button>
      </div>

      <form
        action="/api/audits/submit"
        method="post"
        className="row"
        style={{ flexDirection: "column" }}
      >
        <input type="hidden" name="clientId" value={clientId} />
        <input type="hidden" name="templateId" value={templateId} />
        {/* ✅ REQUIRED for finalize-draft submit */}
        <input type="hidden" name="auditId" value={auditId ?? ""} />

        {sections.map((section) => (
          <div key={section.id} className="card">
            <div style={{ fontWeight: 700 }}>{section.name}</div>
            <div className="hr" />

            {section.questions.map((q) => {
              const meta = q.meta;

              return (
                <div key={q.id} className="card">
                  <div style={{ fontWeight: 600 }}>{meta.label}</div>

                  {meta.kind === "score" && (
                    <>
                      <div className="row">
                        <select
                          name={`q_${q.id}`}
                          required
                          value={values[`q_${q.id}`] ?? ""}
                          onChange={(e) => onChangeField(`q_${q.id}`, e.target.value)}
                        >
                          <option value="">Select score…</option>
                          <option value="0">0 — Not started</option>
                          <option value="1">1 — Early / ad hoc</option>
                          <option value="2">2 — In progress</option>
                          <option value="3">3 — Strong / institutionalized</option>
                        </select>
                      </div>

                      <label className="small">Evidence / Notes (optional)</label>
                      <textarea
                        name={`e_${q.id}`}
                        rows={2}
                        value={values[`e_${q.id}`] ?? ""}
                        onChange={(e) => onChangeField(`e_${q.id}`, e.target.value)}
                      />
                    </>
                  )}

                  {meta.kind === "route" && meta.route && (
                    <>
                      <div className="row">
                        <select
                          name={`q_${q.id}`}
                          required
                          value={values[`q_${q.id}`] ?? ""}
                          onChange={(e) => onChangeField(`q_${q.id}`, e.target.value)}
                        >
                          <option value="">Select…</option>
                          {meta.route.options.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>

                      <label className="small">Evidence / Notes (optional)</label>
                      <textarea
                        name={`e_${q.id}`}
                        rows={2}
                        value={values[`e_${q.id}`] ?? ""}
                        onChange={(e) => onChangeField(`e_${q.id}`, e.target.value)}
                      />
                    </>
                  )}

                  {meta.kind === "notes" && (
                    <textarea
                      name={`q_${q.id}`}
                      rows={3}
                      placeholder="Notes…"
                      value={values[`q_${q.id}`] ?? ""}
                      onChange={(e) => onChangeField(`q_${q.id}`, e.target.value)}
                    />
                  )}
                </div>
              );
            })}
          </div>
        ))}

        {/* Guided Notes / Context (just keep your same fields; these don’t autosave yet) */}
        <div className="card">
          <div style={{ fontWeight: 700 }}>Audit Context & Constraints</div>
          <div className="small">
            Optional. Helps tailor the roadmap + AI enrichment. Does not affect scores.
          </div>
          <div className="hr" />

          <div className="card">
            <div style={{ fontWeight: 600 }}>A) Objectives</div>

            <label className="small">Primary objective</label>
            <select name="ctx_primaryObjective" defaultValue={engagementContext.primaryObjective}>
              <option value="">—</option>
              <option value="reduce_cycle_time">Reduce cycle time</option>
              <option value="safe_automation">Enable automation safely</option>
              <option value="prep_ai_rollout">Prepare for AI rollout</option>
              <option value="stabilize_ops">Stabilize ops</option>
              <option value="improve_quality">Improve quality / reduce errors</option>
              <option value="increase_throughput">Increase throughput</option>
              <option value="cost_reduction">Cost reduction</option>
            </select>

            <label className="small">Secondary objectives (comma-separated, optional)</label>
            <input
              name="ctx_secondaryObjectives"
              placeholder="e.g., stabilize_ops, improve_quality"
              defaultValue={engagementContext.secondaryObjectives}
            />

            <label className="small">Success definition (optional)</label>
            <textarea
              name="ctx_successDefinition"
              rows={2}
              placeholder="What does success look like in 30–90 days?"
              defaultValue={engagementContext.successDefinition}
            />
          </div>

          {/* B) Constraints & Guardrails */}
          <div className="card">
            <div style={{ fontWeight: 600 }}>B) Constraints & Guardrails</div>

            <label className="small">Change tolerance</label>
            <select name="ctx_changeTolerance" defaultValue={engagementContext.changeTolerance}>
              <option value="">—</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>

            <label className="small">Budget sensitivity</label>
            <select name="ctx_budgetSensitivity" defaultValue={engagementContext.budgetSensitivity}>
              <option value="">—</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>

            <label className="small">Risk posture</label>
            <select name="ctx_riskPosture" defaultValue={engagementContext.riskPosture}>
              <option value="">—</option>
              <option value="conservative">Conservative</option>
              <option value="balanced">Balanced</option>
              <option value="aggressive">Aggressive</option>
            </select>

            <label className="small">Explicit exclusions / not in scope (optional)</label>
            <textarea
              name="ctx_exclusions"
              rows={2}
              placeholder="What should we NOT recommend?"
              defaultValue={engagementContext.exclusions}
            />
          </div>

          {/* C) Tools & Automation Preferences */}
          <div className="card">
            <div style={{ fontWeight: 600 }}>C) Tools & Automation Preferences</div>

            <label className="small">Current tools (comma-separated, optional)</label>
            <input
              name="ctx_currentTools"
              placeholder="e.g., Notion, Slack, Google Workspace"
              defaultValue={engagementContext.currentTools}
            />

            <label className="small">Tools to adopt (comma-separated, optional)</label>
            <input
              name="ctx_toolsToAdopt"
              placeholder="e.g., HubSpot, Zapier, Make"
              defaultValue={engagementContext.toolsToAdopt}
            />

            <label className="small">Tools to avoid (comma-separated, optional)</label>
            <input
              name="ctx_toolsToAvoid"
              placeholder="e.g., Jira"
              defaultValue={engagementContext.toolsToAvoid}
            />

            <label className="small">Automation appetite</label>
            <select name="ctx_automationAppetite" defaultValue={engagementContext.automationAppetite}>
              <option value="">—</option>
              <option value="none">None</option>
              <option value="selective">Selective</option>
              <option value="aggressive">Aggressive</option>
            </select>

            <label className="small">Specific automations or fixes they want (optional)</label>
            <textarea
              name="ctx_requestedAutomations"
              rows={2}
              defaultValue={engagementContext.requestedAutomations}
            />
          </div>

          {/* D) Pain Points & Realities */}
          <div className="card">
            <div style={{ fontWeight: 600 }}>D) Pain Points & Realities</div>

            <label className="small">Top pain points (optional)</label>
            <textarea
              name="ctx_painPoints"
              rows={2}
              defaultValue={engagementContext.painPoints}
            />

            <label className="small">We tried this before (optional)</label>
            <textarea
              name="ctx_priorAttempts"
              rows={2}
              defaultValue={engagementContext.priorAttempts}
            />

            <label className="small">Political / org landmines (optional)</label>
            <textarea
              name="ctx_landmines"
              rows={2}
              defaultValue={engagementContext.landmines}
            />
          </div>
        </div>

        <label className="small">Engagement notes (optional)</label>
        <textarea name="notes" rows={4} />

        <button type="submit" disabled={!auditId}>
          Compute Scores & Generate Roadmap
        </button>
      </form>
    </>
  );
}
