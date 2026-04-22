// src/app/app/clients/[id]/audit/page.tsx
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import AuditFormClient from "./AuditFormClient";

type RouteMeta = { key: string; options: string[] };

function parsePrompt(prompt: string): {
  kind: "score" | "route" | "notes";
  subKey: string | null;
  route: RouteMeta | null;
  label: string;
} {
  const isScore = prompt.startsWith("[SCORE]");
  const isNotes = prompt.startsWith("[NOTES]");

  const subMatch = prompt.match(/\[SUB:([a-zA-Z0-9_]+)\]/);
  const subKey = subMatch ? subMatch[1] : null;

  const routeMatch = prompt.match(
    /^\[ROUTE\s+key=([a-zA-Z0-9_]+)\s+opts=([a-zA-Z0-9_|-]+)\]/
  );
  const route = routeMatch
    ? { key: routeMatch[1], options: routeMatch[2].split("|") }
    : null;

  const kind: "score" | "route" | "notes" =
    isScore ? "score" : route ? "route" : "notes";

  const label = prompt
    .replace(/^\[SCORE\]\s*/, "")
    .replace(/^\[NOTES\]\s*/, "")
    .replace(/^\[ROUTE\s+key=[a-zA-Z0-9_]+\s+opts=[a-zA-Z0-9_|-]+\]\s*/, "")
    .replace(/\[SUB:[a-zA-Z0-9_]+\]\s*/, "")
    .trim();

  return { kind, subKey, route, label };
}

function jsonArrToCsv(json: string | null | undefined): string {
  if (!json) return "";
  try {
    const arr = JSON.parse(json);
    return Array.isArray(arr) ? arr.join(", ") : "";
  } catch {
    return "";
  }
}

export default async function RunAudit({ params }: { params: { id: string } }) {
  const { orgId } = await requireOrgContext();

  const client = await prisma.client.findFirst({
    where: { id: params.id, orgId },
  });

  if (!client) return <div className="card">Not found.</div>;

  const engagementContext = await prisma.engagementContext.findUnique({
    where: { clientId: client.id },
  });

  const template = await prisma.auditTemplate.findUnique({
    where: { id: "audit_template_v1" },
    include: { sections: { include: { questions: true } } },
  });

  if (!template) {
    return (
      <div className="card">
        Audit template not found. Run <code>npm run db:seed</code>.
      </div>
    );
  }

  const sections = [...template.sections].sort((a, b) =>
    a.id.localeCompare(b.id)
  );

  // Precompute clean meta/label server-side so the client component stays simple
  const sectionsView = sections.map((section) => {
    const questions = [...section.questions]
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((q) => ({ ...q, meta: parsePrompt(q.prompt) }));

    return { ...section, questions };
  });

  return (
    <div className="card">
      <h2>Audit: {client.name}</h2>

      <p className="small">
        Answer honestly and add detail where helpful.
        <br />
        The audit feeds deterministic scoring + rule selection — clarity improves outcomes.
      </p>

      <AuditFormClient
        clientId={client.id}
        templateId={template.id}
        sections={sectionsView}
        engagementContext={{
          primaryObjective: engagementContext?.primaryObjective ?? "",
          secondaryObjectives: jsonArrToCsv(engagementContext?.secondaryObjectivesJson),
          successDefinition: engagementContext?.successDefinition ?? "",

          changeTolerance: engagementContext?.changeTolerance ?? "",
          budgetSensitivity: engagementContext?.budgetSensitivity ?? "",
          riskPosture: engagementContext?.riskPosture ?? "",
          exclusions: engagementContext?.exclusions ?? "",

          currentTools: jsonArrToCsv(engagementContext?.currentToolsJson),
          toolsToAdopt: jsonArrToCsv(engagementContext?.toolsToAdoptJson),
          toolsToAvoid: jsonArrToCsv(engagementContext?.toolsToAvoidJson),
          automationAppetite: engagementContext?.automationAppetite ?? "",
          requestedAutomations: engagementContext?.requestedAutomations ?? "",

          painPoints: engagementContext?.painPoints ?? "",
          priorAttempts: engagementContext?.priorAttempts ?? "",
          landmines: engagementContext?.landmines ?? "",
        }}
      />
    </div>
  );
}
