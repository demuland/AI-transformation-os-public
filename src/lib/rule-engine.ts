// src/lib/rule-engine.ts

export type Horizon = "30" | "90" | "365";

export type Why =
  | {
      type: "threshold";
      subKey?: string | null;
      category: string;
      score: number;
      minScore?: number | null;
      maxScore?: number | null;
    }
  | { type: "route"; subKey: string; key: string; value: string }
  | { type: "dependency"; requires: string[] }
  | { type: "suppressed"; by: string; reason?: string }
  | { type: "cap"; reason: string };

export type SubContext = {
  // 0..100 score for the subKey
  score0to100: number;
  // route answers for that subKey
  routes: Record<string, string>;
};

export type EngineContext = {
  // e.g. workflows_processes -> 0..100
  categoryScoreMap: Record<string, number>;
  // e.g. process_inventory -> { score0to100, routes }
  subContext: Record<string, SubContext>;
};

export type RawIntervention = {
  id?: string;
  code: string;
  title: string;
  description?: string | null;
  category: string; // sectionKey-ish (e.g. workflows_processes)
  subKey?: string | null; // optional but recommended
  horizon: string; // "30" | "90" | "365"
  impact?: number | null;
  effort?: number | null;
  phaseDays?: number | null;

  minScore?: number | null;
  maxScore?: number | null;

  // IMPORTANT: stored as string JSON in DB (committed contract)
  routeConditionsJson?: string | null;

  // optional JSON string fields if you add them later (safe to ignore now)
  depsJson?: string | null; // { requires?: string[], suppress?: string[] }
  suppressIfJson?: string | null; // { any?: string[], all?: string[] } (codes)

  // urgency sort multiplier — applied unconditionally when item is evaluated
  priorityBoost?: number | null;

  // conditional score threshold overrides: JSON Array<{key,value,maxScore?,minScore?}>
  // when routes[key] === value, override base maxScore/minScore with these values
  contextThresholds?: string | null;
};

export type SelectedIntervention = RawIntervention & {
  horizon: Horizon;
  why: Why[];
};

export type EngineOptions = {
  horizons?: Horizon[]; // default ["30","90","365"]
  // cap count per subKey per horizon to prevent spam
  capPerSubKeyPerHorizon?: number; // default 4
  // include baseline items even if routeConditionsJson doesn't match? (usually false)
  includeIfNoRouteConditions?: boolean; // default true
};

function asHorizon(h: any): Horizon {
  const v = String(h ?? "30");
  if (v === "30" || v === "90" || v === "365") return v;
  return "30";
}

function safeJsonParse<T = any>(raw: any): T | null {
  if (!raw) return null;
  try {
    if (typeof raw === "string") return JSON.parse(raw) as T;
    return raw as T;
  } catch {
    return null;
  }
}

/**
 * routeConditionsJson contract:
 * - stored as JSON string like {"route_key":"value","another":"value2"}
 * - matches if ALL keys match exactly
 */
export function matchesRouteConditions(routeConditionsJson: string | null | undefined, routes: Record<string, string>): boolean {
  if (!routeConditionsJson) return true;
  const cond = safeJsonParse<Record<string, string>>(routeConditionsJson);
  if (!cond) return false;
  for (const k of Object.keys(cond)) {
    if (routes[k] !== cond[k]) return false;
  }
  return true;
}

function withinThreshold(score: number, minScore?: number | null, maxScore?: number | null): boolean {
  if (minScore != null && score < Number(minScore)) return false;
  if (maxScore != null && score > Number(maxScore)) return false;
  return true;
}

function stableHorizonOrder(h: Horizon) {
  return h === "30" ? 0 : h === "90" ? 1 : 2;
}

/**
 * Deterministic sort:
 * 1) horizon
 * 2) impact desc (null => 0)
 * 3) effort asc (null => large)
 * 4) code asc
 */
function sortCandidates(a: RawIntervention, b: RawIntervention) {
  const ha = stableHorizonOrder(asHorizon(a.horizon));
  const hb = stableHorizonOrder(asHorizon(b.horizon));
  if (ha !== hb) return ha - hb;

  const ia = Number(a.impact ?? 0);
  const ib = Number(b.impact ?? 0);
  if (ia !== ib) return ib - ia;

  const ea = a.effort == null ? 9999 : Number(a.effort);
  const eb = b.effort == null ? 9999 : Number(b.effort);
  if (ea !== eb) return ea - eb;

  return String(a.code ?? "").localeCompare(String(b.code ?? ""));
}

function extractDeps(it: RawIntervention): { requires: string[]; suppress: string[] } {
  const out = { requires: [] as string[], suppress: [] as string[] };

  const deps = safeJsonParse<any>(it.depsJson);
  if (deps) {
    if (Array.isArray(deps.requires)) out.requires = deps.requires.map(String);
    if (Array.isArray(deps.suppress)) out.suppress = deps.suppress.map(String);
  }

  const sup = safeJsonParse<any>(it.suppressIfJson);
  // supports:
  // - { any: ["codeA","codeB"] } => suppress if ANY of those are selected
  // - { all: ["codeA","codeB"] } => suppress if ALL of those are selected
  if (sup) {
    // we store this in suppress list as a special marker; evaluator handles it below
    // (kept simple; you can expand later)
  }

  return out;
}

function computeNeedScore(categoryScore: number, impact: number) {
  // your old style: higher impact + lower score => more urgent
  return impact * (100 - categoryScore);
}

export function evaluateInterventions(
  interventions: RawIntervention[],
  ctx: EngineContext,
  options: EngineOptions = {}
): { selected: SelectedIntervention[]; whyByCode: Record<string, Why[]> } {
  const horizons = options.horizons ?? (["30", "90", "365"] as Horizon[]);
  const capPer = Number(options.capPerSubKeyPerHorizon ?? 4);
  const includeIfNoRouteConditions = options.includeIfNoRouteConditions ?? true;

  const whyByCode: Record<string, Why[]> = {};
  const selectedCodes = new Set<string>();

  // 1) Filter per horizon + threshold + route
  const candidates: RawIntervention[] = [];

  for (const it of interventions) {
    const h = asHorizon(it.horizon);
    if (!horizons.includes(h)) continue;

    const category = String(it.category ?? "").trim();
    const subKey = it.subKey ? String(it.subKey).trim() : null;

    const categoryScore = Number(ctx.categoryScoreMap[category] ?? 0);
    const subScore = subKey ? Number(ctx.subContext[subKey]?.score0to100 ?? categoryScore) : categoryScore;
    const routes = subKey ? (ctx.subContext[subKey]?.routes ?? {}) : {};

    // Threshold gate — apply contextThresholds overrides first
    let effectiveMin = it.minScore ?? null;
    let effectiveMax = it.maxScore ?? null;

    const ctxTh = safeJsonParse<
      Array<{ key: string; value: string; maxScore?: number; minScore?: number }>
    >(it.contextThresholds ?? null);
    if (ctxTh) {
      for (const ct of ctxTh) {
        if (routes[ct.key] === ct.value) {
          if (ct.maxScore != null) effectiveMax = ct.maxScore;
          if (ct.minScore != null) effectiveMin = ct.minScore;
          break;
        }
      }
    }

    if (!withinThreshold(subScore, effectiveMin, effectiveMax)) continue;

    // Route gate
    const hasRouteConditions = !!String(it.routeConditionsJson ?? "").trim();
    const routeOk = matchesRouteConditions(it.routeConditionsJson ?? null, routes);

    if (hasRouteConditions && !routeOk) continue;
    if (!hasRouteConditions && !includeIfNoRouteConditions) continue;

    // Collect "why" for this candidate (threshold + route keys)
    const why: Why[] = [];
    why.push({
      type: "threshold",
      subKey,
      category,
      score: subScore,
      minScore: effectiveMin,
      maxScore: effectiveMax,
    });

    if (hasRouteConditions && routeOk) {
      const cond = safeJsonParse<Record<string, string>>(it.routeConditionsJson);
      if (cond && subKey) {
        for (const k of Object.keys(cond)) {
          why.push({ type: "route", subKey, key: k, value: String(cond[k]) });
        }
      }
    }

    whyByCode[it.code] = why;
    candidates.push(it);
  }

  // 2) Sort deterministically but with urgency baked in (impact*(100-score))
  // We'll stable-sort: primary by horizon, then by blocker urgency, then fallback sortCandidates.
  const sorted = [...candidates].sort((a, b) => {
    const ha = stableHorizonOrder(asHorizon(a.horizon));
    const hb = stableHorizonOrder(asHorizon(b.horizon));
    if (ha !== hb) return ha - hb;

    const ca = String(a.category ?? "");
    const cb = String(b.category ?? "");

    const catScoreA = Number(ctx.categoryScoreMap[ca] ?? 0);
    const catScoreB = Number(ctx.categoryScoreMap[cb] ?? 0);

    const needA = computeNeedScore(catScoreA, Number(a.impact ?? 0)) * Number(a.priorityBoost ?? 1.0);
    const needB = computeNeedScore(catScoreB, Number(b.impact ?? 0)) * Number(b.priorityBoost ?? 1.0);
    if (needA !== needB) return needB - needA;

    return sortCandidates(a, b);
  });

  // 3) Cap per (subKey, horizon) + enforce deps (topological-ish pass)
  const capCount: Record<string, number> = {}; // key = `${subKey}::${horizon}`
  const remaining = [...sorted];
  const out: SelectedIntervention[] = [];

  // Try multiple passes so deps can unlock later without needing recursion
  const maxPasses = 12;

  for (let pass = 0; pass < maxPasses && remaining.length; pass++) {
    let progressed = false;

    for (let i = 0; i < remaining.length; i++) {
      const it = remaining[i];
      const code = String(it.code ?? "").trim();
      if (!code) {
        remaining.splice(i, 1);
        i--;
        continue;
      }

      const h = asHorizon(it.horizon);
      const subKey = it.subKey ? String(it.subKey).trim() : "general";
      const capKey = `${subKey}::${h}`;

      // Cap check
      const used = capCount[capKey] ?? 0;
      if (used >= capPer) {
        // keep a "cap" why reason (useful for debugging)
        whyByCode[code] = [...(whyByCode[code] ?? []), { type: "cap", reason: `capPerSubKeyPerHorizon(${capPer}) hit for ${capKey}` }];
        remaining.splice(i, 1);
        i--;
        progressed = true;
        continue;
      }

      // Deps
      const deps = extractDeps(it);
      const requires = deps.requires ?? [];
      const missing = requires.filter((r) => !selectedCodes.has(String(r)));

      if (missing.length) {
        // Keep it in pool for later passes
        whyByCode[code] = [...(whyByCode[code] ?? []), { type: "dependency", requires: requires.map(String) }];
        continue;
      }

      // Suppress (simple: if depsJson.suppress includes any selected code, suppress this item)
      const suppress = deps.suppress ?? [];
      const hit = suppress.find((s) => selectedCodes.has(String(s)));
      if (hit) {
        whyByCode[code] = [...(whyByCode[code] ?? []), { type: "suppressed", by: String(hit) }];
        remaining.splice(i, 1);
        i--;
        progressed = true;
        continue;
      }

      // Accept
      selectedCodes.add(code);
      capCount[capKey] = used + 1;

      out.push({
        ...(it as any),
        horizon: h,
        why: whyByCode[code] ?? [],
      });

      remaining.splice(i, 1);
      i--;
      progressed = true;
    }

    if (!progressed) break;
  }

  // Any leftovers just get dropped (they either had unmet deps or were blocked forever)
  return { selected: out, whyByCode };
}
