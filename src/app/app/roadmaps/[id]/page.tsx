import { requireUser, getActiveOrgId } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import RoadmapWorkspaceClient from "./RoadmapWorkspaceClient";

export default async function RoadmapPage({ params }: { params: { id: string } }) {
  const user = await requireUser();
  const orgId = await getActiveOrgId(user.id);

  const roadmap = await prisma.roadmap.findUnique({
    where: { id: params.id },
    include: {
      client: true,
      items: true,
    },
  });

  // Tenant isolation / access control
  if (!roadmap || roadmap.client.orgId !== orgId) {
    return <div className="card">Not found.</div>;
  }

  // Keep ordering deterministic (workspace also sorts, but this keeps props stable)
  const items = [...roadmap.items].sort((a, b) => Number(a.order ?? 0) - Number(b.order ?? 0));

  // The workspace expects certain fields; we pass through as-is.
  // If TS complains about nullable fields, cast to any (pragmatic here).
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <RoadmapWorkspaceClient roadmap={roadmap as any} items={items as any} />
    </div>
  );
}

