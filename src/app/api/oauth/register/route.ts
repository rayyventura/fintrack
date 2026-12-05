import { isAllowedRedirectUri, registerClient } from "@/server/oauth";
import { json, preflight } from "@/server/http";

export const dynamic = "force-dynamic";

/** RFC 7591 dynamic client registration, for public clients like Claude. */
export async function POST(req: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "invalid_client_metadata", error_description: "Body must be JSON" }, { status: 400 });
  }
  const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris.filter((u): u is string => typeof u === "string") : [];
  if (!uris.length || uris.length > 10 || !uris.every(isAllowedRedirectUri)) {
    return json({ error: "invalid_redirect_uri", error_description: "redirect_uris must be https (or http on localhost)" }, { status: 400 });
  }
  const clientName = typeof body.client_name === "string" ? body.client_name : null;
  const clientId = await registerClient({ redirectUris: uris, clientName });
  return json(
    {
      client_id: clientId,
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: clientName ?? undefined,
      redirect_uris: uris,
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { status: 201 },
  );
}

export const OPTIONS = preflight;
