import { buildExtension, EXTENSION_FILENAME } from "@/lib/mcp/extension";

export const dynamic = "force-dynamic";

/** Downloads the NIKKA extension for the Claude app (double-click to install). */
export async function GET(req: Request): Promise<Response> {
  const file = await buildExtension(req.url);
  return new Response(new Blob([file as BlobPart]), {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="${EXTENSION_FILENAME}"`,
      "cache-control": "no-store",
    },
  });
}
