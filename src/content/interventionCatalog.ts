// src/content/interventionCatalog.ts
//
// Seedable deterministic intervention catalog.
// These are the roadmap items the rule engine selects from.
//
// IMPORTANT:
// - Generic (no industries)
// - Many items per subKey across horizons
// - Route variants via routeConditionsJson (local route keys)
// - Deterministic progression via dependencies (optional; store in depsJson)
//
// You can seed these into prisma.Intervention via createMany.
//
// Notes:
// - routeConditionsJson is a JSON STRING of { [routeKey]: value } using local route keys.
// - depsJson is optional JSON STRING: { requires?: string[], suppress?: string[] }
//
// Keep this catalog “real”: steps that companies can actually execute in 30/90/365.

export type Horizon = "30" | "90" | "365";

export type CatalogIntervention = {
  code: string;
  title: string;
  description: string;

  category: string; // sectionKey
  subKey: string;

  horizon: Horizon;
  phaseDays: number;

  impact: number; // 1..5
  effort: number | null; // 1..5 or null

  minScore?: number | null;
  maxScore?: number | null;

  // local routeKey map, evaluated as ALL keys match
  routeConditionsJson?: string | null;

  // optional dependency metadata (keep as json string; store in metaJson if needed)
  depsJson?: string | null; // { requires?: string[], suppress?: string[] }

  // urgency sort multiplier — applied unconditionally when item is evaluated
  priorityBoost?: number | null;

  // conditional score threshold overrides: JSON Array<{key,value,maxScore?,minScore?}>
  // when routes[key] === value, override base maxScore/minScore with these values
  contextThresholds?: string | null;
};

function rc(obj: Record<string, string> | null): string | null {
  return obj ? JSON.stringify(obj) : null;
}

function deps(requires?: string[], suppress?: string[]): string | null {
  const payload: any = {};
  if (requires?.length) payload.requires = requires;
  if (suppress?.length) payload.suppress = suppress;
  return Object.keys(payload).length ? JSON.stringify(payload) : null;
}

function cth(
  conditions: Array<{ key: string; value: string; maxScore?: number; minScore?: number }>
): string {
  return JSON.stringify(conditions);
}

export const INTERVENTION_CATALOG: CatalogIntervention[] = [
  // =====================================================================
  // workflows_processes / process_inventory
  // Route keys: ownership_model (unknown|centralized|distributed), tooling_depth (light|mixed|stack)
  // =====================================================================

  // -------------------------
  // 30-day foundations
  // -------------------------
  {
    code: "workflows_processes_process_inventory_30_inventory_top_workflows",
    title: "Inventory top workflows",
    description:
      "Create a ranked list of 10–20 workflows that drive outcomes. Assign owners and define a success metric for each (cycle time, quality, throughput, cost).",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "30",
    phaseDays: 30,
    impact: 5,
    effort: 2,
    maxScore: 60,
    routeConditionsJson: null,
  },
  {
    code: "workflows_processes_process_inventory_30_define_workflow_boundaries",
    title: "Define workflow boundaries",
    description:
      "For each top workflow, define trigger → steps → handoffs → “done” definition. Eliminate ambiguous starts/ends that cause rework and delays.",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 60,
    depsJson: deps(["workflows_processes_process_inventory_30_inventory_top_workflows"]),
  },
  {
    code: "workflows_processes_process_inventory_30_standardize_intake",
    title: "Standardize intake",
    description:
      "Pick one intake path (form/ticket/template) and define required fields (request type, owner, due date, acceptance criteria). Reduce random requests in DMs.",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "30",
    phaseDays: 30,
    impact: 5,
    effort: 2,
    maxScore: 55,
    routeConditionsJson: null,
    priorityBoost: 1.2,
  },
  {
    code: "workflows_processes_process_inventory_30_assign_workflow_owners",
    title: "Assign workflow owners",
    description:
      "Assign accountable owners for each key workflow. Owners maintain definition, metrics, backlog, and improvement cadence.",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "30",
    phaseDays: 30,
    impact: 5,
    effort: 2,
    maxScore: 60,
    depsJson: deps(["workflows_processes_process_inventory_30_inventory_top_workflows"]),
  },
  {
    code: "workflows_processes_process_inventory_30_establish_weekly_ops_review",
    title: "Establish weekly ops review",
    description:
      "Create a 30-minute weekly cadence: review workflow health metrics, aging work, blockers, and assign 1–3 improvement actions.",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 65,
    depsJson: deps(["workflows_processes_process_inventory_30_assign_workflow_owners"]),
    priorityBoost: 1.3,
  },
  {
    code: "workflows_processes_process_inventory_30_define_workflow_metrics_minimum",
    title: "Define minimum workflow metrics",
    description:
      "Define minimum metrics per workflow: cycle time, throughput, quality proxy (rework/defects), and SLA/target. Start measuring weekly.",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "30",
    phaseDays: 30,
    impact: 5,
    effort: 3,
    maxScore: 60,
    depsJson: deps(["workflows_processes_process_inventory_30_define_workflow_boundaries"]),
    priorityBoost: 1.2,
  },

  // 30-day variants: tooling_depth
  {
    code: "workflows_processes_process_inventory_30_setup_light_workflow_tracker",
    title: "Set up a light workflow tracker (docs/sheets)",
    description:
      "Create a simple tracker for workflow status, owners, backlog, and metrics. Run weekly review to keep it alive.",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "30",
    phaseDays: 30,
    impact: 3,
    effort: 2,
    maxScore: 55,
    routeConditionsJson: rc({ tooling_depth: "light" }),
  },
  {
    code: "workflows_processes_process_inventory_30_setup_stack_workflow_tracker",
    title: "Set up a workflow tracker in your tooling stack",
    description:
      "Implement workflow tracking in your primary tool (PM/CRM/wiki). Standardize fields (owner, SLA, status, aging) and reporting views.",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 3,
    maxScore: 60,
    routeConditionsJson: rc({ tooling_depth: "stack" }),
  },
  {
    code: "workflows_processes_process_inventory_30_setup_mixed_tracking_bridge",
    title: "Bridge tracking across mixed tools",
    description:
      "If work lives across multiple tools, define one “source-of-truth view” (even if manual at first) and enforce weekly reconciliation.",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 3,
    maxScore: 60,
    routeConditionsJson: rc({ tooling_depth: "mixed" }),
  },

  // 30-day variants: ownership_model
  {
    code: "workflows_processes_process_inventory_30_define_owner_model_centralized",
    title: "Define a centralized ownership model",
    description:
      "Establish a small set of workflow owners (few people) responsible for standardization, governance, and reporting across teams.",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "30",
    phaseDays: 30,
    impact: 3,
    effort: 2,
    maxScore: 60,
    routeConditionsJson: rc({ ownership_model: "centralized" }),
  },
  {
    code: "workflows_processes_process_inventory_30_define_owner_model_distributed",
    title: "Define a distributed ownership model",
    description:
      "Define distributed owners with clear handoff rules and escalation paths. Add a lightweight governance cadence to prevent drift.",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "30",
    phaseDays: 30,
    impact: 3,
    effort: 2,
    maxScore: 60,
    routeConditionsJson: rc({ ownership_model: "distributed" }),
  },

  // -------------------------
  // 90-day operationalization
  // -------------------------
  {
    code: "workflows_processes_process_inventory_90_create_sop_templates",
    title: "Create SOP templates for key workflows",
    description:
      "Create SOP/checklist templates and apply them to the top workflows. Include inputs/outputs, exceptions, and quality checks.",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "90",
    phaseDays: 90,
    impact: 5,
    effort: 3,
    maxScore: 75,
    depsJson: deps(["workflows_processes_process_inventory_30_define_workflow_boundaries"]),
  },
  {
    code: "workflows_processes_process_inventory_90_define_workflow_metrics_cadence",
    title: "Implement workflow metrics cadence",
    description:
      "Implement weekly/monthly review of workflow performance (cycle time, throughput, rework). Track actions and verify impact.",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "90",
    phaseDays: 90,
    impact: 5,
    effort: 3,
    maxScore: 80,
    depsJson: deps(["workflows_processes_process_inventory_30_define_workflow_metrics_minimum"]),
    priorityBoost: 1.3,
  },
  {
    code: "workflows_processes_process_inventory_90_reduce_variability_top3",
    title: "Reduce variability in top 3 workflows",
    description:
      "Pick the 3 highest-impact workflows and reduce variability: standard steps, clear owners, remove optional branches, define QC gates.",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "90",
    phaseDays: 90,
    impact: 5,
    effort: 4,
    maxScore: 85,
    depsJson: deps([
      "workflows_processes_process_inventory_30_assign_workflow_owners",
      "workflows_processes_process_inventory_90_create_sop_templates",
    ]),
    priorityBoost: 1.2,
  },
  {
    code: "workflows_processes_process_inventory_90_intake_sla_and_triage",
    title: "Add intake SLA and triage",
    description:
      "Add intake SLAs (response time, acceptance time) and a triage process. Prevent backlog rot and reduce “hidden work.”",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "90",
    phaseDays: 90,
    impact: 4,
    effort: 3,
    maxScore: 85,
    depsJson: deps(["workflows_processes_process_inventory_30_standardize_intake"]),
    priorityBoost: 1.2,
  },
  {
    code: "workflows_processes_process_inventory_90_automation_candidates_backlog",
    title: "Build an automation candidates backlog",
    description:
      "Create an “automation backlog” of repetitive steps and decisions. Rank by time saved, error reduction, and implementation complexity.",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "90",
    phaseDays: 90,
    impact: 4,
    effort: 3,
    maxScore: 90,
    depsJson: deps(["workflows_processes_process_inventory_30_inventory_top_workflows"]),
  },

  // -------------------------
  // 365-day optimization
  // -------------------------
  {
    code: "workflows_processes_process_inventory_365_continuous_improvement_system",
    title: "Build a continuous improvement system",
    description:
      "Create a repeating loop: measure → prioritize → improve → validate. Tie improvements to workflow metrics and owner accountability.",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "365",
    phaseDays: 365,
    impact: 5,
    effort: 4,
    maxScore: 100,
    depsJson: deps([
      "workflows_processes_process_inventory_90_define_workflow_metrics_cadence",
      "workflows_processes_process_inventory_90_reduce_variability_top3",
    ]),
  },
  {
    code: "workflows_processes_process_inventory_365_operating_model_playbook",
    title: "Create an operating model playbook",
    description:
      "Document the org’s standard operating model: intake, prioritization, workflow ownership, metrics cadence, and escalation pathways.",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "365",
    phaseDays: 365,
    impact: 4,
    effort: 4,
    maxScore: 100,
    depsJson: deps(["workflows_processes_process_inventory_365_continuous_improvement_system"]),
  },
  {
    code: "workflows_processes_process_inventory_365_expand_workflow_instrumentation",
    title: "Expand workflow instrumentation",
    description:
      "Instrument workflow timing and failure points more deeply (stage time, wait time, rework reasons). Use data to target improvements.",
    category: "workflows_processes",
    subKey: "process_inventory",
    horizon: "365",
    phaseDays: 365,
    impact: 4,
    effort: 4,
    maxScore: 100,
    depsJson: deps(["workflows_processes_process_inventory_90_define_workflow_metrics_cadence"]),
    priorityBoost: 1.2,
  },

  // =====================================================================
  // workflows_processes / handoffs_dependencies
  // Route keys: handoff_frequency (low|medium|high), dependency_style (ad_hoc|light_system|formal_system)
  // =====================================================================

  // -------------------------
  // 30-day foundations
  // -------------------------
  {
    code: "workflows_processes_handoffs_dependencies_30_map_top_handoffs",
    title: "Map top cross-team handoffs",
    description:
      "Identify the 5–10 most frequent handoffs. Document who → whom, required info, expected turnaround, and failure points.",
    category: "workflows_processes",
    subKey: "handoffs_dependencies",
    horizon: "30",
    phaseDays: 30,
    impact: 5,
    effort: 2,
    maxScore: 60,
  },
  {
    code: "workflows_processes_handoffs_dependencies_30_define_handoff_checklist",
    title: "Define a handoff checklist",
    description:
      "Create a standard checklist for handoffs (context, requirements, acceptance criteria). Reduce missing-info and rework loops.",
    category: "workflows_processes",
    subKey: "handoffs_dependencies",
    horizon: "30",
    phaseDays: 30,
    impact: 5,
    effort: 2,
    maxScore: 65,
    depsJson: deps(["workflows_processes_handoffs_dependencies_30_map_top_handoffs"]),
    priorityBoost: 1.3,
  },
  {
    code: "workflows_processes_handoffs_dependencies_30_define_escalation_path",
    title: "Define blocker escalation path",
    description:
      "Define how blockers get escalated, who owns resolution, and expected response times. Make it visible and enforced.",
    category: "workflows_processes",
    subKey: "handoffs_dependencies",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 70,
    priorityBoost: 1.3,
  },
  {
    code: "workflows_processes_handoffs_dependencies_30_define_dependency_rules",
    title: "Define dependency rules",
    description:
      "Define what counts as a dependency, required fields (owner, due date, impact), and what happens when dates slip.",
    category: "workflows_processes",
    subKey: "handoffs_dependencies",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 70,
    contextThresholds: cth([{ key: "dependency_style", value: "ad_hoc", maxScore: 50 }]),
  },
  {
    code: "workflows_processes_handoffs_dependencies_30_add_acceptance_criteria",
    title: "Add acceptance criteria to handoffs",
    description:
      "For top handoffs, define acceptance criteria and “definition of done.” Prevent “almost done” work bouncing back.",
    category: "workflows_processes",
    subKey: "handoffs_dependencies",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 70,
    depsJson: deps(["workflows_processes_handoffs_dependencies_30_define_handoff_checklist"]),
    priorityBoost: 1.2,
  },

  // 30-day variants: handoff_frequency
  {
    code: "workflows_processes_handoffs_dependencies_30_hf_visibility_board",
    title: "Create a high-frequency handoff visibility board",
    description:
      "Implement a visible board for high-frequency handoffs. Track queue state, aging, and owners so delays become obvious.",
    category: "workflows_processes",
    subKey: "handoffs_dependencies",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 3,
    maxScore: 70,
    routeConditionsJson: rc({ handoff_frequency: "high" }),
  },
  {
    code: "workflows_processes_handoffs_dependencies_30_lf_lightweight_handoffs",
    title: "Simplify low-frequency handoffs",
    description:
      "For low-frequency handoffs, standardize a lightweight template and escalation rule—avoid building heavy process where it’s not needed.",
    category: "workflows_processes",
    subKey: "handoffs_dependencies",
    horizon: "30",
    phaseDays: 30,
    impact: 3,
    effort: 2,
    maxScore: 70,
    routeConditionsJson: rc({ handoff_frequency: "low" }),
  },

  // 30-day variants: dependency_style
  {
    code: "workflows_processes_handoffs_dependencies_30_dependency_style_light",
    title: "Start a lightweight dependency tracker",
    description:
      "Create a simple dependency tracker (doc/sheet) with owners, due dates, and aging. Review weekly and escalate quickly.",
    category: "workflows_processes",
    subKey: "handoffs_dependencies",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 75,
    routeConditionsJson: rc({ dependency_style: "light_system" }),
  },
  {
    code: "workflows_processes_handoffs_dependencies_30_dependency_style_formal",
    title: "Standardize dependency tracking in your tool",
    description:
      "Implement dependency fields and views in your system (PM tool). Ensure dependencies have owners and dates; report aging weekly.",
    category: "workflows_processes",
    subKey: "handoffs_dependencies",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 3,
    maxScore: 75,
    routeConditionsJson: rc({ dependency_style: "formal_system" }),
  },

  // -------------------------
  // 90-day operationalization
  // -------------------------
  {
    code: "workflows_processes_handoffs_dependencies_90_define_dependency_tracker",
    title: "Operationalize a dependency tracker",
    description:
      "Track dependencies with owners and due dates. Add a weekly review. Prevent silent waiting and queue rot.",
    category: "workflows_processes",
    subKey: "handoffs_dependencies",
    horizon: "90",
    phaseDays: 90,
    impact: 5,
    effort: 3,
    maxScore: 80,
    depsJson: deps(["workflows_processes_handoffs_dependencies_30_define_dependency_rules"]),
  },
  {
    code: "workflows_processes_handoffs_dependencies_90_add_quality_gates",
    title: "Add quality gates to reduce rework",
    description:
      "Add validation steps before handoff completion. Measure rework rate and enforce standards for the highest-cost handoffs.",
    category: "workflows_processes",
    subKey: "handoffs_dependencies",
    horizon: "90",
    phaseDays: 90,
    impact: 5,
    effort: 4,
    maxScore: 85,
    depsJson: deps(["workflows_processes_handoffs_dependencies_30_add_acceptance_criteria"]),
    priorityBoost: 1.3,
  },
  {
    code: "workflows_processes_handoffs_dependencies_90_define_service_levels",
    title: "Define service levels for key handoffs",
    description:
      "Define SLAs/targets for turnaround time on key handoffs. Track adherence and escalate breaches with owners.",
    category: "workflows_processes",
    subKey: "handoffs_dependencies",
    horizon: "90",
    phaseDays: 90,
    impact: 4,
    effort: 3,
    maxScore: 90,
    depsJson: deps(["workflows_processes_handoffs_dependencies_30_map_top_handoffs"]),
  },
  {
    code: "workflows_processes_handoffs_dependencies_90_reduce_wait_time_top3",
    title: "Reduce wait time in top 3 handoffs",
    description:
      "For the 3 worst handoffs, remove wait causes: missing info, unclear owners, batching, and priority churn. Validate improvement with metrics.",
    category: "workflows_processes",
    subKey: "handoffs_dependencies",
    horizon: "90",
    phaseDays: 90,
    impact: 5,
    effort: 4,
    maxScore: 90,
    depsJson: deps([
      "workflows_processes_handoffs_dependencies_90_define_dependency_tracker",
      "workflows_processes_handoffs_dependencies_90_define_service_levels",
    ]),
    priorityBoost: 1.3,
  },
  {
    code: "workflows_processes_handoffs_dependencies_90_create_handoff_templates_library",
    title: "Create a handoff templates library",
    description:
      "Create reusable templates per handoff type (requirements, checklists, acceptance criteria). Reduce variance and training cost.",
    category: "workflows_processes",
    subKey: "handoffs_dependencies",
    horizon: "90",
    phaseDays: 90,
    impact: 4,
    effort: 3,
    maxScore: 90,
    depsJson: deps(["workflows_processes_handoffs_dependencies_30_define_handoff_checklist"]),
  },

  // -------------------------
  // 365-day optimization
  // -------------------------
  {
    code: "workflows_processes_handoffs_dependencies_365_measure_and_optimize_handoffs",
    title: "Measure and optimize handoffs continuously",
    description:
      "Instrument handoff cycle time and rework. Run a monthly improvement loop to eliminate bottlenecks and reduce cross-team friction.",
    category: "workflows_processes",
    subKey: "handoffs_dependencies",
    horizon: "365",
    phaseDays: 365,
    impact: 5,
    effort: 4,
    maxScore: 100,
    depsJson: deps([
      "workflows_processes_handoffs_dependencies_90_reduce_wait_time_top3",
      "workflows_processes_handoffs_dependencies_90_add_quality_gates",
    ]),
  },
  {
    code: "workflows_processes_handoffs_dependencies_365_capacity_and_sla_planning",
    title: "Implement capacity + SLA planning for shared teams",
    description:
      "For teams that serve multiple stakeholders, implement capacity allocation and SLA planning. Reduce thrash and priority conflicts.",
    category: "workflows_processes",
    subKey: "handoffs_dependencies",
    horizon: "365",
    phaseDays: 365,
    impact: 4,
    effort: 4,
    maxScore: 100,
    depsJson: deps(["workflows_processes_handoffs_dependencies_365_measure_and_optimize_handoffs"]),
  },
  {
    code: "workflows_processes_handoffs_dependencies_365_automation_for_handoff_info",
    title: "Automate handoff information capture",
    description:
      "Automate capture of required handoff fields (forms, validations, routing). Prevent missing-info failures at the source.",
    category: "workflows_processes",
    subKey: "handoffs_dependencies",
    horizon: "365",
    phaseDays: 365,
    impact: 4,
    effort: 4,
    maxScore: 100,
    depsJson: deps(["workflows_processes_handoffs_dependencies_90_create_handoff_templates_library"]),
  },

  // =====================================================================
  // data_measurement / metrics_foundation
  // Route keys: reporting_cadence (monthly_or_less|weekly|daily), data_sources (few|some|many)
  // =====================================================================

  // -------------------------
  // 30-day foundations
  // -------------------------
  {
    code: "data_measurement_metrics_foundation_30_define_key_metrics",
    title: "Define key metrics tied to outcomes",
    description:
      "Define 8–15 key metrics with clear definitions, owners, and purpose. Ensure metrics connect to business outcomes and operational levers.",
    category: "data_measurement",
    subKey: "metrics_foundation",
    horizon: "30",
    phaseDays: 30,
    impact: 5,
    effort: 2,
    maxScore: 60,
    contextThresholds: cth([{ key: "decision_pressure", value: "high", maxScore: 70 }]),
    priorityBoost: 1.3,
  },
  {
    code: "data_measurement_metrics_foundation_30_metric_definitions_doc",
    title: "Create a metric definitions doc",
    description:
      "Create a single metric dictionary: definition, source, owner, refresh cadence, and known caveats. Prevent multiple versions of truth.",
    category: "data_measurement",
    subKey: "metrics_foundation",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 70,
    depsJson: deps(["data_measurement_metrics_foundation_30_define_key_metrics"]),
  },
  {
    code: "data_measurement_metrics_foundation_30_reporting_cadence_setup",
    title: "Set a reporting cadence and agenda",
    description:
      "Establish weekly/monthly reporting cadence with a standard agenda: review KPIs → identify deltas → decide actions → assign owners.",
    category: "data_measurement",
    subKey: "metrics_foundation",
    horizon: "30",
    phaseDays: 30,
    impact: 5,
    effort: 2,
    maxScore: 70,
    priorityBoost: 1.2,
  },
  {
    code: "data_measurement_metrics_foundation_30_assign_metric_owners",
    title: "Assign metric owners",
    description:
      "Assign an owner per key metric responsible for definition integrity, data quality, and interpretation. Reduce ambiguity and debates.",
    category: "data_measurement",
    subKey: "metrics_foundation",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 70,
    depsJson: deps(["data_measurement_metrics_foundation_30_define_key_metrics"]),
  },
  {
    code: "data_measurement_metrics_foundation_30_baseline_dashboard",
    title: "Build a baseline KPI dashboard",
    description:
      "Build a baseline dashboard for the key metrics. Keep it simple: current value, trend, and segmentation where meaningful.",
    category: "data_measurement",
    subKey: "metrics_foundation",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 3,
    maxScore: 75,
    depsJson: deps(["data_measurement_metrics_foundation_30_metric_definitions_doc"]),
    priorityBoost: 1.3,
  },
  {
    code: "data_measurement_metrics_foundation_30_data_quality_baseline",
    title: "Create a data quality baseline",
    description:
      "Identify freshness/completeness issues for key metrics. Document known gaps and set a minimal remediation plan.",
    category: "data_measurement",
    subKey: "metrics_foundation",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 3,
    maxScore: 80,
  },

  // 30-day variants: reporting_cadence
  {
    code: "data_measurement_metrics_foundation_30_shift_to_weekly_reviews",
    title: "Shift to weekly metric reviews",
    description:
      "If cadence is monthly or less, introduce a weekly review for a small set of leading indicators to shorten feedback loops.",
    category: "data_measurement",
    subKey: "metrics_foundation",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 85,
    routeConditionsJson: rc({ reporting_cadence: "monthly_or_less" }),
  },
  {
    code: "data_measurement_metrics_foundation_30_daily_signal_snapshot",
    title: "Create a daily signal snapshot",
    description:
      "For teams needing tight control, create a daily snapshot of 3–5 leading indicators and define actions when thresholds are breached.",
    category: "data_measurement",
    subKey: "metrics_foundation",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 3,
    maxScore: 90,
    routeConditionsJson: rc({ reporting_cadence: "daily" }),
  },

  // 30-day variants: data_sources
  {
    code: "data_measurement_metrics_foundation_30_source_mapping_many",
    title: "Map metric sources across many systems",
    description:
      "If metrics draw from many systems, create a source map (system → tables → owners → refresh). Identify top integration pain points.",
    category: "data_measurement",
    subKey: "metrics_foundation",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 3,
    maxScore: 85,
    routeConditionsJson: rc({ data_sources: "many" }),
  },

  // -------------------------
  // 90-day operationalization
  // -------------------------
  {
    code: "data_measurement_metrics_foundation_90_metric_governance",
    title: "Implement metric governance",
    description:
      "Define change control for metric definitions (who can change, how changes are communicated). Prevent stealth KPI drift.",
    category: "data_measurement",
    subKey: "metrics_foundation",
    horizon: "90",
    phaseDays: 90,
    impact: 4,
    effort: 3,
    maxScore: 85,
    depsJson: deps(["data_measurement_metrics_foundation_30_metric_definitions_doc"]),
    priorityBoost: 1.2,
  },
  {
    code: "data_measurement_metrics_foundation_90_data_quality_monitoring",
    title: "Implement data quality monitoring",
    description:
      "Add freshness/completeness/anomaly checks for key metrics. Create alerting and assign owners for remediation workflows.",
    category: "data_measurement",
    subKey: "metrics_foundation",
    horizon: "90",
    phaseDays: 90,
    impact: 5,
    effort: 4,
    maxScore: 90,
    depsJson: deps(["data_measurement_metrics_foundation_30_data_quality_baseline"]),
  },
  {
    code: "data_measurement_metrics_foundation_90_decision_log",
    title: "Create a decision log tied to metrics",
    description:
      "Log decisions made in metric reviews: what changed, why, owner, expected impact, and follow-up date. Make decisions traceable.",
    category: "data_measurement",
    subKey: "metrics_foundation",
    horizon: "90",
    phaseDays: 90,
    impact: 4,
    effort: 2,
    maxScore: 90,
    depsJson: deps(["data_measurement_metrics_foundation_30_reporting_cadence_setup"]),
  },
  {
    code: "data_measurement_metrics_foundation_90_standard_segmentation",
    title: "Standardize segmentation for key metrics",
    description:
      "Define standard segments (customer type, channel, region, product line). Ensure KPI changes are diagnosable, not just visible.",
    category: "data_measurement",
    subKey: "metrics_foundation",
    horizon: "90",
    phaseDays: 90,
    impact: 4,
    effort: 3,
    maxScore: 90,
    depsJson: deps(["data_measurement_metrics_foundation_30_baseline_dashboard"]),
    priorityBoost: 1.2,
  },
  {
    code: "data_measurement_metrics_foundation_90_leading_indicators",
    title: "Define leading indicators for each outcome",
    description:
      "For each key outcome KPI, define 1–3 leading indicators and decision rules. Reduce reactive management and shorten learning cycles.",
    category: "data_measurement",
    subKey: "metrics_foundation",
    horizon: "90",
    phaseDays: 90,
    impact: 5,
    effort: 3,
    maxScore: 90,
    depsJson: deps(["data_measurement_metrics_foundation_30_define_key_metrics"]),
    priorityBoost: 1.3,
  },

  // -------------------------
  // 365-day optimization
  // -------------------------
  {
    code: "data_measurement_metrics_foundation_365_decision_operating_system",
    title: "Build a decision operating system",
    description:
      "Formalize metric-driven decision loops: review → decide → assign → verify impact. Make decisions repeatable and measurable.",
    category: "data_measurement",
    subKey: "metrics_foundation",
    horizon: "365",
    phaseDays: 365,
    impact: 5,
    effort: 4,
    maxScore: 100,
    depsJson: deps([
      "data_measurement_metrics_foundation_90_decision_log",
      "data_measurement_metrics_foundation_90_leading_indicators",
    ]),
  },
  {
    code: "data_measurement_metrics_foundation_365_single_source_strategy",
    title: "Implement a single-source metric strategy",
    description:
      "Consolidate KPI computation to a consistent source (semantic layer / canonical logic). Reduce discrepancies and debate costs.",
    category: "data_measurement",
    subKey: "metrics_foundation",
    horizon: "365",
    phaseDays: 365,
    impact: 4,
    effort: 4,
    maxScore: 100,
    depsJson: deps(["data_measurement_metrics_foundation_90_metric_governance"]),
  },
  {
    code: "data_measurement_metrics_foundation_365_predictive_alerting",
    title: "Add predictive alerting for KPI risk",
    description:
      "Add simple risk thresholds and alerts (trend breaks, anomaly detection). Route alerts to owners with defined response playbooks.",
    category: "data_measurement",
    subKey: "metrics_foundation",
    horizon: "365",
    phaseDays: 365,
    impact: 4,
    effort: 4,
    maxScore: 100,
    depsJson: deps(["data_measurement_metrics_foundation_90_data_quality_monitoring"]),
  },

  // =====================================================================
  // tooling_systems / system_of_record
  // Route keys: integration_level (none|point_to_point|platform)
  // =====================================================================

  // -------------------------
  // 30-day foundations
  // -------------------------
  {
    code: "tooling_systems_system_of_record_30_identify_systems_of_record",
    title: "Identify systems of record",
    description:
      "Identify systems-of-record for key data (clients, work, docs, metrics). Document what each system owns and what it does not own.",
    category: "tooling_systems",
    subKey: "system_of_record",
    horizon: "30",
    phaseDays: 30,
    impact: 5,
    effort: 2,
    maxScore: 60,
  },
  {
    code: "tooling_systems_system_of_record_30_define_data_ownership",
    title: "Define data ownership and stewardship",
    description:
      "Define owners for key datasets and tools. Owners maintain permissions, structure, hygiene, and change control.",
    category: "tooling_systems",
    subKey: "system_of_record",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 70,
    depsJson: deps(["tooling_systems_system_of_record_30_identify_systems_of_record"]),
    priorityBoost: 1.3,
  },
  {
    code: "tooling_systems_system_of_record_30_reduce_duplicate_entry_hotspots",
    title: "Reduce duplicate entry hotspots",
    description:
      "Identify the top 3 duplication hotspots (same data in multiple tools) and eliminate them with standardization or automation.",
    category: "tooling_systems",
    subKey: "system_of_record",
    horizon: "30",
    phaseDays: 30,
    impact: 5,
    effort: 3,
    maxScore: 70,
    priorityBoost: 1.2,
  },
  {
    code: "tooling_systems_system_of_record_30_permissions_baseline",
    title: "Establish permissions baseline",
    description:
      "Audit who has access to core systems. Remove broad access where unnecessary and define roles for new access requests.",
    category: "tooling_systems",
    subKey: "system_of_record",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 3,
    maxScore: 75,
    priorityBoost: 1.3,
  },
  {
    code: "tooling_systems_system_of_record_30_work_tool_rationalization_list",
    title: "Create a tool rationalization list",
    description:
      "List tools by function and identify overlaps. Decide which tool is authoritative per function (don’t try to fix everything at once).",
    category: "tooling_systems",
    subKey: "system_of_record",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 75,
  },

  // 30-day variants: integration_level
  {
    code: "tooling_systems_system_of_record_30_integration_none_quick_wins",
    title: "Identify integration quick wins",
    description:
      "If integrations are none, identify 3 quick-win automations (forms → tracker, CRM → task creation, document templates). Start with one.",
    category: "tooling_systems",
    subKey: "system_of_record",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 85,
    routeConditionsJson: rc({ integration_level: "none" }),
  },
  {
    code: "tooling_systems_system_of_record_30_integration_platform_standards",
    title: "Set integration platform standards",
    description:
      "If using an integration platform, define standards: naming, logging, retries, owners, and change control. Prevent brittle automation sprawl.",
    category: "tooling_systems",
    subKey: "system_of_record",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 3,
    maxScore: 90,
    routeConditionsJson: rc({ integration_level: "platform" }),
  },

  // -------------------------
  // 90-day operationalization
  // -------------------------
  {
    code: "tooling_systems_system_of_record_90_define_integration_plan",
    title: "Define an integration plan",
    description:
      "Identify highest ROI integrations. Define data owners, mappings, failure handling, and minimal automation standards.",
    category: "tooling_systems",
    subKey: "system_of_record",
    horizon: "90",
    phaseDays: 90,
    impact: 5,
    effort: 3,
    maxScore: 85,
    depsJson: deps(["tooling_systems_system_of_record_30_identify_systems_of_record"]),
  },
  {
    code: "tooling_systems_system_of_record_90_system_hygiene_playbooks",
    title: "Create system hygiene playbooks",
    description:
      "Define how records are created/updated, required fields, and cleanup routines. Add monthly hygiene checks for core systems.",
    category: "tooling_systems",
    subKey: "system_of_record",
    horizon: "90",
    phaseDays: 90,
    impact: 4,
    effort: 3,
    maxScore: 85,
    depsJson: deps(["tooling_systems_system_of_record_30_define_data_ownership"]),
  },
  {
    code: "tooling_systems_system_of_record_90_reduce_tool_sprawl",
    title: "Reduce tool sprawl in one function",
    description:
      "Pick one function (project tracking/docs/CRM) and consolidate to a primary tool. Define migration rules and stop creating new data in the wrong place.",
    category: "tooling_systems",
    subKey: "system_of_record",
    horizon: "90",
    phaseDays: 90,
    impact: 4,
    effort: 4,
    maxScore: 90,
    depsJson: deps(["tooling_systems_system_of_record_30_work_tool_rationalization_list"]),
  },
  {
    code: "tooling_systems_system_of_record_90_permissions_roles",
    title: "Implement role-based permissions",
    description:
      "Define roles per system and implement least-privilege access. Document how access is granted and revoked.",
    category: "tooling_systems",
    subKey: "system_of_record",
    horizon: "90",
    phaseDays: 90,
    impact: 4,
    effort: 4,
    maxScore: 90,
    depsJson: deps(["tooling_systems_system_of_record_30_permissions_baseline"]),
    priorityBoost: 1.3,
  },

  // -------------------------
  // 365-day optimization
  // -------------------------
  {
    code: "tooling_systems_system_of_record_365_system_governance_and_scaling",
    title: "System governance and scaling",
    description:
      "Implement governance: owners, change control, permissions review, training, and standards. Reduce drift as the org scales.",
    category: "tooling_systems",
    subKey: "system_of_record",
    horizon: "365",
    phaseDays: 365,
    impact: 4,
    effort: 4,
    maxScore: 100,
    depsJson: deps([
      "tooling_systems_system_of_record_90_system_hygiene_playbooks",
      "tooling_systems_system_of_record_90_permissions_roles",
    ]),
  },
  {
    code: "tooling_systems_system_of_record_365_integration_reliability",
    title: "Improve integration reliability",
    description:
      "Add monitoring, alerting, and ownership for critical automations. Reduce silent failures and manual fallbacks.",
    category: "tooling_systems",
    subKey: "system_of_record",
    horizon: "365",
    phaseDays: 365,
    impact: 4,
    effort: 4,
    maxScore: 100,
    depsJson: deps(["tooling_systems_system_of_record_90_define_integration_plan"]),
  },

  // =====================================================================
  // people_change / ownership_accountability
  // Route keys: team_structure (unknown|functional|pods|matrix)
  // =====================================================================

  // -------------------------
  // 30-day foundations
  // -------------------------
  {
    code: "people_change_ownership_accountability_30_assign_outcome_owners",
    title: "Assign outcome owners",
    description:
      "Assign owners for key outcomes (not just tasks). Define decision rights and success metrics for each outcome.",
    category: "people_change",
    subKey: "ownership_accountability",
    horizon: "30",
    phaseDays: 30,
    impact: 5,
    effort: 2,
    maxScore: 60,
  },
  {
    code: "people_change_ownership_accountability_30_define_decision_rights",
    title: "Define decision rights",
    description:
      "Define who decides what (priorities, process changes, tool changes). Reduce slow decisions and repeated debate cycles.",
    category: "people_change",
    subKey: "ownership_accountability",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 70,
    priorityBoost: 1.5,
  },
  {
    code: "people_change_ownership_accountability_30_commitment_tracking",
    title: "Start commitment tracking",
    description:
      "Track commitments with owners, due dates, and outcomes. Review weekly. Stop work from disappearing into verbal agreements.",
    category: "people_change",
    subKey: "ownership_accountability",
    horizon: "30",
    phaseDays: 30,
    impact: 5,
    effort: 2,
    maxScore: 70,
    priorityBoost: 1.2,
  },
  {
    code: "people_change_ownership_accountability_30_accountability_mechanisms",
    title: "Define accountability mechanisms",
    description:
      "Define how accountability works: weekly review, escalation, and clear consequences for missed commitments (support, reprioritize, or stop).",
    category: "people_change",
    subKey: "ownership_accountability",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 75,
    depsJson: deps(["people_change_ownership_accountability_30_commitment_tracking"]),
  },
  {
    code: "people_change_ownership_accountability_30_owner_enablement",
    title: "Enable owners with authority and resources",
    description:
      "Make sure owners have time, authority, and support to execute. Remove blockers that make ownership symbolic.",
    category: "people_change",
    subKey: "ownership_accountability",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 75,
    depsJson: deps(["people_change_ownership_accountability_30_assign_outcome_owners"]),
  },

  // 30-day variants: team_structure
  {
    code: "people_change_ownership_accountability_30_matrix_clarity",
    title: "Clarify ownership in a matrixed org",
    description:
      "If matrixed, define primary owner per outcome and explicit escalation paths. Reduce “two bosses” ambiguity and stalled decisions.",
    category: "people_change",
    subKey: "ownership_accountability",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 3,
    maxScore: 85,
    routeConditionsJson: rc({ team_structure: "matrix" }),
  },
  {
    code: "people_change_ownership_accountability_30_pods_operating_rules",
    title: "Define pod operating rules",
    description:
      "If working in pods/squads, define how pods accept work, set priorities, and report outcomes. Prevent cross-pod confusion and duplicated effort.",
    category: "people_change",
    subKey: "ownership_accountability",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 3,
    maxScore: 85,
    routeConditionsJson: rc({ team_structure: "pods" }),
  },

  // -------------------------
  // 90-day operationalization
  // -------------------------
  {
    code: "people_change_ownership_accountability_90_commitment_review_cadence",
    title: "Implement commitment & results cadence",
    description:
      "Set a cadence to review commitments and results. Track actions, owners, due dates, and outcomes. Close the loop on delivery.",
    category: "people_change",
    subKey: "ownership_accountability",
    horizon: "90",
    phaseDays: 90,
    impact: 5,
    effort: 3,
    maxScore: 85,
    depsJson: deps(["people_change_ownership_accountability_30_commitment_tracking"]),
  },
  {
    code: "people_change_ownership_accountability_90_scorecards",
    title: "Create scorecards for key owners",
    description:
      "Create simple scorecards for key owners: targets, current performance, and improvement actions. Make outcomes visible and measurable.",
    category: "people_change",
    subKey: "ownership_accountability",
    horizon: "90",
    phaseDays: 90,
    impact: 4,
    effort: 3,
    maxScore: 90,
    depsJson: deps(["people_change_ownership_accountability_30_assign_outcome_owners"]),
    priorityBoost: 1.2,
  },
  {
    code: "people_change_ownership_accountability_90_escalation_and_unblocking",
    title: "Build an escalation + unblocking routine",
    description:
      "Implement a standard routine for escalations: what qualifies, who resolves, expected time, and how decisions are recorded.",
    category: "people_change",
    subKey: "ownership_accountability",
    horizon: "90",
    phaseDays: 90,
    impact: 4,
    effort: 3,
    maxScore: 90,
    depsJson: deps(["people_change_ownership_accountability_30_define_decision_rights"]),
    priorityBoost: 1.3,
  },
  {
    code: "people_change_ownership_accountability_90_training_for_process_changes",
    title: "Create training for process/tool changes",
    description:
      "Create lightweight training and rollout playbooks for process/tool changes. Reduce change fatigue and inconsistent adoption.",
    category: "people_change",
    subKey: "ownership_accountability",
    horizon: "90",
    phaseDays: 90,
    impact: 3,
    effort: 3,
    maxScore: 90,
    priorityBoost: 1.2,
  },

  // -------------------------
  // 365-day optimization
  // -------------------------
  {
    code: "people_change_ownership_accountability_365_accountability_system",
    title: "Build an accountability system",
    description:
      "Formalize OKRs/scorecards and operating rhythms. Make ownership, outcomes, and follow-through measurable and consistent.",
    category: "people_change",
    subKey: "ownership_accountability",
    horizon: "365",
    phaseDays: 365,
    impact: 5,
    effort: 4,
    maxScore: 100,
    depsJson: deps([
      "people_change_ownership_accountability_90_commitment_review_cadence",
      "people_change_ownership_accountability_90_scorecards",
    ]),
  },
  {
    code: "people_change_ownership_accountability_365_leadership_operating_model",
    title: "Create a leadership operating model",
    description:
      "Document leadership cadences (weekly/monthly), decision rights, escalation paths, and how priorities are set. Reduce chaos as you scale.",
    category: "people_change",
    subKey: "ownership_accountability",
    horizon: "365",
    phaseDays: 365,
    impact: 4,
    effort: 4,
    maxScore: 100,
    depsJson: deps(["people_change_ownership_accountability_365_accountability_system"]),
  },

  // =====================================================================
  // risk_trust / access_controls
  // Route keys: compliance_requirements (light|moderate|required)
  // =====================================================================

  // -------------------------
  // 30-day foundations
  // -------------------------
  {
    code: "risk_trust_access_controls_30_enforce_mfa",
    title: "Enforce MFA for critical systems",
    description:
      "Enforce MFA on email, identity provider, and core systems. Reduce account takeover risk immediately.",
    category: "risk_trust",
    subKey: "access_controls",
    horizon: "30",
    phaseDays: 30,
    impact: 5,
    effort: 2,
    maxScore: 70,
    contextThresholds: cth([{ key: "risk_sensitivity", value: "high", maxScore: 90 }]),
  },
  {
    code: "risk_trust_access_controls_30_define_access_roles",
    title: "Define access roles and least privilege",
    description:
      "Define role-based access for key systems. Remove shared credentials and reduce excessive permissions.",
    category: "risk_trust",
    subKey: "access_controls",
    horizon: "30",
    phaseDays: 30,
    impact: 5,
    effort: 3,
    maxScore: 75,
    priorityBoost: 1.5,
  },
  {
    code: "risk_trust_access_controls_30_access_inventory",
    title: "Create an access inventory",
    description:
      "List critical systems and who has access. Identify admin accounts, shared accounts, and stale access. Establish a cleanup backlog.",
    category: "risk_trust",
    subKey: "access_controls",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 3,
    maxScore: 80,
  },
  {
    code: "risk_trust_access_controls_30_offboarding_minimum",
    title: "Implement minimum offboarding steps",
    description:
      "Create a minimum offboarding checklist: revoke access, rotate credentials, transfer ownership, and verify completion.",
    category: "risk_trust",
    subKey: "access_controls",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 80,
  },
  {
    code: "risk_trust_access_controls_30_password_manager_and_sharing",
    title: "Adopt a password manager and stop unsafe sharing",
    description:
      "Adopt a password manager, remove credentials from docs, and stop sending passwords over email/chat. Use shared vaults for teams.",
    category: "risk_trust",
    subKey: "access_controls",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 85,
  },

  // 30-day variants: compliance_requirements
  {
    code: "risk_trust_access_controls_30_compliance_required_baseline_controls",
    title: "Implement baseline controls for audited environments",
    description:
      "If compliance is required, implement baseline controls: MFA, least privilege, audit logs (where possible), and documented offboarding.",
    category: "risk_trust",
    subKey: "access_controls",
    horizon: "30",
    phaseDays: 30,
    impact: 5,
    effort: 3,
    maxScore: 90,
    routeConditionsJson: rc({ compliance_requirements: "required" }),
    priorityBoost: 1.5,
  },
  {
    code: "risk_trust_access_controls_30_compliance_light_quick_hardening",
    title: "Quick hardening for light compliance needs",
    description:
      "If compliance needs are light, harden the top risk areas: MFA, admin access reduction, and offboarding checklist enforcement.",
    category: "risk_trust",
    subKey: "access_controls",
    horizon: "30",
    phaseDays: 30,
    impact: 4,
    effort: 2,
    maxScore: 85,
    routeConditionsJson: rc({ compliance_requirements: "light" }),
  },

  // -------------------------
  // 90-day operationalization
  // -------------------------
  {
    code: "risk_trust_access_controls_90_offboarding_checklist",
    title: "Implement a consistent offboarding checklist",
    description:
      "Implement a consistent offboarding checklist: revoke access, transfer ownership, archive credentials, verify completion. Make it mandatory.",
    category: "risk_trust",
    subKey: "access_controls",
    horizon: "90",
    phaseDays: 90,
    impact: 5,
    effort: 3,
    maxScore: 90,
    depsJson: deps(["risk_trust_access_controls_30_offboarding_minimum"]),
  },
  {
    code: "risk_trust_access_controls_90_admin_access_reduction",
    title: "Reduce admin access footprint",
    description:
      "Reduce number of admins, introduce break-glass accounts, and require approval for privilege escalation. Document exceptions.",
    category: "risk_trust",
    subKey: "access_controls",
    horizon: "90",
    phaseDays: 90,
    impact: 4,
    effort: 4,
    maxScore: 90,
    depsJson: deps(["risk_trust_access_controls_30_access_inventory"]),
    priorityBoost: 1.3,
  },
  {
    code: "risk_trust_access_controls_90_access_request_workflow",
    title: "Create an access request workflow",
    description:
      "Create a standard workflow for granting access: request, approval, role assignment, and automatic review dates.",
    category: "risk_trust",
    subKey: "access_controls",
    horizon: "90",
    phaseDays: 90,
    impact: 4,
    effort: 3,
    maxScore: 95,
    depsJson: deps(["risk_trust_access_controls_30_define_access_roles"]),
  },
  {
    code: "risk_trust_access_controls_90_security_baseline_policies",
    title: "Create minimum security baseline policies",
    description:
      "Define minimum policies: MFA requirement, password manager requirement, offboarding steps, and how secrets are stored.",
    category: "risk_trust",
    subKey: "access_controls",
    horizon: "90",
    phaseDays: 90,
    impact: 3,
    effort: 3,
    maxScore: 95,
    depsJson: deps(["risk_trust_access_controls_30_password_manager_and_sharing"]),
  },

  // -------------------------
  // 365-day optimization
  // -------------------------
  {
    code: "risk_trust_access_controls_365_access_reviews_and_audit",
    title: "Access reviews and audit cadence",
    description:
      "Run quarterly access reviews. Audit critical permissions and high-risk accounts. Keep exposure low as you scale.",
    category: "risk_trust",
    subKey: "access_controls",
    horizon: "365",
    phaseDays: 365,
    impact: 4,
    effort: 4,
    maxScore: 100,
    depsJson: deps([
      "risk_trust_access_controls_90_admin_access_reduction",
      "risk_trust_access_controls_90_access_request_workflow",
    ]),
  },
  {
    code: "risk_trust_access_controls_365_security_training_and_phishing",
    title: "Security training and phishing resistance",
    description:
      "Implement annual security training and lightweight phishing resilience practices. Reduce credential compromise and risky behavior.",
    category: "risk_trust",
    subKey: "access_controls",
    horizon: "365",
    phaseDays: 365,
    impact: 3,
    effort: 3,
    maxScore: 100,
    depsJson: deps(["risk_trust_access_controls_90_security_baseline_policies"]),
  },
];
