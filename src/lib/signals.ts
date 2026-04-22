// src/lib/signals.ts
//
// Deterministic signal derivation for the roadmap rule engine.
// This file is intentionally generic and driven by the taxonomy registry.
//
// It derives 4 families of signals:
//
// 1) score.{sectionKey}.{subKey}       -> 0..100
// 2) maturity.{sectionKey}.{subKey}    -> 0..3   (0 = missing/unknown)
// 3) route.{sectionKey}.{subKey}.{rk}  -> enum   (from route questions)
// 4) context.{sectionKey}.{subKey}.{nk}-> enum   (ONLY from structured note prompts)
//
// Freeform notes are NOT used to derive deterministic context signals in MVP.
// They are stored and later used only for AI enrichment/suggestions.

import { TAXONOMY, routeSignalKey, contextSignalKey } from "@/content/taxonomyRegistry";

export type ScoreSignalKey = `score.${string}.${string}`;
export type MaturitySignalKey = `maturity.${string}.${string}`;
export type RouteSignalKey = `route.${string}.${string}.${string}`;
export type ContextSignalKey = `context.${string}.${string}.${string}`;

export type SignalMap = Record<
  ScoreSignalKey | MaturitySignalKey | RouteSignalKey | ContextSignalKey,
  number | string
>;

export type SubKeyRef = { sectionKey: string; subKey: string };

export type MaturityThresholds = {
  // inclusive bounds are handled by comparisons below
  lowMax: number; // 0..lowMax => maturity 1
  mediumMax: number; // (lowMax+1)..mediumMax => maturity 2
  // mediumMax+1..100 => maturity 3
};

export const DEFAULT_THRESHOLDS: MaturityThresholds = {
  lowMax: 24,
  mediumMax: 59,
};

export function scoreKey(sectionKey: string, subKey: string): ScoreSignalKey {
  return `score.${sectionKey}.${subKey}`;
}

export function maturityKey(sectionKey: string, subKey: string): MaturitySignalKey {
  return `maturity.${sectionKey}.${subKey}`;
}

export function clampScore(v: any): number {
  const n = typeof v === "number" ? v : Number(v);
  if (!Number.isFinite(n)) return 0;
  if (n < 0) return 0;
  if (n > 100) return 100;
  return Math.round(n);
}

// maturity: 0=unknown/missing, 1=low, 2=medium, 3=high
export function deriveMaturityFromScore(
  score: number,
  thresholds: MaturityThresholds = DEFAULT_THRESHOLDS
): 0 | 1 | 2 | 3 {
  // If score is 0 because unanswered/unknown, caller should decide whether 0 means unknown.
  // We treat "missing" separately in deriveSignals() using `hasScore`.
  if (score <= thresholds.lowMax) return 1;
  if (score <= thresholds.mediumMax) return 2;
  return 3;
}

export type DeriveSignalsInput = {
  // Scores per subKey (0..100). If a subKey has no score available, omit it.
  // This is typically produced by your scoring pipeline from audit answers.
  scores: Partial<Record<string, number>>; // key: `${sectionKey}.${subKey}`

  // Route answers per subKey routeKey
  // key: `route.${sectionKey}.${subKey}.${routeKey}` OR `${sectionKey}.${subKey}.${routeKey}` (both accepted)
  routes?: Record<string, string | undefined | null>;

  // Structured notes (only select / multi_select from taxonomy, NOT freeform)
  // key: `context.${sectionKey}.${subKey}.${noteKey}` OR `${sectionKey}.${subKey}.${noteKey}`
  context?: Record<string, string | string[] | undefined | null>;

  // Optional: override maturity thresholds globally (can later be per-subKey if needed)
  thresholds?: MaturityThresholds;
};

function normalizeLookupKeyMaybePrefixed(
  rawKey: string,
  expectedPrefix: "route" | "context"
): { sectionKey: string; subKey: string; localKey: string } | null {
  // Accept:
  // - route.section.sub.routeKey
  // - context.section.sub.noteKey
  // - section.sub.routeKey (prefix omitted)
  const parts = rawKey.split(".");
  if (parts.length === 4 && parts[0] === expectedPrefix) {
    return { sectionKey: parts[1], subKey: parts[2], localKey: parts[3] };
  }
  if (parts.length === 3) {
    return { sectionKey: parts[0], subKey: parts[1], localKey: parts[2] };
  }
  return null;
}

function findSubKeyDef(sectionKey: string, subKey: string) {
  const sec = TAXONOMY.sections.find((s) => s.sectionKey === sectionKey);
  if (!sec) return null;
  const sk = sec.subKeys.find((x) => x.subKey === subKey);
  return sk ?? null;
}

function validateRouteValue(
  sectionKey: string,
  subKey: string,
  routeKeyLocal: string,
  value: string
): string {
  const def = findSubKeyDef(sectionKey, subKey);
  if (!def) return value;

  const rk = def.routeKeys.find((r) => r.key === routeKeyLocal);
  if (!rk) return value;

  const allowed = new Set(rk.values.map((v) => v.value));
  if (allowed.has(value)) return value;

  // If invalid, fall back to default
  return rk.defaultValue;
}

function validateContextValue(
  sectionKey: string,
  subKey: string,
  noteKeyLocal: string,
  value: string
): string | null {
  const def = findSubKeyDef(sectionKey, subKey);
  if (!def) return value;

  const nk = def.notePrompts.find((n) => n.key === noteKeyLocal);
  if (!nk) return value;

  // Only deterministic prompts should produce context signals in MVP
  if (!nk.deterministic) return null;

  if (nk.type === "select") {
    const allowed = new Set((nk.options ?? []).map((o) => o.value));
    if (allowed.size === 0) return value; // if no options, accept as-is
    return allowed.has(value) ? value : null;
  }

  // For MVP, treat multi_select as non-deterministic unless you want to encode it.
  // You can later encode as a set of boolean flags.
  if (nk.type === "multi_select") return null;

  // short_text is never deterministic in MVP
  return null;
}

export function deriveSignals(input: DeriveSignalsInput): {
  signals: SignalMap;
  debug: {
    missingScores: SubKeyRef[];
    invalidRoutes: { key: string; value: any; used: string }[];
    ignoredContext: { key: string; reason: string }[];
  };
} {
  const thresholds = input.thresholds ?? DEFAULT_THRESHOLDS;

  const signals: SignalMap = {};
  const debug = {
    missingScores: [] as SubKeyRef[],
    invalidRoutes: [] as { key: string; value: any; used: string }[],
    ignoredContext: [] as { key: string; reason: string }[],
  };

  // 1) Scores + maturity per subKey in taxonomy
  for (const section of TAXONOMY.sections) {
    for (const sk of section.subKeys) {
      const composite = `${section.sectionKey}.${sk.subKey}`;
      const rawScore = input.scores?.[composite];

      const hasScore = rawScore !== undefined && rawScore !== null && Number.isFinite(Number(rawScore));
      const score = hasScore ? clampScore(rawScore) : 0;

      (signals as any)[scoreKey(section.sectionKey, sk.subKey)] = score;

      // maturity 0 if missing; else derived 1..3
      const maturity: 0 | 1 | 2 | 3 = hasScore
        ? deriveMaturityFromScore(score, thresholds)
        : 0;

      (signals as any)[maturityKey(section.sectionKey, sk.subKey)] = maturity;

      if (!hasScore) debug.missingScores.push({ sectionKey: section.sectionKey, subKey: sk.subKey });
    }
  }

  // 2) Route signals
  const routes = input.routes ?? {};
  for (const [rawKey, rawVal] of Object.entries(routes)) {
    const parsed = normalizeLookupKeyMaybePrefixed(rawKey, "route");
    if (!parsed) continue;

    const { sectionKey, subKey, localKey } = parsed;
    const def = findSubKeyDef(sectionKey, subKey);
    if (!def) continue;

    const rk = def.routeKeys.find((r) => r.key === localKey);
    if (!rk) continue;

    const valStr = String(rawVal ?? "").trim();
    const used = validateRouteValue(sectionKey, subKey, localKey, valStr || rk.defaultValue);

    if (used !== valStr && valStr !== "") {
      debug.invalidRoutes.push({ key: rawKey, value: rawVal, used });
    }

    (signals as any)[routeSignalKey(sectionKey, subKey, localKey)] = used;
  }

  // Also ensure every defined routeKey has a value (default if missing)
  for (const section of TAXONOMY.sections) {
    for (const sk of section.subKeys) {
      for (const rk of sk.routeKeys) {
        const full = routeSignalKey(section.sectionKey, sk.subKey, rk.key) as RouteSignalKey;
        if ((signals as any)[full] === undefined) {
          (signals as any)[full] = rk.defaultValue;
        }
      }
    }
  }

  // 3) Structured context signals (MVP-safe only)
  const ctx = input.context ?? {};
  for (const [rawKey, rawVal] of Object.entries(ctx)) {
    const parsed = normalizeLookupKeyMaybePrefixed(rawKey, "context");
    if (!parsed) continue;

    const { sectionKey, subKey, localKey } = parsed;
    const def = findSubKeyDef(sectionKey, subKey);
    if (!def) continue;

    const nk = def.notePrompts.find((n) => n.key === localKey);
    if (!nk) continue;

    if (!nk.deterministic) {
      debug.ignoredContext.push({ key: rawKey, reason: "non-deterministic note prompt (enrichment only)" });
      continue;
    }

    if (nk.type !== "select") {
      debug.ignoredContext.push({ key: rawKey, reason: `note prompt type '${nk.type}' not deterministic in MVP` });
      continue;
    }

    const valStr = String(rawVal ?? "").trim();
    const used = validateContextValue(sectionKey, subKey, localKey, valStr);

    if (!used) {
      debug.ignoredContext.push({ key: rawKey, reason: "invalid value or not allowed option" });
      continue;
    }

    (signals as any)[contextSignalKey(sectionKey, subKey, localKey)] = used;
  }

  // Ensure deterministic select prompts always have a value if desired (optional behavior).
  // For now we DO NOT force defaults for context signals. Missing = absent.

  return { signals, debug };
}

// Convenience: get all subKeys for loops
export function listSubKeys(): SubKeyRef[] {
  const out: SubKeyRef[] = [];
  for (const s of TAXONOMY.sections) {
    for (const sk of s.subKeys) out.push({ sectionKey: s.sectionKey, subKey: sk.subKey });
  }
  return out;
}
