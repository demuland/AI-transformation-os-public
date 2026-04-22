/**
 * Scoring is PURE.
 * No Prisma, no routing, no intervention logic.
 *
 * Inputs:
 * - Template structure
 * - Parsed answers
 *
 * Outputs:
 * - Stable subKey scores (0–100)
 * - Stable section scores (0–100)
 * - Stable overall score (0–100)
 */

/* =========================
   Types
========================= */

export type TemplateQuestion = {
  id: string;
  weight: number;
  subKey: string;
};

export type TemplateSection = {
  id: string;
  sectionKey: string;
  weight: number;
  questions: TemplateQuestion[];
};

export type SubKeyScore = {
  sectionKey: string;
  subKey: string;
  score0to100: number;
};

export type SectionScore = {
  sectionKey: string;
  score0to100: number;
};

/* =========================
   Core helpers
========================= */

function scoreWeightedAverage(
  items: { weight: number; value: number }[],
  maxValue: number
): number {
  let wSum = 0;
  let vSum = 0;

  for (const { weight, value } of items) {
    wSum += weight;
    vSum += weight * value;
  }

  if (wSum === 0) return 0;
  return (vSum / wSum / maxValue) * 100;
}

/* =========================
   SubKey scoring (NEW)
========================= */

/**
 * Computes per-subKey scores (0–100).
 *
 * This is the PRIMARY scoring output for signals + rule engine.
 */
export function computeSubKeyScores(input: {
  sections: TemplateSection[];
  answers: Map<string, number>; // questionId -> 0..3
}): SubKeyScore[] {
  const buckets = new Map<string, { sectionKey: string; subKey: string; items: { weight: number; value: number }[] }>();

  for (const section of input.sections) {
    for (const q of section.questions) {
      const value = input.answers.get(q.id);
      if (value === undefined) continue;

      const bucketKey = `${section.sectionKey}::${q.subKey}`;

      if (!buckets.has(bucketKey)) {
        buckets.set(bucketKey, {
          sectionKey: section.sectionKey,
          subKey: q.subKey,
          items: [],
        });
      }

      buckets.get(bucketKey)!.items.push({
        weight: q.weight,
        value,
      });
    }
  }

  const out: SubKeyScore[] = [];

  for (const b of buckets.values()) {
    out.push({
      sectionKey: b.sectionKey,
      subKey: b.subKey,
      score0to100: scoreWeightedAverage(b.items, 3),
    });
  }

  return out;
}

/* =========================
   Section scoring
========================= */

/**
 * Computes section scores from subKey scores.
 *
 * Sections are NOT recomputed from raw answers again.
 */
export function computeSectionScores(
  subKeyScores: SubKeyScore[]
): SectionScore[] {
  const buckets = new Map<string, number[]>();

  for (const sk of subKeyScores) {
    if (!buckets.has(sk.sectionKey)) {
      buckets.set(sk.sectionKey, []);
    }
    buckets.get(sk.sectionKey)!.push(sk.score0to100);
  }

  const out: SectionScore[] = [];

  for (const [sectionKey, scores] of buckets.entries()) {
    if (!scores.length) continue;

    const avg =
      scores.reduce((a, b) => a + b, 0) / scores.length;

    out.push({
      sectionKey,
      score0to100: avg,
    });
  }

  return out;
}

/* =========================
   Overall score
========================= */

/**
 * Computes overall score (0–100) from section scores.
 *
 * This is intentionally simple and stable.
 */
export function computeOverallScore(
  sectionScores: SectionScore[],
  sectionWeights?: Record<string, number>
): number {
  let wSum = 0;
  let vSum = 0;

  for (const s of sectionScores) {
    const w = sectionWeights?.[s.sectionKey] ?? 1;
    wSum += w;
    vSum += w * s.score0to100;
  }

  if (wSum === 0) return 0;
  return vSum / wSum;
}
