import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { handle, json, notFound } from "@/lib/api/http";
import { exportProject, importProject } from "@/lib/projects/transfer";

type Ctx = { params: Promise<{ id: string }> };

/** A full copy of the project (storyboard, bible, canvas, results, media), named "… (copie)". */
export const POST = handle(async (_req: Request, { params }: Ctx) => {
  const { id } = await params;
  const db = getDb();
  const source = db.select({ name: schema.projects.name }).from(schema.projects).where(eq(schema.projects.id, id)).get();
  if (!source) return notFound("Projet");
  const copy = await importProject(exportProject(id).data);
  const taken = new Set(db.select({ name: schema.projects.name }).from(schema.projects).all().map((p) => p.name));
  let name = `${source.name} (copie)`;
  for (let i = 2; taken.has(name); i++) name = `${source.name} (copie ${i})`;
  db.update(schema.projects).set({ name, updatedAt: Date.now() }).where(eq(schema.projects.id, copy.id)).run();
  return json({ id: copy.id, name }, { status: 201 });
});
