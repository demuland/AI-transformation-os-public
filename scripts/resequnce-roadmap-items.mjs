import { PrismaClient } from "@prisma/client";
const prisma = new PrismaClient();

async function main() {
  const roadmaps = await prisma.roadmap.findMany({ include: { items: true } });
  let fixed = 0;

  for (const rm of roadmaps) {
    const groups = new Map();
    for (const it of rm.items) {
      const h = String(it.horizon ?? "30");
      if (!groups.has(h)) groups.set(h, []);
      groups.get(h).push(it);
    }

    for (const [h, arr] of groups.entries()) {
      arr.sort((a, b) => Number(a.order) - Number(b.order));
      for (let i = 0; i < arr.length; i++) {
        if (Number(arr[i].order) !== i) {
          await prisma.roadmapItem.update({
            where: { id: arr[i].id },
            data: { order: i, horizon: h },
          });
          fixed++;
        }
      }
    }
  }

  console.log("✅ Re-sequenced items:", fixed);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(async () => { await prisma.$disconnect(); });
