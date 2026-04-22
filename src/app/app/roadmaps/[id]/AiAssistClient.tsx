"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type StatusResp = {
  ok: boolean;
  aiStatus: string;
  aiError: string;
  aiUpdatedAt: string | null;
  deepenedCount: number;
  totalItems: number;
};

function stageFromStatus(aiStatus: string): { label: string; pct: number } {
  const s = (aiStatus || "").toLowerCase();

  if (s === "ready") return { label: "Done", pct: 100 };
  if (s === "error" || s === "failed") return { label: "Error", pct: 100 };

  // New pipeline (runRoadmapAI)
  if (s.startsWith("running:context")) return { label: "Preparing context…", pct: 10 };
  if (s.startsWith("running:enrich")) return { label: "Enriching roadmap items…", pct: 70 };
  if (s.startsWith("running:exec_summary")) return { label: "Writing executive summary…", pct: 90 };

  // Legacy statuses (keep for backward compatibility)
  if (s.startsWith("running:deepen:365")) return { label: "Deepening 12-month plan…", pct: 90 };
  if (s.startsWith("running:deepen:90")) return { label: "Deepening 90-day plan…", pct: 70 };
  if (s.startsWith("running:deepen:30")) return { label: "Deepening 30-day plan…", pct: 45 };
  if (s.startsWith("running:improve")) return { label: "Generating executive summary & suggestions…", pct: 20 };
  if (s.startsWith("running:start") || s.startsWith("running:deepen:prep")) return { label: "Starting…", pct: 5 };

  if (s === "pending" || s === "queued") return { label: "Starting…", pct: 5 };
  if (s.startsWith("running:")) return { label: "Working…", pct: 15 };

  return { label: "—", pct: 0 };
}

function isRunningStatus(aiStatus: string): boolean {
  const s = (aiStatus || "").toLowerCase();
  return s.startsWith("running:") || s === "pending" || s === "queued";
}

export default function AiAssistClient(props: {
  roadmapId: string;
  initialStatus?: string;
  initialError?: string;
  initialUpdatedAt?: string | null;
}) {
  const [status, setStatus] = useState<string>(props.initialStatus ?? "");
  const [err, setErr] = useState<string>(props.initialError ?? "");
  const [updatedAt, setUpdatedAt] = useState<string | null>(props.initialUpdatedAt ?? null);
  const [deepenedCount, setDeepenedCount] = useState<number>(0);
  const [totalItems, setTotalItems] = useState<number>(0);

  // Avoid multiple reloads if status flaps or multiple ticks land after ready
  const didReloadRef = useRef(false);

  const stage = useMemo(() => stageFromStatus(status), [status]);
  const isRunning = useMemo(() => isRunningStatus(status), [status]);

  useEffect(() => {
    if (!isRunning) return;

    const controller = new AbortController();
    let alive = true;

    const tick = async () => {
      try {
        const fd = new FormData();
        fd.append("roadmapId", props.roadmapId);

        const r = await fetch("/api/ai/roadmap/status", {
          method: "POST",
          body: fd,
          signal: controller.signal,
          cache: "no-store",
        });

        const j = (await r.json()) as StatusResp;

        if (!alive) return;

        if (j?.ok) {
          const nextStatus = j.aiStatus ?? "";
          setStatus(nextStatus);
          setErr(j.aiError ?? "");
          setUpdatedAt(j.aiUpdatedAt ?? null);
          setDeepenedCount(Number(j.deepenedCount ?? 0));
          setTotalItems(Number(j.totalItems ?? 0));

          if (!didReloadRef.current && nextStatus.toLowerCase() === "ready") {
            didReloadRef.current = true;
            window.location.reload();
          }
        }
      } catch {
        // swallow polling errors; UI will try again next tick
      }
    };

    tick();

    // 900ms was pretty aggressive; 1500ms is much easier on DB + server while still feeling realtime
    const id = window.setInterval(tick, 1500);

    return () => {
      alive = false;
      controller.abort();
      window.clearInterval(id);
    };
  }, [isRunning, props.roadmapId]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div className="small">
        Status: {status || "—"}
        {updatedAt ? ` · updated ${new Date(updatedAt).toLocaleString()}` : ""}
        {err ? ` · error: ${err}` : ""}
      </div>

      {isRunning && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <div className="small" style={{ fontWeight: 700 }}>
            {stage.label}
          </div>

          <div
            style={{
              height: 10,
              borderRadius: 999,
              background: "rgba(255,255,255,0.08)",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                height: "100%",
                width: `${stage.pct}%`,
                borderRadius: 999,
                background: "rgba(255,255,255,0.45)",
              }}
            />
          </div>

          <div className="small">
            {totalItems > 0 ? `${deepenedCount}/${totalItems} items deepened` : ""}
          </div>
        </div>
      )}
    </div>
  );
}
