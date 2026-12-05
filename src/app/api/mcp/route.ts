import { verifyAccessToken } from "@/server/oauth";
import { handleRpc } from "@/server/mcp/protocol";
import { CORS_HEADERS, json, originOf, preflight } from "@/server/http";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

function unauthorized(req: Request) {
  const origin = originOf(req);
  return json(
    { error: "invalid_token", error_description: "Connect fintrack and sign in first" },
    {
      status: 401,
      headers: { "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource", scope="fintrack"` },
    },
  );
}

/** MCP Streamable HTTP endpoint. Every request is tied to one person by their access token. */
export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
  const who = token ? await verifyAccessToken(token) : null;
  if (!who) return unauthorized(req);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }

  if (Array.isArray(body)) {
    const results = (await Promise.all(body.map((m) => handleRpc(m, who.userId)))).filter(Boolean);
    return results.length ? json(results) : new Response(null, { status: 202, headers: CORS_HEADERS });
  }
  const result = await handleRpc(body, who.userId);
  return result ? json(result) : new Response(null, { status: 202, headers: CORS_HEADERS });
}

/** No server-initiated stream: this server is stateless and answers every request directly. */
export async function GET(req: Request) {
  const token = req.headers.get("authorization");
  if (!token) return unauthorized(req);
  return new Response(null, { status: 405, headers: { Allow: "POST", ...CORS_HEADERS } });
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: "POST", ...CORS_HEADERS } });
}

export const OPTIONS = preflight;
