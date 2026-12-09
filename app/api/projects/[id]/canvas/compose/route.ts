import { z } from "zod";
import { handle, json, parseBody } from "@/lib/api/http";
import { composeViewOf, renderComposeNode } from "@/lib/graph/compose";

type Ctx = { params: Promise<{ id: string }> };

/** The layers of a Composition node, in place (GET ?nodeId=). */
export const GET = handle(async (req: Request, { params }: Ctx) => {
  const nodeId = new URL(req.url).searchParams.get("nodeId");
  if (!nodeId) return json({ error: "nodeId manquant" }, { status: 400 });
  return json(composeViewOf((await params).id, nodeId));
});

/** Flattens the saved composition into a new result (local, free). */
export const POST = handle(async (req: Request, { params }: Ctx) => {
  const { nodeId } = await parseBody(req, z.object({ nodeId: z.string().min(1) }));
  return json(await renderComposeNode((await params).id, nodeId), { status: 201 });
});
