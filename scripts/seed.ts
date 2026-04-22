import { PrismaClient } from "@prisma/client";
import { AUDIT_TEMPLATE_BLUEPRINT } from "../src/content/auditTemplateBlueprint";
import { INTERVENTION_CATALOG } from "../src/content/interventionCatalog";

const prisma = new PrismaClient();

/* -------------------------------------------------------------------------- */
/* HARD RESET                                                                  */
/* -------------------------------------------------------------------------- */

async function nukeDb() {
  console.log("💣 Clearing database…");

  await prisma.roadmapItem.deleteMany();
  await prisma.roadmap.deleteMany();

  await prisma.categoryScore.deleteMany();
  await prisma.auditAnswer.deleteMany();
  await prisma.auditRun.deleteMany();

  await prisma.auditQuestion.deleteMany();
  await prisma.auditSection.deleteMany();
  await prisma.auditTemplate.deleteMany();

  await prisma.intervention.deleteMany();

  console.log("✅ Database cleared");
}

/* -------------------------------------------------------------------------- */
/* AUDIT TEMPLATE SEED                                                         */
/* -------------------------------------------------------------------------- */

async function seedAuditTemplate() {
  console.log("🌱 Seeding audit template");

  const template = await prisma.auditTemplate.create({
    data: {
      id: "audit_template_v1",
      name: AUDIT_TEMPLATE_BLUEPRINT.name,
      version: 1,
    },
  });

  // Group blueprint blocks by sectionKey
  const sectionsByKey = new Map<
    string,
    typeof AUDIT_TEMPLATE_BLUEPRINT.blocks
  >();

  for (const block of AUDIT_TEMPLATE_BLUEPRINT.blocks) {
    if (!sectionsByKey.has(block.sectionKey)) {
      sectionsByKey.set(block.sectionKey, []);
    }
    sectionsByKey.get(block.sectionKey)!.push(block);
  }

  for (const [sectionKey, blocks] of sectionsByKey.entries()) {
    const section = await prisma.auditSection.create({
      data: {
        templateId: template.id,
        name: sectionKey,
        weight: 1,
      },
    });

    for (const block of blocks) {
      // SCORE QUESTIONS
      for (const q of block.scoreQuestions) {
        await prisma.auditQuestion.create({
          data: {
            sectionId: section.id,
            prompt: `[SCORE][SUB:${block.subKey}] ${q.prompt}`,
            weight: q.weight ?? 1,
          },
        });
      }

      // ROUTE QUESTIONS
      for (const q of block.routeQuestions) {
        const opts = q.options.map((o) => o.value).join("|");

        await prisma.auditQuestion.create({
          data: {
            sectionId: section.id,
            prompt: `[ROUTE key=${q.routeKey} opts=${opts}][SUB:${block.subKey}] ${q.prompt}`,
            weight: 0,
          },
        });
      }

      // NOTE QUESTIONS
      // Deterministic select notes encode their key + options so the submit
      // route can wire them into the rule-engine route map at submission time.
      for (const q of block.noteQuestions) {
        const isDeterministicSelect =
          q.deterministic === true &&
          q.type === "select" &&
          q.options != null &&
          q.options.length > 0;

        const prefix = isDeterministicSelect
          ? `[NOTES key=${q.noteKey} opts=${q.options!.map((o) => o.value).join("|")}]`
          : `[NOTES]`;

        await prisma.auditQuestion.create({
          data: {
            sectionId: section.id,
            prompt: `${prefix}[SUB:${block.subKey}] ${q.prompt}`,
            weight: 0,
          },
        });
      }
    }
  }

  console.log("✅ Audit template seeded");
}

/* -------------------------------------------------------------------------- */
/* INTERVENTIONS                                                               */
/* -------------------------------------------------------------------------- */

async function seedInterventions() {
  console.log("🌱 Seeding interventions");

  for (const it of INTERVENTION_CATALOG) {
    await prisma.intervention.create({
      data: {
        code: it.code,
        title: it.title,
        description: it.description,

        category: it.category,
        subKey: it.subKey,

        horizon: it.horizon,
        phaseDays: it.phaseDays,

        impact: it.impact,
        effort: it.effort ?? null,

        minScore: it.minScore ?? null,
        maxScore: it.maxScore ?? null,

        // already a string or null — DO NOT stringify again
        routeConditionsJson: it.routeConditionsJson ?? null,
      },
    });
  }

  console.log(`✅ Interventions seeded (${INTERVENTION_CATALOG.length})`);
}

/* -------------------------------------------------------------------------- */
/* MAIN                                                                       */
/* -------------------------------------------------------------------------- */

async function main() {
  console.log("🌱 Seeding canonical data…");

  await nukeDb();
  await seedAuditTemplate();
  await seedInterventions();

  console.log("🎯 Seed complete");
}

main()
  .catch((err) => {
    console.error("❌ Seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
