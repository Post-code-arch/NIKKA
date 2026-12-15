import { readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { LATEST_PROTOCOL_VERSION, SUPPORTED_PROTOCOL_VERSIONS, type Tool } from "@modelcontextprotocol/sdk/types.js";
import { strToU8, zipSync } from "fflate";
import { createNikkaServer } from "./server";

/**
 * The NIKKA extension for the Claude app (an .mcpb file: double-click it, the
 * Claude app installs it). Inside: a dependency-free bridge to this server
 * (claude-extension/server/index.mjs), and a snapshot of the tools so Claude
 * still knows them while NIKKA is not running.
 */

export const EXTENSION_FILENAME = "NIKKA.mcpb";
const VERSION = "1.0.0";

export interface Snapshot {
  protocolVersion: string;
  supportedProtocolVersions: string[];
  serverInfo: { name: string; title?: string; version: string };
  instructions: string;
  tools: Tool[];
}

/** What the server says about itself, read through a real MCP client. */
export async function toolSnapshot(baseUrl: string): Promise<Snapshot> {
  const server = createNikkaServer(baseUrl);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "nikka-extension-builder", version: VERSION });
  await server.connect(a);
  try {
    await client.connect(b);
    const { tools } = await client.listTools();
    const info = client.getServerVersion();
    return {
      protocolVersion: LATEST_PROTOCOL_VERSION,
      supportedProtocolVersions: [...SUPPORTED_PROTOCOL_VERSIONS],
      serverInfo: { name: info?.name ?? "nikka", title: info?.title, version: info?.version ?? VERSION },
      instructions: client.getInstructions() ?? "",
      tools,
    };
  } finally {
    await client.close();
    await server.close();
  }
}

/** The manifest (MCPB 0.3). nikkaUrl is where this Mac reaches NIKKA. */
export function manifest(snapshot: Snapshot, nikkaUrl: string) {
  return {
    manifest_version: "0.3",
    name: "nikka",
    display_name: "NIKKA",
    version: VERSION,
    description: "Pilote NIKKA, ton app de pré-production, depuis Claude : projets, brief, bible, storyboard et générations.",
    long_description:
      "Claude lit et modifie tes projets NIKKA : il écrit le brief, crée les séquences et les plans, règle la caméra et les modèles, et lance les générations. NIKKA, ouvert sur le Mac, suit ses changements en direct. Rien de payant ne part sans que Claude t'ait montré le coût et que tu l'aies accepté. NIKKA doit tourner sur ce Mac : s'il est arrêté, l'extension le démarre au premier besoin.",
    author: { name: "NIKKA" },
    icon: "icon.png",
    server: {
      type: "node",
      entry_point: "server/index.mjs",
      mcp_config: {
        command: "node",
        args: ["${__dirname}/server/index.mjs"],
        env: { NIKKA_URL: "${user_config.nikka_url}", NIKKA_DIR: "${user_config.nikka_dir}" },
      },
    },
    tools: snapshot.tools.map((t) => ({ name: t.name, description: t.title ?? t.description ?? t.name })),
    tools_generated: false,
    keywords: ["film", "storyboard", "pré-production", "atlas"],
    compatibility: { platforms: ["darwin", "win32", "linux"], runtimes: { node: ">=18.0.0" } },
    user_config: {
      nikka_url: {
        type: "string",
        title: "Adresse de NIKKA",
        description: "Où ce Mac joint NIKKA. À changer seulement si NIKKA tourne sur un autre port.",
        default: nikkaUrl,
        required: false,
      },
      nikka_dir: {
        type: "directory",
        title: "Dossier NIKKA",
        description: "Le dossier qui contient NIKKA.command, pour démarrer NIKKA quand il est arrêté.",
        default: "${HOME}/NIKKA",
        required: false,
      },
    },
  };
}

/** Where this Mac reaches NIKKA: the port it was downloaded from, on localhost. */
export function localUrl(requestUrl: string): string {
  const u = new URL(requestUrl);
  return `${u.protocol}//localhost${u.port ? `:${u.port}` : ""}`;
}

/** The .mcpb file itself. */
export async function buildExtension(requestUrl: string): Promise<Uint8Array> {
  const nikkaUrl = localUrl(requestUrl);
  const snapshot = await toolSnapshot(nikkaUrl);
  const root = process.cwd();
  // 512 px: the size the Claude app displays best.
  const sharp = (await import("sharp")).default;
  const icon = await sharp(readFileSync(path.join(root, "public/nikka-icon.png"))).resize(512, 512).png().toBuffer();
  return zipSync(
    {
      "manifest.json": strToU8(JSON.stringify(manifest(snapshot, nikkaUrl), null, 2)),
      "server/index.mjs": readFileSync(path.join(root, "claude-extension/server/index.mjs")),
      "server/snapshot.json": strToU8(JSON.stringify(snapshot)),
      "icon.png": icon,
    },
    { level: 9 },
  );
}
