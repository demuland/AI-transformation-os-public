export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import Link from "next/link";

export default async function BlueprintsPage() {
  await requireOrgContext();
  const blueprints = await prisma.blueprint.findMany({ orderBy: { code: "asc" } });
  return (
    <div className="card">
      <h2>Blueprint Library</h2>
      <p className="small">Static in MVP; track usage per client in later iteration.</p>
      <div className="hr" />
      {blueprints.map(b => (
        <div key={b.id} className="card">
          <div style={{fontWeight:800}}>{b.title} <span className="badge">{b.code}</span></div>
          <div className="small">{b.content.slice(0,140)}…</div>
          <Link href={`/app/blueprints/${b.id}`}><button>Open</button></Link>
        </div>
      ))}
    </div>
  );
}
