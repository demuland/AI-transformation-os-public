// src/content/auditTemplateBlueprint.ts
//
// Seed blueprint for audit questions.
// Structure: sectionKey -> subKey -> (scoreQuestions, routeQuestions, notePrompts)
//
// Goals:
// - Deterministic scoring (0..100) per subKey
// - Deterministic route enums per subKey (feeds routeConditionsJson)
// - Guided notes (structured selects + optional freeform) for enrichment
//
// IMPORTANT:
// - This file is generic and aligned to taxonomyRegistry.ts.
// - You can expand questions later without changing the engine.

import { TAXONOMY } from "@/content/taxonomyRegistry";

export type AnswerOption = {
  value: string;
  label: string;
  points?: number; // only used for score questions
};

export type ScoreQuestion = {
  id: string; // stable
  prompt: string;
  help?: string;
  options: AnswerOption[]; // points required
  weight?: number; // default 1
};

export type RouteQuestion = {
  id: string; // stable
  routeKey: string; // local routeKey name (ex: "ownership_model")
  prompt: string;
  help?: string;
  options: AnswerOption[]; // value required
};

export type NoteQuestion = {
  id: string; // stable
  noteKey: string; // local note key (ex: "constraint")
  prompt: string;
  type: "select" | "short_text";
  options?: { value: string; label: string }[];
  placeholder?: string;
  deterministic?: boolean;
};

export type SubKeyAuditBlock = {
  sectionKey: string;
  subKey: string;

  title: string;
  description?: string;

  // Scoring: the seeder can normalize the total to 100.
  scoreQuestions: ScoreQuestion[];

  // Routing: writes route answers as { [routeKey]: value } under that subKey.
  routeQuestions: RouteQuestion[];

  // Notes: structured selects can become deterministic context signals.
  noteQuestions: NoteQuestion[];
};

export type AuditTemplateBlueprint = {
  version: string;
  name: string;
  description: string;
  blocks: SubKeyAuditBlock[];
};

/**
 * Helper: pull note prompts + route keys from taxonomy (single source of truth),
 * then we define score questions here (the main work).
 */
function buildNoteQuestions(sectionKey: string, subKey: string): NoteQuestion[] {
  const sec = TAXONOMY.sections.find((s) => s.sectionKey === sectionKey);
  const sk = sec?.subKeys.find((x) => x.subKey === subKey);
  if (!sk) return [];

  return sk.notePrompts.map((n) => ({
    id: `note_${sectionKey}_${subKey}_${n.key}`,
    noteKey: n.key,
    prompt: n.prompt,
    type: n.type === "short_text" ? "short_text" : "select",
    options: (n.options ?? []).map((o) => ({ value: o.value, label: o.label })),
    placeholder: n.placeholder,
    deterministic: n.deterministic ?? false,
  }));
}

function buildRouteQuestions(sectionKey: string, subKey: string): RouteQuestion[] {
  const sec = TAXONOMY.sections.find((s) => s.sectionKey === sectionKey);
  const sk = sec?.subKeys.find((x) => x.subKey === subKey);
  if (!sk) return [];

  return sk.routeKeys.map((rk) => ({
    id: `route_${sectionKey}_${subKey}_${rk.key}`,
    routeKey: rk.key,
    prompt: rk.label,
    help: rk.description,
    options: rk.values.map((v) => ({ value: v.value, label: v.label })),
  }));
}

/**
 * Scoring guidance:
 * - Each subKey has ~8 questions
 * - Each question has 4 answer levels mapping to points: 0/2/4/6 (weightable)
 * - Seeder computes (sum(points*weight) / maxPossible) * 100
 */

export const AUDIT_TEMPLATE_BLUEPRINT: AuditTemplateBlueprint = {
  version: "v1",
  name: "AI Transformation Readiness Audit (Generic)",
  description:
    "Deterministic audit that produces subKey scores, route signals, and guided notes for roadmap generation.",
  blocks: [
    // ---------------------------------------------------------------------
    // workflows_processes / process_inventory
    // ---------------------------------------------------------------------
    {
      sectionKey: "workflows_processes",
      subKey: "process_inventory",
      title: "Process Inventory",
      description:
        "Identify top workflows, owners, and metrics so improvement work becomes concrete and prioritized.",
      scoreQuestions: [
        {
          id: "score_workflows_processes_process_inventory_q1",
          prompt: "Do you have a defined list of your top workflows (10–20) that drive outcomes?",
          options: [
            { value: "none", label: "No list exists", points: 0 },
            { value: "partial", label: "Partial / informal list", points: 2 },
            { value: "mostly", label: "Mostly defined list", points: 4 },
            { value: "complete", label: "Complete list with owners", points: 6 },
          ],
        },
        {
          id: "score_workflows_processes_process_inventory_q2",
          prompt: "Are workflow owners explicitly assigned and accountable?",
          options: [
            { value: "none", label: "No ownership", points: 0 },
            { value: "some", label: "Some ownership", points: 2 },
            { value: "most", label: "Most workflows have owners", points: 4 },
            { value: "all", label: "All workflows have owners + cadence", points: 6 },
          ],
        },
        {
          id: "score_workflows_processes_process_inventory_q3",
          prompt: "Are workflow inputs/outputs defined (what triggers it, what “done” means)?",
          options: [
            { value: "none", label: "Not defined", points: 0 },
            { value: "ad_hoc", label: "Ad-hoc / inconsistent", points: 2 },
            { value: "defined", label: "Defined for most workflows", points: 4 },
            { value: "standard", label: "Standardized definitions", points: 6 },
          ],
        },
        {
          id: "score_workflows_processes_process_inventory_q4",
          prompt: "Do workflows have measurable success metrics (time/quality/throughput/cost)?",
          options: [
            { value: "none", label: "No metrics", points: 0 },
            { value: "some", label: "Some metrics", points: 2 },
            { value: "most", label: "Most workflows have metrics", points: 4 },
            { value: "all", label: "All have metrics + review cadence", points: 6 },
          ],
        },
        {
          id: "score_workflows_processes_process_inventory_q5",
          prompt: "Is work intake standardized (requests don’t arrive via random channels)?",
          options: [
            { value: "chaotic", label: "Chaotic", points: 0 },
            { value: "mixed", label: "Mixed", points: 2 },
            { value: "mostly", label: "Mostly standardized", points: 4 },
            { value: "fully", label: "Fully standardized intake", points: 6 },
          ],
        },
        {
          id: "score_workflows_processes_process_inventory_q6",
          prompt: "Is there a consistent prioritization process for workflow improvements?",
          options: [
            { value: "none", label: "No", points: 0 },
            { value: "informal", label: "Informal", points: 2 },
            { value: "defined", label: "Defined", points: 4 },
            { value: "disciplined", label: "Disciplined + visible", points: 6 },
          ],
        },
        {
          id: "score_workflows_processes_process_inventory_q7",
          prompt: "Do you have documented SOP/checklists for repeatable workflow steps?",
          options: [
            { value: "none", label: "None", points: 0 },
            { value: "few", label: "A few", points: 2 },
            { value: "most", label: "Most key workflows", points: 4 },
            { value: "all", label: "All key workflows + maintained", points: 6 },
          ],
        },
        {
          id: "score_workflows_processes_process_inventory_q8",
          prompt: "Do people follow the process (low “hero mode” / workaround dependence)?",
          options: [
            { value: "no", label: "Mostly workarounds", points: 0 },
            { value: "sometimes", label: "Sometimes", points: 2 },
            { value: "usually", label: "Usually", points: 4 },
            { value: "yes", label: "Yes, consistently", points: 6 },
          ],
        },
      ],
      routeQuestions: buildRouteQuestions("workflows_processes", "process_inventory"),
      noteQuestions: buildNoteQuestions("workflows_processes", "process_inventory"),
    },

    // ---------------------------------------------------------------------
    // workflows_processes / handoffs_dependencies
    // ---------------------------------------------------------------------
    {
      sectionKey: "workflows_processes",
      subKey: "handoffs_dependencies",
      title: "Handoffs & Dependencies",
      description: "Cross-team handoffs, dependency management, and failure points.",
      scoreQuestions: [
        {
          id: "score_workflows_processes_handoffs_dependencies_q1",
          prompt: "Are handoff steps explicit (who does what, in what order)?",
          options: [
            { value: "none", label: "Not explicit", points: 0 },
            { value: "some", label: "Some handoffs", points: 2 },
            { value: "most", label: "Most handoffs", points: 4 },
            { value: "standard", label: "Standardized + enforced", points: 6 },
          ],
        },
        {
          id: "score_workflows_processes_handoffs_dependencies_q2",
          prompt: "Are dependencies visible to everyone who needs them (not hidden in DMs)?",
          options: [
            { value: "hidden", label: "Mostly hidden", points: 0 },
            { value: "partial", label: "Partially visible", points: 2 },
            { value: "visible", label: "Mostly visible", points: 4 },
            { value: "system", label: "Tracked in a system-of-record", points: 6 },
          ],
        },
        {
          id: "score_workflows_processes_handoffs_dependencies_q3",
          prompt: "Do handoffs include complete information (requirements/context/acceptance criteria)?",
          options: [
            { value: "rarely", label: "Rarely complete", points: 0 },
            { value: "sometimes", label: "Sometimes", points: 2 },
            { value: "often", label: "Often", points: 4 },
            { value: "always", label: "Always + validated", points: 6 },
          ],
        },
        {
          id: "score_workflows_processes_handoffs_dependencies_q4",
          prompt: "Is there a mechanism to prevent rework (review gates/checklists/QA)?",
          options: [
            { value: "none", label: "None", points: 0 },
            { value: "ad_hoc", label: "Ad-hoc", points: 2 },
            { value: "defined", label: "Defined", points: 4 },
            { value: "enforced", label: "Enforced + measured", points: 6 },
          ],
        },
        {
          id: "score_workflows_processes_handoffs_dependencies_q5",
          prompt: "Are blockers escalated quickly with clear owners?",
          options: [
            { value: "no", label: "No", points: 0 },
            { value: "sometimes", label: "Sometimes", points: 2 },
            { value: "usually", label: "Usually", points: 4 },
            { value: "yes", label: "Yes + consistent process", points: 6 },
          ],
        },
        {
          id: "score_workflows_processes_handoffs_dependencies_q6",
          prompt: "Do you have a stable way to coordinate cross-team commitments (planning/cadence)?",
          options: [
            { value: "none", label: "None", points: 0 },
            { value: "informal", label: "Informal", points: 2 },
            { value: "scheduled", label: "Scheduled coordination", points: 4 },
            { value: "disciplined", label: "Disciplined + tracked", points: 6 },
          ],
        },
        {
          id: "score_workflows_processes_handoffs_dependencies_q7",
          prompt: "Is handoff performance measured (cycle time, rework rate, SLA adherence)?",
          options: [
            { value: "none", label: "Not measured", points: 0 },
            { value: "some", label: "Some metrics", points: 2 },
            { value: "most", label: "Most key handoffs", points: 4 },
            { value: "all", label: "All key handoffs + reviews", points: 6 },
          ],
        },
      ],
      routeQuestions: buildRouteQuestions("workflows_processes", "handoffs_dependencies"),
      noteQuestions: buildNoteQuestions("workflows_processes", "handoffs_dependencies"),
    },

    // ---------------------------------------------------------------------
    // data_measurement / metrics_foundation
    // ---------------------------------------------------------------------
    {
      sectionKey: "data_measurement",
      subKey: "metrics_foundation",
      title: "Metrics Foundation",
      description: "Define key metrics, ensure consistent definitions, and establish cadence.",
      scoreQuestions: [
        {
          id: "score_data_measurement_metrics_foundation_q1",
          prompt: "Do you have defined business/operational metrics tied to outcomes?",
          options: [
            { value: "none", label: "No", points: 0 },
            { value: "few", label: "A few metrics", points: 2 },
            { value: "most", label: "Most key metrics defined", points: 4 },
            { value: "complete", label: "Complete set + definitions", points: 6 },
          ],
        },
        {
          id: "score_data_measurement_metrics_foundation_q2",
          prompt: "Are metric definitions consistent (not multiple versions of the truth)?",
          options: [
            { value: "no", label: "No", points: 0 },
            { value: "sometimes", label: "Sometimes", points: 2 },
            { value: "mostly", label: "Mostly consistent", points: 4 },
            { value: "yes", label: "Yes + governed", points: 6 },
          ],
        },
        {
          id: "score_data_measurement_metrics_foundation_q3",
          prompt: "Are dashboards/reports trusted and used for decisions?",
          options: [
            { value: "no", label: "No", points: 0 },
            { value: "some", label: "Some teams", points: 2 },
            { value: "most", label: "Most teams", points: 4 },
            { value: "yes", label: "Yes + leadership cadence", points: 6 },
          ],
        },
        {
          id: "score_data_measurement_metrics_foundation_q4",
          prompt: "Do you have a reporting cadence (weekly/monthly) with clear owners?",
          options: [
            { value: "none", label: "No cadence", points: 0 },
            { value: "ad_hoc", label: "Ad-hoc", points: 2 },
            { value: "regular", label: "Regular cadence", points: 4 },
            { value: "disciplined", label: "Disciplined + actions tracked", points: 6 },
          ],
        },
        {
          id: "score_data_measurement_metrics_foundation_q5",
          prompt: "Is data quality monitored (freshness, completeness, anomalies)?",
          options: [
            { value: "none", label: "No", points: 0 },
            { value: "manual", label: "Manual checks", points: 2 },
            { value: "some", label: "Some monitoring", points: 4 },
            { value: "yes", label: "Yes + automated alerts", points: 6 },
          ],
        },
      ],
      routeQuestions: buildRouteQuestions("data_measurement", "metrics_foundation"),
      noteQuestions: buildNoteQuestions("data_measurement", "metrics_foundation"),
    },

    // ---------------------------------------------------------------------
    // tooling_systems / system_of_record
    // ---------------------------------------------------------------------
    {
      sectionKey: "tooling_systems",
      subKey: "system_of_record",
      title: "Systems of Record",
      description: "Identify primary systems-of-record, reduce duplication, ensure ownership.",
      scoreQuestions: [
        {
          id: "score_tooling_systems_system_of_record_q1",
          prompt: "Is there a clear system-of-record for key data (clients, work, docs, metrics)?",
          options: [
            { value: "none", label: "No", points: 0 },
            { value: "mixed", label: "Mixed / unclear", points: 2 },
            { value: "mostly", label: "Mostly clear", points: 4 },
            { value: "yes", label: "Yes + documented", points: 6 },
          ],
        },
        {
          id: "score_tooling_systems_system_of_record_q2",
          prompt: "Is duplicate data entry a major problem?",
          help: "Reverse-scored: less duplication means higher points.",
          options: [
            { value: "severe", label: "Severe duplication", points: 0 },
            { value: "some", label: "Some duplication", points: 2 },
            { value: "low", label: "Low duplication", points: 4 },
            { value: "none", label: "Minimal duplication", points: 6 },
          ],
        },
        {
          id: "score_tooling_systems_system_of_record_q3",
          prompt: "Are key systems owned and maintained (admin, change control, training)?",
          options: [
            { value: "none", label: "No ownership", points: 0 },
            { value: "some", label: "Some ownership", points: 2 },
            { value: "mostly", label: "Mostly owned", points: 4 },
            { value: "yes", label: "Yes + governance", points: 6 },
          ],
        },
        {
          id: "score_tooling_systems_system_of_record_q4",
          prompt: "Do systems integrate to avoid manual copy/paste across tools?",
          options: [
            { value: "none", label: "No integrations", points: 0 },
            { value: "few", label: "A few", points: 2 },
            { value: "some", label: "Some key integrations", points: 4 },
            { value: "yes", label: "Yes + reliable automation", points: 6 },
          ],
        },
      ],
      routeQuestions: buildRouteQuestions("tooling_systems", "system_of_record"),
      noteQuestions: buildNoteQuestions("tooling_systems", "system_of_record"),
    },

    // ---------------------------------------------------------------------
    // people_change / ownership_accountability
    // ---------------------------------------------------------------------
    {
      sectionKey: "people_change",
      subKey: "ownership_accountability",
      title: "Ownership & Accountability",
      description: "Ownership for workflows and outcomes, plus accountability mechanisms.",
      scoreQuestions: [
        {
          id: "score_people_change_ownership_accountability_q1",
          prompt: "Are owners assigned for key outcomes (not just tasks)?",
          options: [
            { value: "none", label: "No", points: 0 },
            { value: "some", label: "Some outcomes", points: 2 },
            { value: "most", label: "Most outcomes", points: 4 },
            { value: "yes", label: "Yes + clear accountability", points: 6 },
          ],
        },
        {
          id: "score_people_change_ownership_accountability_q2",
          prompt: "Do owners have authority/resources to execute (not just responsibility)?",
          options: [
            { value: "no", label: "No", points: 0 },
            { value: "limited", label: "Limited", points: 2 },
            { value: "mostly", label: "Mostly", points: 4 },
            { value: "yes", label: "Yes", points: 6 },
          ],
        },
        {
          id: "score_people_change_ownership_accountability_q3",
          prompt: "Is there a cadence for reviewing commitments and results?",
          options: [
            { value: "none", label: "None", points: 0 },
            { value: "ad_hoc", label: "Ad-hoc", points: 2 },
            { value: "regular", label: "Regular cadence", points: 4 },
            { value: "disciplined", label: "Disciplined + actions tracked", points: 6 },
          ],
        },
      ],
      routeQuestions: buildRouteQuestions("people_change", "ownership_accountability"),
      noteQuestions: buildNoteQuestions("people_change", "ownership_accountability"),
    },

    // ---------------------------------------------------------------------
    // risk_trust / access_controls
    // ---------------------------------------------------------------------
    {
      sectionKey: "risk_trust",
      subKey: "access_controls",
      title: "Access Controls",
      description: "Least-privilege access, MFA, offboarding, reduce high-risk exposure.",
      scoreQuestions: [
        {
          id: "score_risk_trust_access_controls_q1",
          prompt: "Is MFA enforced for critical systems?",
          options: [
            { value: "no", label: "No", points: 0 },
            { value: "some", label: "Some systems", points: 2 },
            { value: "most", label: "Most systems", points: 4 },
            { value: "yes", label: "Yes + enforced policy", points: 6 },
          ],
        },
        {
          id: "score_risk_trust_access_controls_q2",
          prompt: "Is access granted by role (least privilege) rather than convenience?",
          options: [
            { value: "no", label: "No", points: 0 },
            { value: "mixed", label: "Mixed", points: 2 },
            { value: "mostly", label: "Mostly least-privilege", points: 4 },
            { value: "yes", label: "Yes + reviewed", points: 6 },
          ],
        },
        {
          id: "score_risk_trust_access_controls_q3",
          prompt: "Is offboarding handled consistently (revoking access promptly)?",
          options: [
            { value: "no", label: "No", points: 0 },
            { value: "sometimes", label: "Sometimes", points: 2 },
            { value: "usually", label: "Usually", points: 4 },
            { value: "yes", label: "Yes + checklist + audit", points: 6 },
          ],
        },
      ],
      routeQuestions: buildRouteQuestions("risk_trust", "access_controls"),
      noteQuestions: buildNoteQuestions("risk_trust", "access_controls"),
    },
  ],
};

// Convenience export: build a lookup by section/subKey (useful in seeding)
export function blueprintBySubKey() {
  const map: Record<string, SubKeyAuditBlock> = {};
  for (const b of AUDIT_TEMPLATE_BLUEPRINT.blocks) {
    map[`${b.sectionKey}.${b.subKey}`] = b;
  }
  return map;
}
