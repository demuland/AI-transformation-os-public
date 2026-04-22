export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

import Link from "next/link";
import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

function fmtLocal(dt: Date) {
  try {
    return new Date(dt).toLocaleString();
  } catch {
    return "";
  }
}

export default async function AuditResultsPage({
  params,
}: {
  params: { id: string };
}) {
  const { orgId } = await requireOrgContext();

  const audit = await prisma.auditRun.findFirst({
    where: { id: params.id, orgId },
    include: {
      client: true,
      categoryScores: { orderBy: { score0to100: "asc" } },
      roadmaps: {
        orderBy: { createdAt: "desc" },
        include: { items: { orderBy: { order: "asc" } } },
      },
    },
  });

  if (!audit) return <div className="card">Not found.</div>;

  const latestRoadmap = audit.roadmaps[0] ?? null;
  const itemCount = latestRoadmap?.items?.length ?? 0;

  return (
    <div className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Header */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ marginBottom: 6 }}>Audit Results</h2>
          <div className="small">
            Client: <b>{audit.client?.name ?? "Unknown"}</b>
          </div>
        </div>

        <Link className="badge" href={`/app/clients/${audit.clientId}`}>
          Back to Client
        </Link>
      </div>

      {/* HERO CTA: Roadmap */}
      <div
        className="card"
        style={{
          padding: 16,
          borderRadius: 16,
          border: "1px solid rgba(255,255,255,0.14)",
          background:
            "linear-gradient(135deg, rgba(99,102,241,0.18), rgba(16,185,129,0.10))",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div style={{ minWidth: 260 }}>
          <div style={{ fontWeight: 800, fontSize: 16, marginBottom: 6 }}>
            {latestRoadmap ? "Your roadmap is ready" : "Generate your roadmap"}
          </div>
          <div className="small" style={{ opacity: 0.9, maxWidth: 720 }}>
            {latestRoadmap ? (
              <>
                A prioritized 30 / 90 / 365-day plan based on this audit.
                <span style={{ opacity: 0.85 }}>
                  {" "}
                  Created {fmtLocal(latestRoadmap.createdAt)}{itemCount ? ` · ${itemCount} items` : ""}.
                </span>
              </>
            ) : (
              <>Turn your audit into a prioritized 30 / 90 / 365-day plan.</>
            )}
          </div>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {latestRoadmap ? (
            <Link
              href={`/app/roadmaps/${latestRoadmap.id}`}
              style={{
                padding: "12px 16px",
                borderRadius: 12,
                fontWeight: 800,
                background: "rgba(255,255,255,0.92)",
                color: "#0b0b0b",
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              View Roadmap <span aria-hidden>→</span>
            </Link>
          ) : (
            <form action="/api/roadmaps/generate" method="post" style={{ margin: 0 }}>
              <input type="hidden" name="auditId" value={audit.id} />
              <button
                type="submit"
                style={{
                  padding: "12px 16px",
                  borderRadius: 12,
                  fontWeight: 800,
                }}
              >
                Generate Roadmap →
              </button>
            </form>
          )}

          {/* Optional: also keep a smaller link as a secondary affordance */}
          {latestRoadmap ? (
            <Link className="badge" href={`/app/roadmaps/${latestRoadmap.id}`}>
              Open
            </Link>
          ) : null}
        </div>
      </div>

      {/* Overall score */}
      <div className="card">
        <div style={{ fontWeight: 700 }}>Overall Readiness</div>
        <div style={{ fontSize: 34, fontWeight: 800, lineHeight: 1.1 }}>
          {Math.round(audit.overallScore)} / 100
        </div>
        <div className="small" style={{ marginTop: 6 }}>
          Add detailed notes under each question — the roadmap generator uses those notes to personalize the output.
        </div>
      </div>

      {/* Category scores */}
      <div className="card">
        <div style={{ fontWeight: 700 }}>Category Breakdown</div>
        <div className="hr" />

        {audit.categoryScores.length === 0 ? (
          <div className="small">No category scores were saved for this audit yet.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {audit.categoryScores.map((cs) => (
              <div key={cs.id} className="row" style={{ justifyContent: "space-between" }}>
                <div style={{ fontWeight: 600 }}>{cs.sectionKey}</div>
                <div>{Math.round(cs.score0to100)} / 100</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Roadmap preview (keep it, but de-emphasize) */}
      <div className="card">
        <div style={{ fontWeight: 700 }}>Roadmap Preview</div>
        <div className="hr" />

        {!latestRoadmap ? (
          <div className="small">
            No roadmap has been generated yet. Use the button at the top to generate it.
          </div>
        ) : (
          <>
            {(["30", "90", "365"] as const).map((h) => {
              const items = latestRoadmap.items.filter((it) => it.horizon === h);
              if (items.length === 0) return null;

              return (
                <div key={h} style={{ marginTop: 10 }}>
                  <div style={{ fontWeight: 800 }}>{h}-Day</div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
                    {items.slice(0, 5).map((it) => (
                      <div key={it.id} className="card">
                        <div style={{ fontWeight: 700 }}>{it.title}</div>
                        {it.description ? <div className="small">{it.description}</div> : null}
                      </div>
                    ))}
                    {items.length > 5 ? (
                      <div className="small">+ {items.length - 5} more…</div>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </>
        )}
      </div>
    </div>
  );
}
