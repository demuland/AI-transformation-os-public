import { prisma } from "@/lib/prisma";

/**
 * Deterministic Roadmap Generator (V2)
 * Uses:
 * - Category scores
 * - Subcategory scores
 * - Route answers
 * - Consultant notes (pass-through)
 */
export async function generateRoadmapV2(auditId: string, orgId: string, clientId: string) {
  // 1. Load audit + scores + answers
  const audit = await prisma.auditRun.findUnique({
    where: { id: auditId },
    include: {
      categoryScores: true,
      answers: {
        include: {
          question: {
            include: {
              section: true,
            },
          },
        },
      },
    },
  });

  if (!audit) throw new Error("Audit not found");

  // 2. Build category score map
  const categoryScoreMap: Record<string, number> = {};
  for (const cs of audit.categoryScores) {
    if (cs.sectionKey) {
      categoryScoreMap[cs.sectionKey] = cs.score0to100;
    }
  }

  // 3. Build subcategory context
  const subContext: Record<
    string,
    {
      scoreSum: number;
      scoreCount: number;
      routes: Record<string, string>;
    }
  > = {};

  for (const ans of audit.answers) {
    const q: any = ans.question;
    const meta = parseQuestionMeta(String(q?.prompt ?? ""));
    if (!meta.subKey) continue;

    if (!subContext[meta.subKey]) {
      subContext[meta.subKey] = {
        scoreSum: 0,
        scoreCount: 0,
        routes: {},
      };
    }

    // SCORE questions (score is nullable in schema)
    if (meta.kind === "SCORE") {
      const s = ans.score;
      if (typeof s === "number") {
        subContext[meta.subKey].scoreSum += s;
        subContext[meta.subKey].scoreCount += 1;
      }
    }

    // ROUTE questions
    if (meta.kind === "ROUTE" && ans.evidence) {
      // routeKey is only expected for ROUTE meta, but guard anyway
      if (meta.routeKey) {
        subContext[meta.subKey].routes[meta.routeKey] = ans.evidence;
      }
    }
  }

  // Normalize subcategory scores to 0–100
  const subScores: Record<string, number> = {};
  for (const key of Object.keys(subContext)) {
    const sc = subContext[key];
    subScores[key] =
      sc.scoreCount === 0 ? 0 : Math.round((sc.scoreSum / (sc.scoreCount * 3)) * 100);
  }

  // 4. Load interventions
  const interventions = await prisma.intervention.findMany();

  // 5. Match interventions
  const selected = interventions.filter((i) => {
    const score = i.subKey ? subScores[i.subKey] : categoryScoreMap[i.category];
    if (score === undefined) return false;

    if (i.minScore !== null && score < i.minScore) return false;
    if (i.maxScore !== null && score > i.maxScore) return false;

    if (i.routeConditionsJson) {
      try {
        const cond = JSON.parse(i.routeConditionsJson as any) as Record<string, unknown>;
        for (const k of Object.keys(cond)) {
          const expected = cond[k];
          const actual = i.subKey ? subContext[i.subKey]?.routes?.[k] : undefined;

          // Compare as strings to avoid type surprises
          if (String(actual ?? "") !== String(expected ?? "")) return false;
        }
      } catch {
        return false;
      }
    }

    return true;
  });

  // 6. Create roadmap
  const roadmap = await prisma.roadmap.create({
    data: {
      orgId,
      clientId,
      auditId,
    },
  });

  // 7. Create roadmap items
  let order = 1;
  for (const i of selected.sort((a, b) => a.phaseDays - b.phaseDays)) {
    // Normalize horizons to the expected buckets ("30" | "90" | "365")
    const horizon = i.phaseDays <= 30 ? "30" : i.phaseDays <= 90 ? "90" : "365";

    await prisma.roadmapItem.create({
      data: {
        roadmapId: roadmap.id,
        horizon,
        order: order++,
        code: i.code,
        title: i.title,
        description: i.description,
        status: "todo",
      },
    });
  }

  return roadmap;
}

/**
 * Parses question metadata from prompt prefixes
 * Example:
 * [SCORE][SUB:process_inventory]
 * [ROUTE key=primary_area]
 */
function parseQuestionMeta(prompt: string): {
  kind?: "SCORE" | "ROUTE";
  subKey?: string;
  routeKey?: string;
} {
  const out: { kind?: "SCORE" | "ROUTE"; subKey?: string; routeKey?: string } = {};

  if (prompt.startsWith("[SCORE]")) out.kind = "SCORE";
  if (prompt.startsWith("[ROUTE")) {
    out.kind = "ROUTE";
    const rk = prompt.match(/key=([a-zA-Z0-9_]+)/);
    if (rk) out.routeKey = rk[1];
  }

  const sk = prompt.match(/\[SUB:([a-zA-Z0-9_]+)\]/);
  if (sk) out.subKey = sk[1];

  return out;
}
