import { readFile } from "node:fs/promises";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { eq } from "drizzle-orm";
import { z } from "zod";
import * as projectsRoute from "@/app/api/projects/route";
import * as projectRoute from "@/app/api/projects/[id]/route";
import * as referencesRoute from "@/app/api/projects/[id]/references/route";
import * as sequencesRoute from "@/app/api/projects/[id]/sequences/route";
import * as shotRoute from "@/app/api/shots/[id]/route";
import { getDb, schema } from "@/db";
import { getAssetsDir, isMockMode } from "@/lib/atlas/config";
import { CameraAttrsSchema } from "@/lib/camera/types";
import { formatUsd } from "@/lib/cost/estimate";
import { analyzeBrief, chooseConcept, estimateLlmUsd, getDigest, proposeLevel, validateLevel } from "@/lib/digester/service";
import { userField } from "@/lib/domain/field";
import { availableLlms, availableModels } from "@/lib/models/registry";
import { ensureRecommended } from "@/lib/models/store";
import { getProjectTree, type ProjectTree } from "@/lib/projects/queries";
import { insertShot, launchBatch, planBatch } from "@/lib/storyboard/ops";
import { focusProject, touched } from "./activity";
import { issueQuote, quoteKey, redeemQuote } from "./quotes";

export const SERVER_NAME = "nikka";

/** Read by Claude when it connects: what NIKKA is and the rules it must keep. */
export const INSTRUCTIONS = `NIKKA is the user's own film pre-production app, running on their Mac: a brief is digested into a concept, a treatment (characters, places, objects, sequences) and a shot breakdown; the bible holds the references; the storyboard holds sequences of shots, each with takes generated through Atlas Cloud (sketch, keyframe image, then video). These tools read and change the user's projects in the open app, which follows your changes live.

Rules, from the app's own guardrails:
1. Anything that spends money (brief digestion by an LLM, image or video generation) is quoted first. Call the tool without confirmationToken: nothing is spent, you get the exact cost. Show it to the user and stop. Only after a new message from the user explicitly accepting that cost, call again with the same arguments and the confirmationToken. Words like "continue" or "go on" do not accept a new cost. In mock mode nothing is billed (placeholder results): generations are still quoted at their real price, as a rehearsal; the brief digestion costs nothing and runs at once.
2. Never retry a failed generation on your own: tell the user, they decide.
3. A generation always creates a new take; nothing is overwritten. The user picks the take that counts (update_shot selectedTakeId).
4. Reference descriptors are injected verbatim into every prompt: when you create a reference, write its descriptor carefully and visually; never rewrite an existing one.
5. Generations run in the background: follow them with get_project (takes go queued → processing → completed or failed); view_take shows a result.
Answer the user in their language (usually French).`;

type Handler = (req: Request, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

/** Runs one of the app's route handlers in-process: same validation and logic as the UI. */
async function call<T>(handler: Handler, params: Record<string, string>, method: string, body?: unknown): Promise<T> {
  const req = new Request("http://nikka.local/api", {
    method,
    headers: { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const res = await handler(req, { params: Promise.resolve(params) });
  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) throw new Error((data as { error?: string } | null)?.error ?? `Erreur ${res.status}`);
  return data as T;
}

const text = (data: unknown): CallToolResult => ({
  content: [{ type: "text", text: typeof data === "string" ? data : JSON.stringify(data, null, 1) }],
});
const fail = (e: unknown): CallToolResult => ({ isError: true, content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }] });

/** Wraps a tool: errors come back to Claude as tool errors; writes are signalled to the app. */
function tool<A>(fn: (args: A) => Promise<CallToolResult> | CallToolResult, writes = false) {
  return async (args: A): Promise<CallToolResult> => {
    try {
      const out = await fn(args);
      if (writes) touched();
      return out;
    } catch (e) {
      return fail(e);
    }
  };
}

function projectOfShot(shotId: string): string | null {
  const db = getDb();
  const shot = db.select({ seq: schema.shots.sequenceId }).from(schema.shots).where(eq(schema.shots.id, shotId)).get();
  if (!shot) return null;
  return db.select({ p: schema.sequences.projectId }).from(schema.sequences).where(eq(schema.sequences.id, shot.seq)).get()?.p ?? null;
}

/** A project as Claude reads it: everything that matters, nothing the UI only needs. */
export function projectSummary(tree: ProjectTree, baseUrl: string) {
  const s = tree.settings;
  const models = s.defaultModels ?? {};
  return {
    id: tree.id,
    name: tree.name,
    openInApp: `${baseUrl}/storyboard?project=${tree.id}`,
    mode: isMockMode() ? "mock (rien n'est facturé, résultats factices)" : "réel (facturé sur Atlas)",
    production: {
      aspectRatio: s.aspectRatio ?? "défaut du modèle",
      sketchModel: models.sketch ?? "défaut",
      keyframeModel: models.keyframe ?? "défaut",
      videoModel: models.video ?? "défaut",
      briefLlm: models.llm ?? "défaut",
      budgetUsd: s.budgetUsd ?? null,
      confirmThresholdUsd: s.confirmThresholdUsd ?? null,
    },
    cost: { estimatedUsd: round(tree.cost.estimatedUsd), billedUsd: round(tree.cost.actualUsd) },
    brief: { characters: tree.briefRaw.length, maturity: tree.maturity },
    bible: tree.references
      .filter((r) => r.scope === "bible")
      .map((r) => ({
        id: r.id,
        name: r.name,
        tag: r.tag,
        descriptor: r.descriptor,
        images: r.variants.reduce((n, v) => n + v.views.length, 0),
      })),
    sequences: tree.sequences.map((seq, i) => ({
      id: seq.id,
      number: i + 1,
      title: seq.title.value,
      summary: seq.summary.value,
      shots: seq.shots.map((sh, j) => ({
        id: sh.id,
        number: `${i + 1}.${j + 1}`,
        action: sh.description.value,
        dialogue: sh.dialogue?.value || undefined,
        durationSec: sh.durationSec,
        camera: sh.camera.value,
        status: sh.status,
        references: sh.refIds,
        selectedTakeId: sh.selectedTakeId,
        takes: sh.takes.slice(0, 6).map((t) => ({
          id: t.id,
          stage: t.stage,
          status: t.status,
          model: t.model,
          costUsd: t.costActualUsd ?? t.costEstimatedUsd,
          error: t.error ?? undefined,
        })),
        olderTakes: Math.max(0, sh.takes.length - 6) || undefined,
      })),
    })),
  };
}

const round = (n: number) => Math.round(n * 10000) / 10000;

function loadTree(projectId: string): ProjectTree {
  const tree = getProjectTree(projectId);
  if (!tree) throw new Error("Projet introuvable");
  return tree;
}

const Stage = z.enum(["sketch", "keyframe", "video"]);
const Token = z.string().optional().describe("Only after the user accepted the quoted cost in a new message: the token from the quote.");

/** One MCP server per request (stateless): cheap, the state lives in the database. */
export function createNikkaServer(baseUrl: string): McpServer {
  const server = new McpServer({ name: SERVER_NAME, title: "NIKKA", version: "1.0.0" }, { instructions: INSTRUCTIONS });

  // --- read --------------------------------------------------------------------------

  server.registerTool(
    "list_projects",
    { title: "Lister les projets", description: "The user's NIKKA projects, most recently changed first.", annotations: { readOnlyHint: true } },
    tool(() => {
      const rows = getDb().select({ id: schema.projects.id, name: schema.projects.name, updatedAt: schema.projects.updatedAt }).from(schema.projects).all();
      return text(rows.sort((a, b) => b.updatedAt - a.updatedAt).map((p) => ({ ...p, updatedAt: new Date(p.updatedAt).toISOString() })));
    }),
  );

  server.registerTool(
    "get_project",
    {
      title: "Lire un projet",
      description:
        "Everything about one project: production settings, costs, brief maturity, bible references (with their verbatim descriptors), sequences and shots with their takes and statuses. Use it to follow generations.",
      inputSchema: { projectId: z.string() },
      annotations: { readOnlyHint: true },
    },
    tool(({ projectId }: { projectId: string }) => text(projectSummary(loadTree(projectId), baseUrl))),
  );

  server.registerTool(
    "get_brief",
    {
      title: "Lire le brief",
      description:
        "The project's raw brief and what the digester made of it, level by level (1 idea, 2 concept, 3 treatment: art direction, entities, sequences; 4 shot breakdown), each field marked extracted / proposed / validated.",
      inputSchema: { projectId: z.string() },
      annotations: { readOnlyHint: true },
    },
    tool(({ projectId }: { projectId: string }) => {
      const d = getDigest(projectId);
      const { applied: _applied, ...state } = d.state;
      void _applied;
      return text({ briefRaw: d.briefRaw, maturity: d.maturity, state, llm: d.llm.model, estimatedUsdPerLlmCall: d.llm.estimatedUsdPerCall });
    }),
  );

  server.registerTool(
    "list_models",
    {
      title: "Lister les modèles",
      description: "Models enabled in NIKKA, with their base price: image (sketch, keyframe), video (animating a keyframe) and the LLMs that digest the brief.",
      annotations: { readOnlyHint: true },
    },
    tool(async () => {
      if (!isMockMode()) await ensureRecommended();
      const m = availableModels();
      const row = (x: (typeof m)[number]) => ({ id: x.id, label: x.label, kind: x.kind, price: `${formatUsd(x.pricing.usd)} / ${x.pricing.unit}` });
      return text({
        mock: isMockMode(),
        image: m.filter((x) => x.kind === "t2i" || x.kind === "i2i").map(row),
        video: m.filter((x) => x.kind === "i2v").map(row),
        llm: availableLlms().map((l) => ({ id: l.id, label: l.label, inputUsdPerM: l.inputUsdPerM, outputUsdPerM: l.outputUsdPerM })),
      });
    }),
  );

  server.registerTool(
    "view_take",
    {
      title: "Voir une prise",
      description: "Shows a finished take's image (a video take shows the keyframe it animates), so you can judge it with the user.",
      inputSchema: { takeId: z.string() },
      annotations: { readOnlyHint: true },
    },
    tool(async ({ takeId }: { takeId: string }): Promise<CallToolResult> => {
      const db = getDb();
      let take = db.select().from(schema.takes).where(eq(schema.takes.id, takeId)).get();
      if (!take) throw new Error("Prise introuvable");
      if (take.status !== "completed" || !take.assetId) throw new Error(`Prise pas terminée (statut : ${take.status})`);
      let note = `Prise ${take.stage}, modèle ${take.model}.`;
      if (take.stage === "video") {
        const parent = take.parentTakeId ? db.select().from(schema.takes).where(eq(schema.takes.id, take.parentTakeId)).get() : undefined;
        if (!parent?.assetId) return text(`${note} C'est une vidéo, et l'image clé qu'elle anime n'est plus disponible.`);
        note += " C'est une vidéo : voici l'image clé qu'elle anime.";
        take = parent;
      }
      const asset = db.select().from(schema.assets).where(eq(schema.assets.id, take.assetId!)).get();
      const file = asset && path.resolve(asset.path);
      if (!file || !file.startsWith(getAssetsDir() + path.sep)) throw new Error("Fichier introuvable");
      const sharp = (await import("sharp")).default;
      const jpeg = await sharp(await readFile(file)).resize(1024, 1024, { fit: "inside", withoutEnlargement: true }).jpeg({ quality: 80 }).toBuffer();
      return { content: [{ type: "text", text: note }, { type: "image", data: jpeg.toString("base64"), mimeType: "image/jpeg" }] };
    }),
  );

  // --- write (free) --------------------------------------------------------------------

  server.registerTool(
    "create_project",
    { title: "Créer un projet", description: "Creates a project and shows it in the app.", inputSchema: { name: z.string().min(1).max(200) } },
    tool(async ({ name }: { name: string }) => {
      const p = await call<{ id: string; name: string }>(projectsRoute.POST as Handler, {}, "POST", { name });
      focusProject(p.id);
      return text({ id: p.id, name: p.name, openInApp: `${baseUrl}/storyboard?project=${p.id}` });
    }, true),
  );

  server.registerTool(
    "show_project",
    { title: "Afficher un projet", description: "Brings a project to the screen in the open NIKKA app.", inputSchema: { projectId: z.string() } },
    tool(({ projectId }: { projectId: string }) => {
      loadTree(projectId);
      focusProject(projectId);
      return text("Affiché dans NIKKA.");
    }),
  );

  server.registerTool(
    "write_brief",
    {
      title: "Écrire le brief",
      description:
        "Writes the project's raw brief (replaces it, or appends to it). Free: it does not digest it; digest_brief does, once the user accepted its cost.",
      inputSchema: { projectId: z.string(), text: z.string().max(100_000), append: z.boolean().optional() },
    },
    tool(async ({ projectId, text: brief, append }: { projectId: string; text: string; append?: boolean }) => {
      const current = loadTree(projectId).briefRaw;
      const briefRaw = append && current.trim() ? `${current.trimEnd()}\n\n${brief}` : brief;
      await call(projectRoute.PATCH as Handler, { id: projectId }, "PATCH", { briefRaw });
      return text({ characters: briefRaw.length, estimatedUsdPerLlmCall: estimateLlmUsd(briefRaw.length) });
    }, true),
  );

  server.registerTool(
    "choose_concept",
    {
      title: "Choisir une piste",
      description: "When the digester proposed concept options from a bare idea (get_brief: conceptOptions), keeps the one the user chose (0-based index).",
      inputSchema: { projectId: z.string(), index: z.number().int().min(0) },
    },
    tool(({ projectId, index }: { projectId: string; index: number }) => text(chooseConcept(projectId, index).state), true),
  );

  server.registerTool(
    "validate_brief_level",
    {
      title: "Valider un niveau du brief",
      description:
        "Validates a digested level once the user agrees with it. Validating level 3 creates the bible references (no images); level 4 creates the sequences and shots of the storyboard.",
      inputSchema: { projectId: z.string(), level: z.number().int().min(1).max(4) },
    },
    tool(({ projectId, level }: { projectId: string; level: number }) => {
      const d = validateLevel(projectId, level as 1 | 2 | 3 | 4);
      return text({ maturity: d.maturity, validatedLevel: d.state.validatedLevel });
    }, true),
  );

  server.registerTool(
    "add_reference",
    {
      title: "Ajouter à la bible",
      description:
        "Adds a bible reference (character, location, object, look…). Its descriptor is a precise visual description injected verbatim into every prompt that uses it, and never rewritten afterwards. Images are added by the user in the app.",
      inputSchema: {
        projectId: z.string(),
        name: z.string().min(1).max(200),
        tag: z.enum(["character", "location", "object", "look", "composition", "free"]),
        descriptor: z.string().max(4000),
      },
    },
    tool(async ({ projectId, ...ref }: { projectId: string; name: string; tag: string; descriptor: string }) => {
      const r = await call<{ id: string }>(referencesRoute.POST as Handler, { id: projectId }, "POST", { ...ref, scope: "bible" });
      return text({ id: r.id });
    }, true),
  );

  server.registerTool(
    "add_sequence",
    {
      title: "Ajouter une séquence",
      description: "Adds a sequence at the end of the storyboard.",
      inputSchema: { projectId: z.string(), title: z.string().max(200).optional(), summary: z.string().max(4000).optional() },
    },
    tool(async ({ projectId, ...input }: { projectId: string; title?: string; summary?: string }) => {
      const s = await call<{ id: string }>(sequencesRoute.POST as Handler, { id: projectId }, "POST", input);
      return text({ id: s.id });
    }, true),
  );

  server.registerTool(
    "add_shot",
    {
      title: "Ajouter un plan",
      description: "Adds a shot to a sequence, at the end or at a 0-based position. The action describes what is seen.",
      inputSchema: {
        sequenceId: z.string(),
        action: z.string().min(1).max(4000),
        durationSec: z.number().positive().max(120).optional(),
        index: z.number().int().min(0).optional(),
      },
    },
    tool(({ sequenceId, action, durationSec, index }: { sequenceId: string; action: string; durationSec?: number; index?: number }) => {
      const shot = insertShot(sequenceId, { description: action, durationSec, index });
      return text({ id: shot.id });
    }, true),
  );

  server.registerTool(
    "update_shot",
    {
      title: "Modifier un plan",
      description:
        "Changes a shot: action, dialogue, duration, camera (scale, angle, movement, speed, lens, depth of field: only the given ones change), the bible references it uses, its status, or the take that counts.",
      inputSchema: {
        shotId: z.string(),
        action: z.string().max(4000).optional(),
        dialogue: z.string().max(4000).nullable().optional(),
        durationSec: z.number().positive().max(120).optional(),
        camera: CameraAttrsSchema.partial().optional(),
        referenceIds: z.array(z.string()).optional(),
        status: z.enum(["to_write", "to_generate", "generating", "to_review", "approved"]).optional(),
        selectedTakeId: z.string().nullable().optional(),
      },
    },
    tool(
      async (a: {
        shotId: string;
        action?: string;
        dialogue?: string | null;
        durationSec?: number;
        camera?: Partial<z.infer<typeof CameraAttrsSchema>>;
        referenceIds?: string[];
        status?: "to_write" | "to_generate" | "generating" | "to_review" | "approved";
        selectedTakeId?: string | null;
      }) => {
        const current = getDb().select().from(schema.shots).where(eq(schema.shots.id, a.shotId)).get();
        if (!current) throw new Error("Plan introuvable");
        await call(shotRoute.PATCH as Handler, { id: a.shotId }, "PATCH", {
          description: a.action !== undefined ? userField(a.action) : undefined,
          dialogue: a.dialogue === undefined ? undefined : a.dialogue === null ? null : userField(a.dialogue),
          durationSec: a.durationSec,
          camera: a.camera ? userField({ ...current.camera.value, ...a.camera }) : undefined,
          refIds: a.referenceIds,
          status: a.status,
          selectedTakeId: a.selectedTakeId,
        });
        return text("Plan modifié.");
      },
      true,
    ),
  );

  server.registerTool(
    "set_production",
    {
      title: "Réglages de production",
      description:
        "The project's production choices: models for sketches, keyframes and videos (ids from list_models), the brief LLM, and the format. null puts a choice back to its default.",
      inputSchema: {
        projectId: z.string(),
        sketchModel: z.string().nullable().optional(),
        keyframeModel: z.string().nullable().optional(),
        videoModel: z.string().nullable().optional(),
        briefLlm: z.string().nullable().optional(),
        aspectRatio: z.enum(["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"]).nullable().optional(),
      },
    },
    tool(
      async (a: {
        projectId: string;
        sketchModel?: string | null;
        keyframeModel?: string | null;
        videoModel?: string | null;
        briefLlm?: string | null;
        aspectRatio?: string | null;
      }) => {
        const tree = loadTree(a.projectId);
        const defaultModels = { ...tree.settings.defaultModels };
        for (const [role, v] of [["sketch", a.sketchModel], ["keyframe", a.keyframeModel], ["video", a.videoModel], ["llm", a.briefLlm]] as const) {
          if (v === null) delete defaultModels[role];
          else if (v) defaultModels[role] = v;
        }
        await call(projectRoute.PATCH as Handler, { id: a.projectId }, "PATCH", { settings: { defaultModels, aspectRatio: a.aspectRatio } });
        return text("Réglages enregistrés.");
      },
      true,
    ),
  );

  // --- paid: quote, then the user's yes ---------------------------------------------------

  server.registerTool(
    "digest_brief",
    {
      title: "Digérer le brief (LLM, payant)",
      description:
        "Has the LLM digest the brief written with write_brief. step 'analyze' diagnoses its maturity and extracts what it says (nothing invented); step 'propose' proposes the given missing level (2 concept, 3 treatment, 4 shot breakdown), marked as proposed. Paid: quoted first (see the rules).",
      inputSchema: { projectId: z.string(), step: z.enum(["analyze", "propose"]), level: z.number().int().min(2).max(4).optional(), confirmationToken: Token },
      annotations: { openWorldHint: true },
    },
    tool(
      async ({ projectId, step, level, confirmationToken }: { projectId: string; step: "analyze" | "propose"; level?: number; confirmationToken?: string }) => {
        if (step === "propose" && !level) throw new Error("Indique le niveau à proposer (2, 3 ou 4)");
        const d = getDigest(projectId);
        const calls = step === "analyze" ? 2 + d.state.images.length : 1;
        const usd = round(d.llm.estimatedUsdPerCall * calls);
        // The brief's length is in the key: a brief rewritten after the quote needs a new one.
        const key = quoteKey("digest", { projectId, step, level, chars: d.briefRaw.length, images: d.state.images.length });
        if (!d.llm.mock) {
          if (!confirmationToken) {
            const q = issueQuote(key, usd);
            return text({
              status: "confirmation_required",
              nothingSpent: true,
              estimatedUsd: usd,
              llm: d.llm.model,
              confirmationToken: q.token,
              next: "Show this cost to the user and wait for their explicit yes in a new message, then call again with the same arguments and confirmationToken.",
            });
          }
          const r = redeemQuote(confirmationToken, key);
          if (!r.ok) throw new Error(r.reason);
        }
        const out = step === "analyze" ? await analyzeBrief(projectId, d.briefRaw) : await proposeLevel(projectId, level as 2 | 3 | 4);
        const { applied: _applied, ...state } = out.state;
        void _applied;
        return text({ maturity: out.maturity, state });
      },
      true,
    ),
  );

  server.registerTool(
    "generate",
    {
      title: "Générer (payant)",
      description:
        "Generates takes for shots of one project: 'sketch' (rough pencil frame), 'keyframe' (the image of the shot, with its bible references), or 'video' (animates the shot's finished keyframe). Uses the project's production models. Each shot gets a new take; shots that cannot be generated are listed as skipped. Paid: quoted first (see the rules).",
      inputSchema: { shotIds: z.array(z.string()).min(1).max(200), stage: Stage, confirmationToken: Token },
      annotations: { openWorldHint: true },
    },
    tool(
      async ({ shotIds, stage, confirmationToken }: { shotIds: string[]; stage: z.infer<typeof Stage>; confirmationToken?: string }) => {
        const plan = planBatch(shotIds, stage);
        const items = plan.items.map((i) => ({ shotId: i.shotId, model: i.modelId, estimatedUsd: i.costEstimatedUsd, skipped: i.skipped }));
        if (plan.count === 0) return text({ status: "nothing_to_generate", items });
        // Quoted in mock mode too: the same flow as for real, so it can be rehearsed for free.
        const key = quoteKey("generate", { shotIds, stage });
        if (!confirmationToken) {
          const q = issueQuote(key, plan.totalUsd);
          return text({
            status: "confirmation_required",
            nothingSpent: true,
            totalUsd: plan.totalUsd,
            takes: plan.count,
            items,
            mock: isMockMode() ? "mock mode: nothing will be billed, the results are placeholders" : undefined,
            confirmationToken: q.token,
            next: "Show this cost to the user and wait for their explicit yes in a new message, then call again with the same arguments and confirmationToken.",
          });
        }
        const r = redeemQuote(confirmationToken, key);
        if (!r.ok) throw new Error(r.reason);
        // The confirmed amount is the quoted one: if prices moved up since, the launch refuses.
        const { results } = await launchBatch(shotIds, stage, r.quote.usd);
        const project = projectOfShot(shotIds[0]);
        if (project) focusProject(project);
        return text({ status: "launched", totalUsd: plan.totalUsd, results, next: "Follow the takes with get_project; never relaunch a failed one on your own." });
      },
      true,
    ),
  );

  return server;
}
