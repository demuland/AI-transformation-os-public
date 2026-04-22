import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  const rows = await prisma.categoryScore.findMany({
    where: { sectionKey: null },
    select: { id: true, sectionId: true },
  });

  let updated = 0;
  for (const r of rows) {
    const sec = await prisma.auditSection
      .findUnique({ where: { id: r.sectionId }, select: { name: true } })
      .catch(() => null);

    const key = (sec?.name || r.sectionId);
    await prisma.categoryScore.update({
      where: { id: r.id },
      data: { sectionKey: key },
    });
    updated++;
  }

  console.log("✅ Backfilled sectionKey:", updated);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });