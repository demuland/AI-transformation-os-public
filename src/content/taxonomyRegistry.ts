// src/content/taxonomyRegistry.ts
// Authoritative taxonomy spine for the audit + deterministic roadmap engine.
//
// This file defines:
// - Section keys (top-level audit categories)
// - SubKeys (subsections) inside each section
// - Route keys (deterministic path selectors) per subKey
// - Note prompts (structured + guided) per subKey for MVP-safe context signals
//
// IMPORTANT:
// - No domain/industry branching here.
// - Personalization comes from structured notes + later LLM enrichment.
// - This registry is used by:
//   1) audit template seeding
//   2) signal derivation
//   3) intervention gating (routeConditionsJson uses route keys defined here)

export type Horizon = 30 | 90 | 365;

export type RouteOp = "==" | "!=" | "in" | "not_in";
export type RouteCondition =
  | { key: string; op: "==" | "!="; value: string }
  | { key: string; op: "in" | "not_in"; value: readonly string[] };

export type RouteKeyDef = {
  key: string; // local key name (no prefix)
  label: string;
  description: string;

  // Allowed enum values
  values: readonly { value: string; label: string; description?: string }[];

  // Default value if not answered
  defaultValue: string;
};

export type NotePromptType = "select" | "multi_select" | "short_text";

export type NotePromptDef = {
  key: string; // local key name (no prefix)
  type: NotePromptType;
  label: string;
  prompt: string;

  // For select / multi_select
  options?: readonly { value: string; label: string; description?: string }[];

  // Optional hint for UI
  placeholder?: string;

  // Whether this note is used deterministically (structured), or only for enrichment.
  // MVP: keep deterministic=true only for select/multi_select.
  deterministic?: boolean;
};

export type SubKeyDef = {
  subKey: string;
  label: string;
  description: string;

  // Horizons this subKey supports (almost always all 3)
  horizons: readonly Horizon[];

  // Route keys that drive deterministic path variants under this subKey.
  routeKeys: readonly RouteKeyDef[];

  // Structured notes (guided) that become context signals without LLM.
  notePrompts: readonly NotePromptDef[];

  // Optional ordering within the section UI
  order?: number;
};

export type SectionDef = {
  sectionKey: string;
  label: string;
  description: string;
  order: number;

  subKeys: readonly SubKeyDef[];
};

export type TaxonomyRegistry = {
  version: string; // bump when making breaking changes to keys
  sections: readonly SectionDef[];
};

// Helper: fully qualified route signal key used by routeConditionsJson
export function routeSignalKey(sectionKey: string, subKey: string, routeKey: string) {
  return `route.${sectionKey}.${subKey}.${routeKey}`;
}

// Helper: fully qualified note context key used by deterministic context signals
export function contextSignalKey(sectionKey: string, subKey: string, noteKey: string) {
  return `context.${sectionKey}.${subKey}.${noteKey}`;
}

// -----------------------------------------------------------------------------
// REGISTRY
// -----------------------------------------------------------------------------
//
// NOTE: Section keys and subKeys are *placeholders* until we map them exactly
// to your existing 5–6 categories and subKey list. The structure is correct.
// You can rename sectionKey/subKey to match your current seed codes without
// changing the engine design.

export const TAXONOMY: TaxonomyRegistry = {
  version: "v1",
  sections: [
    // -----------------------------------------------------------------------
    // 1) WORKFLOWS & PROCESSES
    // -----------------------------------------------------------------------
    {
      sectionKey: "workflows_processes",
      label: "Workflows & Processes",
      description:
        "Core operational workflows, ownership, handoffs, repeatability, and process discipline.",
      order: 1,
      subKeys: [
        {
          subKey: "process_inventory",
          label: "Process Inventory",
          description:
            "Identify top workflows, owners, and metrics so improvement work becomes concrete and prioritized.",
          horizons: [30, 90, 365],
          order: 1,
          routeKeys: [
            {
              key: "ownership_model",
              label: "Ownership model",
              description: "How work ownership is structured across teams.",
              defaultValue: "unknown",
              values: [
                { value: "unknown", label: "Not sure yet" },
                { value: "centralized", label: "Centralized (few owners)" },
                { value: "distributed", label: "Distributed (many owners)" },
              ] as const,
            },
            {
              key: "tooling_depth",
              label: "Tooling depth",
              description: "How heavy the tooling stack is today.",
              defaultValue: "light",
              values: [
                { value: "light", label: "Light (spreadsheets / docs)" },
                { value: "mixed", label: "Mixed tools" },
                { value: "stack", label: "Stack (formal tools across teams)" },
              ] as const,
            },
          ] as const,
          notePrompts: [
            {
              key: "constraint",
              type: "select",
              label: "Primary constraint",
              prompt: "What is the biggest constraint preventing improvements right now?",
              deterministic: true,
              options: [
                { value: "time", label: "Time / bandwidth" },
                { value: "people", label: "People / headcount" },
                { value: "tools", label: "Tools / systems" },
                { value: "budget", label: "Budget" },
                { value: "alignment", label: "Alignment / decision-making" },
              ] as const,
            },
            {
              key: "pain_area",
              type: "select",
              label: "Most painful breakdown",
              prompt: "Where do things break down most often?",
              deterministic: true,
              options: [
                { value: "handoffs", label: "Handoffs" },
                { value: "visibility", label: "Visibility / tracking" },
                { value: "quality", label: "Quality / rework" },
                { value: "priority", label: "Priority churn" },
                { value: "ownership", label: "Ownership ambiguity" },
              ] as const,
            },
            {
              key: "freeform_notes",
              type: "short_text",
              label: "Additional context",
              prompt:
                "Anything else we should know about how work flows today? (optional)",
              placeholder: "Short description…",
              deterministic: false, // enrichment only
            },
          ] as const,
        },

        {
          subKey: "handoffs_dependencies",
          label: "Handoffs & Dependencies",
          description:
            "Cross-team handoffs, dependency management, and failure points that create delays and rework.",
          horizons: [30, 90, 365],
          order: 2,
          routeKeys: [
            {
              key: "handoff_frequency",
              label: "Handoff frequency",
              description: "How often work crosses teams or roles.",
              defaultValue: "medium",
              values: [
                { value: "low", label: "Low" },
                { value: "medium", label: "Medium" },
                { value: "high", label: "High" },
              ] as const,
            },
            {
              key: "dependency_style",
              label: "Dependency style",
              description: "How dependencies are tracked and coordinated.",
              defaultValue: "ad_hoc",
              values: [
                { value: "ad_hoc", label: "Ad-hoc" },
                { value: "light_system", label: "Light system (docs/checklists)" },
                { value: "formal_system", label: "Formal system (tools + owners)" },
              ] as const,
            },
          ] as const,
          notePrompts: [
            {
              key: "primary_failure_mode",
              type: "select",
              label: "Primary failure mode",
              prompt: "What is the most common failure mode in handoffs?",
              deterministic: true,
              options: [
                { value: "missing_info", label: "Missing information" },
                { value: "unclear_owner", label: "Unclear owner" },
                { value: "waiting", label: "Waiting / queue delays" },
                { value: "rework", label: "Rework / misalignment" },
                { value: "priority_churn", label: "Priority churn" },
              ] as const,
            },
            {
              key: "freeform_notes",
              type: "short_text",
              label: "Additional context",
              prompt: "Describe a recent handoff that went poorly (optional).",
              placeholder: "Short example…",
              deterministic: false,
            },
          ] as const,
        },
      ] as const,
    },

    // -----------------------------------------------------------------------
    // 2) DATA & MEASUREMENT
    // -----------------------------------------------------------------------
    {
      sectionKey: "data_measurement",
      label: "Data & Measurement",
      description:
        "Metrics, instrumentation, data trust, reporting cadence, and decision-making discipline.",
      order: 2,
      subKeys: [
        {
          subKey: "metrics_foundation",
          label: "Metrics Foundation",
          description:
            "Define key metrics, ensure consistent definitions, and establish a baseline reporting cadence.",
          horizons: [30, 90, 365],
          order: 1,
          routeKeys: [
            {
              key: "reporting_cadence",
              label: "Reporting cadence",
              description: "How often leadership reviews metrics.",
              defaultValue: "monthly_or_less",
              values: [
                { value: "monthly_or_less", label: "Monthly or less" },
                { value: "weekly", label: "Weekly" },
                { value: "daily", label: "Daily (or near real-time)" },
              ] as const,
            },
            {
              key: "data_sources",
              label: "Data sources",
              description: "How many systems feed reporting.",
              defaultValue: "few",
              values: [
                { value: "few", label: "Few (1–2 systems)" },
                { value: "some", label: "Some (3–5 systems)" },
                { value: "many", label: "Many (6+ systems)" },
              ] as const,
            },
          ] as const,
          notePrompts: [
            {
              key: "decision_pressure",
              type: "select",
              label: "Decision pressure",
              prompt: "How urgent is better data/metrics right now?",
              deterministic: true,
              options: [
                { value: "low", label: "Low" },
                { value: "medium", label: "Medium" },
                { value: "high", label: "High" },
              ] as const,
            },
            {
              key: "freeform_notes",
              type: "short_text",
              label: "Additional context",
              prompt: "What metric do you trust the least today? (optional)",
              placeholder: "Short note…",
              deterministic: false,
            },
          ] as const,
        },
      ] as const,
    },

    // -----------------------------------------------------------------------
    // 3) TOOLING & SYSTEMS
    // -----------------------------------------------------------------------
    {
      sectionKey: "tooling_systems",
      label: "Tooling & Systems",
      description:
        "Systems-of-record, integration, automation maturity, and operational friction caused by tools.",
      order: 3,
      subKeys: [
        {
          subKey: "system_of_record",
          label: "Systems of Record",
          description:
            "Identify primary systems-of-record, reduce duplication, and ensure ownership of core datasets.",
          horizons: [30, 90, 365],
          order: 1,
          routeKeys: [
            {
              key: "integration_level",
              label: "Integration level",
              description: "How integrated key systems are today.",
              defaultValue: "none",
              values: [
                { value: "none", label: "None" },
                { value: "point_to_point", label: "Some point-to-point" },
                { value: "platform", label: "Integration platform (Zapier/Make/etc.)" },
              ] as const,
            },
          ] as const,
          notePrompts: [
            {
              key: "biggest_tool_pain",
              type: "select",
              label: "Biggest tooling pain",
              prompt: "What causes the most pain with tools right now?",
              deterministic: true,
              options: [
                { value: "duplication", label: "Duplicate data / double entry" },
                { value: "no_visibility", label: "No visibility / scattered info" },
                { value: "manual_work", label: "Too much manual work" },
                { value: "no_ownership", label: "No clear system ownership" },
              ] as const,
            },
            {
              key: "freeform_notes",
              type: "short_text",
              label: "Additional context",
              prompt: "List key tools used daily (optional).",
              placeholder: "Tools…",
              deterministic: false,
            },
          ] as const,
        },
      ] as const,
    },

    // -----------------------------------------------------------------------
    // 4) PEOPLE & CHANGE
    // -----------------------------------------------------------------------
    {
      sectionKey: "people_change",
      label: "People & Change",
      description:
        "Ownership, accountability, change rollout capability, training, and operational discipline.",
      order: 4,
      subKeys: [
        {
          subKey: "ownership_accountability",
          label: "Ownership & Accountability",
          description:
            "Ensure ownership exists for workflows and outcomes, and accountability mechanisms are real.",
          horizons: [30, 90, 365],
          order: 1,
          routeKeys: [
            {
              key: "team_structure",
              label: "Team structure",
              description: "How work is structured across the org.",
              defaultValue: "unknown",
              values: [
                { value: "unknown", label: "Not sure yet" },
                { value: "functional", label: "Functional teams" },
                { value: "pods", label: "Pods / squads" },
                { value: "matrix", label: "Matrixed" },
              ] as const,
            },
          ] as const,
          notePrompts: [
            {
              key: "change_tolerance",
              type: "select",
              label: "Change tolerance",
              prompt: "How willing is the org to change processes/tools right now?",
              deterministic: true,
              options: [
                { value: "low", label: "Low" },
                { value: "medium", label: "Medium" },
                { value: "high", label: "High" },
              ] as const,
            },
            {
              key: "freeform_notes",
              type: "short_text",
              label: "Additional context",
              prompt: "Where do changes usually fail? (optional)",
              placeholder: "Short note…",
              deterministic: false,
            },
          ] as const,
        },
      ] as const,
    },

    // -----------------------------------------------------------------------
    // 5) RISK & TRUST
    // -----------------------------------------------------------------------
    {
      sectionKey: "risk_trust",
      label: "Risk & Trust",
      description:
        "Access control, compliance posture, operational risk, and reliability foundations.",
      order: 5,
      subKeys: [
        {
          subKey: "access_controls",
          label: "Access Controls",
          description:
            "Baseline least-privilege access, MFA, offboarding, and reduce high-risk exposure.",
          horizons: [30, 90, 365],
          order: 1,
          routeKeys: [
            {
              key: "compliance_requirements",
              label: "Compliance requirements",
              description: "Whether formal compliance requirements exist.",
              defaultValue: "light",
              values: [
                { value: "light", label: "Light / none" },
                { value: "moderate", label: "Some requirements" },
                { value: "required", label: "Required / audited" },
              ] as const,
            },
          ] as const,
          notePrompts: [
            {
              key: "risk_sensitivity",
              type: "select",
              label: "Risk sensitivity",
              prompt: "How sensitive is your data / operations from a risk perspective?",
              deterministic: true,
              options: [
                { value: "low", label: "Low" },
                { value: "medium", label: "Medium" },
                { value: "high", label: "High" },
              ] as const,
            },
            {
              key: "freeform_notes",
              type: "short_text",
              label: "Additional context",
              prompt: "Any recent incidents or near-misses? (optional)",
              placeholder: "Short note…",
              deterministic: false,
            },
          ] as const,
        },
      ] as const,
    },
  ] as const,
} as const;

// Convenience export: list of all section/subKey pairs for seeding
export function listAllSubKeys() {
  const out: { sectionKey: string; subKey: string }[] = [];
  for (const s of TAXONOMY.sections) {
    for (const sk of s.subKeys) out.push({ sectionKey: s.sectionKey, subKey: sk.subKey });
  }
  return out;
}
