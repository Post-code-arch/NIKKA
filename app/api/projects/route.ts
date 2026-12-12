import { desc } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { handle, json, parseBody } from "@/lib/api/http";
import { ProjectCreate } from "@/lib/api/inputs";
import { DEFAULT_CONFIRM_THRESHOLD_USD } from "@/lib/cost/estimate";
import { projectCards } from "@/lib/projects/summary";

/** The project list; ?details=1 adds counts, spend, budget and a cover image (Projects screen). */
export const GET = handle(async (req: Request) => {
  if (new URL(req.url).searchParams.get("details")) return json(await projectCards());
  const list = getDb()
    .select({ id: schema.projects.id, name: schema.projects.name, updatedAt: schema.projects.updatedAt })
    .from(schema.projects)
    .orderBy(desc(schema.projects.updatedAt))
    .all();
  return json(list);
});

export const POST = handle(async (req: Request) => {
  const { name } = await parseBody(req, ProjectCreate);
  const project = getDb()
    .insert(schema.projects)
    .values({ name, settings: { defaultModels: {}, confirmThresholdUsd: DEFAULT_CONFIRM_THRESHOLD_USD } })
    .returning()
    .get();
  return json(project, { status: 201 });
});
