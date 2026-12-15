import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createNikkaServer } from "@/lib/mcp/server";

export const dynamic = "force-dynamic";

/** Hosts a page may call this from: the app itself, on the Mac or on the Wi-Fi. */
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|nikka\.local|[\w-]+\.local)$/;

/**
 * NIKKA's MCP server (Streamable HTTP, stateless, JSON answers): Claude reads
 * and changes projects through it. The Claude app on the Mac reaches it through
 * the NIKKA extension (/api/mcp/extension). A browser page from another site
 * is refused (its Origin header gives it away).
 */
export async function POST(req: Request): Promise<Response> {
  const origin = req.headers.get("origin");
  if (origin && origin !== "null") {
    let host = "";
    try {
      host = new URL(origin).hostname;
    } catch {}
    if (!LOCAL.test(host)) return Response.json({ error: "Origine refusée" }, { status: 403 });
  }
  const server = createNikkaServer(new URL(req.url).origin);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try {
    return await transport.handleRequest(req);
  } finally {
    void server.close();
  }
}

/** Stateless: no server-to-client stream, no session to close. */
const notAllowed = () =>
  Response.json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed." }, id: null }, { status: 405, headers: { Allow: "POST" } });
export const GET = notAllowed;
export const DELETE = notAllowed;
