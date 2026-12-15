import { activity } from "@/lib/mcp/activity";

export const dynamic = "force-dynamic";

/** What Claude changed through MCP: the open app polls it to follow along. */
export function GET(): Response {
  return Response.json(activity(), { headers: { "Cache-Control": "no-store" } });
}
