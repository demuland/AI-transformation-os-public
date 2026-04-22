export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  computeOverallScore,
  computeSectionScores,
  computeSubKeyScores,
  type TemplateSection,
} from "@/lib/scoring";
import { deriveSignals } from "@/lib/signals";
import { evaluateInterventions, type EngineContext } from "@/lib/rule-engine";
import { INTERVENTION_CATALOG } from "@/content/interventionCatalog";
import { NextResponse } from "next/server";

type RouteMeta = { key: string; options: string[] };

function parseMeta(prompt: string): {
  isScore: boolean;
  isNotes: boolean;
  noteKey: string | null;
  route: RouteMeta | null;
  subKey: string | null;
} {
  const out = {
    isScore: false,
    isNotes: false,
    noteKey: null as string | null,
    route: null as RouteMeta | null,
    subKey: null as string | null,
  };

  if (prompt.startsWith("[SCORE]")) out.isScore = true;

  // Deterministic select notes encode their key: [NOTES key=constraint opts=time|people|...]
  const detNoteMatch = prompt.match(/^\[NOTES\s+key=([a-zA-Z0-9_]+)\s+opts=([a-zA-Z0-9_|]+)\]/);
  if (detNoteMatch) {
    out.isNotes = true;
    out.noteKey = detNoteMatch[1];
  } else if (prompt.startsWith("[NOTES]")) {
    out.isNotes = true;
  }

  const subMatch = prompt.match(/\[SUB:([a-zA-Z0-9_]+)\]/);
  if (subMatch) out.subKey = subMatch[1];

  const routeMatch = prompt.match(
    /^\[ROUTE\s+key=([a-zA-Z0-9_]+)\s+opts=([a-zA-Z0-9_|-]+)\]/
  );
  if (routeMatch) {
    out.route = { key: routeMatch[1], options: routeMatch[2].split("|") };
  }

  return out;
}

function slugifyToKey(name: string): string {
  return String(name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

// -------------------------
// Guided Notes helpers
// -------------------------
function cleanStr(raw: FormDataEntryValue | null): string | null {
  const s = raw === null ? "" : String(raw).trim();
  return s ? s : null;
}

function csvToJsonArrayString(raw: FormDataEntryValue | null): string | null {
  const s = raw === null ? "" : String(raw);
  const parts = s
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
  return parts.length ? JSON.stringify(parts) : null;
}

export async function POST(req: Request) {
  const { orgId } = await requireOrgContext();
  const form = await req.formData();

  const auditId = String(form.get("auditId") ?? "").trim(); // ✅ REQUIRED NOW
  const clientId = String(form.get("clientId") ?? "").trim();
  const templateId = String(form.get("templateId") ?? "").trim();
  const notes = String(form.get("notes") ?? "").trim() || null;

  if (!auditId || !clientId || !templateId) {
    return NextResponse.redirect(new URL(`/app/clients`, req.url));
  }

  // Ensure draft run belongs to org + matches client/template
  const existingRun = await prisma.auditRun.findFirst({
    where: { id: auditId, orgId, clientId, templateId },
    select: { id: true, status: true },
  });

  if (!existingRun) {
    return NextResponse.redirect(new URL(`/app/clients/${clientId}/audit`, req.url));
  }

  // Prevent resubmitting
  if (existingRun.status === "submitted") {
    return NextResponse.redirect(new URL(`/app/audits/${auditId}`, req.url));
  }

  // Ensure client belongs to org (tenant isolation)
  const client = await prisma.client.findFirst({
    where: { id: clientId, orgId },
    select: { id: true },
  });
  if (!client) {
    return NextResponse.redirect(new URL(`/app/clients`, req.url));
  }

  // -----------------------------------------------------------------------
  // Guided Notes / Engagement Context (optional, same audit submit)
  // -----------------------------------------------------------------------
  const ctxData = {
    primaryObjective: cleanStr(form.get("ctx_primaryObjective")),
    secondaryObjectivesJson: csvToJsonArrayString(
      form.get("ctx_secondaryObjectives")
    ),
    successDefinition: cleanStr(form.get("ctx_successDefinition")),

    changeTolerance: cleanStr(form.get("ctx_changeTolerance")),
    budgetSensitivity: cleanStr(form.get("ctx_budgetSensitivity")),
    riskPosture: cleanStr(form.get("ctx_riskPosture")),
    exclusions: cleanStr(form.get("ctx_exclusions")),

    currentToolsJson: csvToJsonArrayString(form.get("ctx_currentTools")),
    toolsToAdoptJson: csvToJsonArrayString(form.get("ctx_toolsToAdopt")),
    toolsToAvoidJson: csvToJsonArrayString(form.get("ctx_toolsToAvoid")),
    automationAppetite: cleanStr(form.get("ctx_automationAppetite")),
    requestedAutomations: cleanStr(form.get("ctx_requestedAutomations")),

    painPoints: cleanStr(form.get("ctx_painPoints")),
    priorAttempts: cleanStr(form.get("ctx_priorAttempts")),
    landmines: cleanStr(form.get("ctx_landmines")),
  };

  const anyCtxProvided = Object.values(ctxData).some((v) => v !== null);
  if (anyCtxProvided) {
    await prisma.engagementContext.upsert({
      where: { clientId },
      update: { orgId, ...ctxData },
      create: { orgId, clientId, ...ctxData },
    });
  }

  const template = await prisma.auditTemplate.findUnique({
    where: { id: templateId },
    include: { sections: { include: { questions: true } } },
  });
  if (!template) throw new Error("Audit template not found");

  /* ---------------------------------------------------------------------- */
  /* 1) Parse meta + answers                                                 */
  /* ---------------------------------------------------------------------- */

  const qMeta = new Map<string, ReturnType<typeof parseMeta>>();
  for (const s of template.sections) {
    for (const q of s.questions) qMeta.set(q.id, parseMeta(q.prompt));
  }

  const scoreAnswers = new Map<string, number>();
  const routesBySubKey: Record<string, Record<string, string>> = {};
  const routesForSignals: Record<string, string> = {};
  const evidenceByQuestionId = new Map<string, string | null>();
  const sectionKeyBySectionId = new Map<string, string>();
  const scoringSections: TemplateSection[] = [];
  const sectionWeights: Record<string, number> = {};

  for (const s of template.sections) {
    const sectionKey =
      s.name && String(s.name).trim()
        ? String(s.name).trim()
        : slugifyToKey(s.name);

    sectionKeyBySectionId.set(s.id, sectionKey);
    sectionWeights[sectionKey] = Number(s.weight ?? 1);

    const scoringQs: { id: string; weight: number; subKey: string }[] = [];

    for (const q of s.questions) {
      const meta = qMeta.get(q.id);
      if (!meta) continue;

      const evRaw = form.get(`e_${q.id}`);
      const evStr = evRaw === null ? null : String(evRaw).trim() || null;
      evidenceByQuestionId.set(q.id, evStr);

      const raw = form.get(`q_${q.id}`);
      if (raw === null) continue;

      const subKey = meta.subKey ?? "general";

      if (meta.route) {
        const v = String(raw).trim();

        if (!routesBySubKey[subKey]) routesBySubKey[subKey] = {};
        routesBySubKey[subKey][meta.route.key] = v;

        routesForSignals[`route.${sectionKey}.${subKey}.${meta.route.key}`] = v;

        const existingEv = evidenceByQuestionId.get(q.id);
        evidenceByQuestionId.set(
          q.id,
          existingEv
            ? `${existingEv}\n\n[route:${meta.route.key}=${v}]`
            : `[route:${meta.route.key}=${v}]`
        );

        continue;
      }

      if (meta.isScore) {
        const v = Number(raw);
        if (!Number.isNaN(v)) {
          scoreAnswers.set(q.id, v);
          scoringQs.push({
            id: q.id,
            weight: Number(q.weight ?? 1),
            subKey,
          });
        }
        continue;
      }

      if (meta.isNotes) {
        const noteText = String(raw).trim();
        if (noteText) evidenceByQuestionId.set(q.id, noteText);

        // Wire deterministic select notes into the route map so the rule engine
        // can use them in routeConditionsJson and contextThresholds matching.
        if (meta.noteKey && noteText) {
          if (!routesBySubKey[subKey]) routesBySubKey[subKey] = {};
          routesBySubKey[subKey][meta.noteKey] = noteText;
        }
        continue;
      }
    }

    scoringSections.push({
      id: s.id,
      sectionKey,
      weight: Number(s.weight ?? 1),
      questions: scoringQs,
    });
  }

  /* ---------------------------------------------------------------------- */
  /* 1b) Cross-section signal injection                                      */
  /* Propagate signals from one subKey's route map into another so that      */
  /* catalog items can reference cross-section context in routeConditionsJson */
  /* and contextThresholds without requiring separate question sets.          */
  /* ---------------------------------------------------------------------- */

  // risk_sensitivity (access_controls) → system_of_record
  // Allows tooling items to surface/boost based on risk posture.
  const riskSens = routesBySubKey["access_controls"]?.["risk_sensitivity"];
  if (riskSens) {
    routesBySubKey["system_of_record"] ??= {};
    routesBySubKey["system_of_record"]["risk_sensitivity"] = riskSens;
  }

  // decision_pressure (metrics_foundation) → process_inventory + handoffs_dependencies
  // Allows workflow items to be boosted when metric urgency is high.
  const decPressure = routesBySubKey["metrics_foundation"]?.["decision_pressure"];
  if (decPressure) {
    routesBySubKey["process_inventory"] ??= {};
    routesBySubKey["process_inventory"]["decision_pressure"] = decPressure;
    routesBySubKey["handoffs_dependencies"] ??= {};
    routesBySubKey["handoffs_dependencies"]["decision_pressure"] = decPressure;
  }

  // pain_area (process_inventory) → handoffs_dependencies
  // The same pain signal applies across both workflow subKeys.
  const painArea = routesBySubKey["process_inventory"]?.["pain_area"];
  if (painArea) {
    routesBySubKey["handoffs_dependencies"] ??= {};
    routesBySubKey["handoffs_dependencies"]["pain_area"] = painArea;
  }

  /* ---------------------------------------------------------------------- */
  /* 2) Scoring: subKey -> section -> overall                                */
  /* ---------------------------------------------------------------------- */

  const subKeyScores = computeSubKeyScores({
    sections: scoringSections,
    answers: scoreAnswers,
  });

  const sectionScores = computeSectionScores(subKeyScores);
  const overallScore0to100 = computeOverallScore(sectionScores, sectionWeights);

  const sectionIdBySectionKey = new Map<string, string>();
  for (const s of template.sections) {
    const k = sectionKeyBySectionId.get(s.id)!;
    sectionIdBySectionKey.set(k, s.id);
  }

  /* ---------------------------------------------------------------------- */
  /* 3) Signals (taxonomy driven)                                            */
  /* ---------------------------------------------------------------------- */

  const scoresForSignals: Record<string, number> = {};
  for (const sk of subKeyScores) {
    scoresForSignals[`${sk.sectionKey}.${sk.subKey}`] = sk.score0to100;
  }

  const { signals, debug: signalDebug } = deriveSignals({
    scores: scoresForSignals,
    routes: routesForSignals,
  });

  /* ---------------------------------------------------------------------- */
  /* 4) EngineContext + rule engine selection                                */
  /* ---------------------------------------------------------------------- */

  const categoryScoreMap: Record<string, number> = {};
  for (const ss of sectionScores) {
    categoryScoreMap[ss.sectionKey] = ss.score0to100;
  }

  const subContext: EngineContext["subContext"] = {};
  for (const sk of subKeyScores) {
    subContext[sk.subKey] = {
      score0to100: sk.score0to100,
      routes: routesBySubKey[sk.subKey] ?? {},
    };
  }

  const engineContext: EngineContext = { categoryScoreMap, subContext };

  const { selected, whyByCode } = evaluateInterventions(
    INTERVENTION_CATALOG as any,
    engineContext,
    { capPerSubKeyPerHorizon: 3 }
  );

  /* ---------------------------------------------------------------------- */
  /* 5) Persist: finalize draft run + upserts + roadmap + items               */
  /* ---------------------------------------------------------------------- */

  const finalized = await prisma.$transaction(async (tx) => {
    // ✅ finalize the existing draft run (instead of creating a new one)
    const run = await tx.auditRun.update({
      where: { id: auditId },
      data: {
        notes,
        overallScore: overallScore0to100,
        status: "submitted",
        submittedAt: new Date(),
      },
    });

    // Save answers
    for (const s of template.sections) {
      for (const q of s.questions) {
        const meta = qMeta.get(q.id);
        if (!meta) continue;

        const raw = form.get(`q_${q.id}`);
        const evidence = evidenceByQuestionId.get(q.id) ?? null;

        if (raw === null && !evidence) continue;

        let score: number | null = null;

        if (raw !== null && meta.isScore) {
          const v = Number(raw);
          score = Number.isNaN(v) ? null : v;
        }

        await tx.auditAnswer.upsert({
          where: { auditId_questionId: { auditId: run.id, questionId: q.id } },
          update: { score, evidence },
          create: { auditId: run.id, questionId: q.id, score, evidence },
        });
      }
    }

    // Persist CategoryScores
    for (const ss of sectionScores) {
      const sectionId = sectionIdBySectionKey.get(ss.sectionKey);
      if (!sectionId) continue;

      await tx.categoryScore.upsert({
        where: { auditId_sectionId: { auditId: run.id, sectionId } },
        update: { sectionKey: ss.sectionKey, score0to100: ss.score0to100 },
        create: {
          auditId: run.id,
          sectionId,
          sectionKey: ss.sectionKey,
          score0to100: ss.score0to100,
        },
      });
    }

    // Create Roadmap + items (new roadmap per submitted audit)
    const roadmap = await tx.roadmap.create({
      data: {
        orgId,
        clientId,
        auditId: run.id,
        aiStatus: "pending",
      },
    });

    if (selected.length) {
      await tx.roadmapItem.createMany({
        data: selected.map((it, idx) => ({
          roadmapId: roadmap.id,
          horizon: it.horizon,
          order: idx,
          code: it.code,
          title: it.title,
          description: it.description ?? null,
          status: "todo",
          aiNotes: JSON.stringify({
            why: whyByCode[it.code] ?? it.why ?? [],
            signals,
            signalDebug,
          }),
        })),
      });
    }

    return run;
  });

  return NextResponse.redirect(new URL(`/app/audits/${finalized.id}`, req.url));
}
