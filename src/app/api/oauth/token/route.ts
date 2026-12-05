import { OAuthError, exchangeCode, refreshTokens } from "@/server/oauth";
import { json, preflight } from "@/server/http";

export const dynamic = "force-dynamic";

async function readParams(req: Request): Promise<Record<string, string>> {
  const type = req.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const body = (await req.json()) as Record<string, unknown>;
    return Object.fromEntries(Object.entries(body).map(([k, v]) => [k, String(v ?? "")]));
  }
  return Object.fromEntries(new URLSearchParams(await req.text()));
}

export async function POST(req: Request) {
  try {
    const p = await readParams(req);
    if (p.grant_type === "authorization_code") {
      if (!p.code || !p.client_id || !p.redirect_uri) throw new OAuthError("invalid_request", "code, client_id and redirect_uri are required");
      return json(await exchangeCode({ code: p.code, clientId: p.client_id, redirectUri: p.redirect_uri, codeVerifier: p.code_verifier ?? "" }));
    }
    if (p.grant_type === "refresh_token") {
      if (!p.refresh_token || !p.client_id) throw new OAuthError("invalid_request", "refresh_token and client_id are required");
      return json(await refreshTokens({ refreshToken: p.refresh_token, clientId: p.client_id }));
    }
    throw new OAuthError("unsupported_grant_type", "Use authorization_code or refresh_token");
  } catch (err) {
    if (err instanceof OAuthError) return json({ error: err.code, error_description: err.message }, { status: 400 });
    console.error("[oauth] token error", err);
    return json({ error: "server_error" }, { status: 500 });
  }
}

export const OPTIONS = preflight;
