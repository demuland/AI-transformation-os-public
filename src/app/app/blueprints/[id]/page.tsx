export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function BlueprintView({ params }: { params: { id: string } }) {
  await requireOrgContext();
  const b = await prisma.blueprint.findUnique({ where: { id: params.id } });
  if (!b) return <div className="card">Not found.</div>;
  return (
    <div className="card">
      <h2>{b.title} <span className="badge">{b.code}</span></h2>
      <div className="hr" />
      <pre style={{whiteSpace:"pre-wrap"}}>{b.content}</pre>
    </div>
  );
}
