export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

import { redirect } from "next/navigation";
import { requireOrgContext } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

async function createClientAndCheckout(formData: FormData) {
  "use server";

  const { orgId } = await requireOrgContext();

  const name = String(formData.get("name") || "").trim();
  const industryRaw = String(formData.get("industry") || "").trim();
  const notesRaw = String(formData.get("notes") || "").trim();

  if (!name) throw new Error("Name is required.");

  // match your existing create route behavior (industry/notes -> null when empty)
  const industry = industryRaw ? industryRaw : null;
  const notes = notesRaw ? notesRaw : null;

  // Dedupe (same logic as your API route: case-insensitive by name per org)
  const existing = await prisma.client.findFirst({
    where: { orgId, name: { equals: name, mode: "insensitive" } },
    select: { id: true },
  });

  const client =
    existing ??
    (await prisma.client.create({
      data: {
        orgId,
        name,
        industry,
        notes,
        status: "pending", // NEW FIELD (ClientStatus)
      },
      select: { id: true },
    }));

  // Immediately send them to checkout (your chosen flow)
  redirect(`/app/clients/${client.id}/checkout`);
}

export default function NewClient() {
  return (
    <div className="card">
      <h2>New Client</h2>

      <form action={createClientAndCheckout} className="row" style={{ flexDirection: "column" }}>
        <label>Name</label>
        <input name="name" required />

        <label>Industry</label>
        <input name="industry" />

        <label>Notes</label>
        <textarea name="notes" rows={5}></textarea>

        <button type="submit">Create</button>
      </form>

      <p className="small" style={{ marginTop: 12 }}>
        You’ll be taken to checkout next. Workspaces only open after payment.
      </p>
    </div>
  );
}
