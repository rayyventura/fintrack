import { SCOPE } from "@/server/oauth";
import { json, originOf, preflight } from "@/server/http";

export const dynamic = "force-dynamic";

/** RFC 9728 protected resource metadata (served at /.well-known/oauth-protected-resource). */
export function GET(req: Request) {
  const origin = originOf(req);
  return json({
    resource: `${origin}/mcp`,
    authorization_servers: [origin],
    scopes_supported: [SCOPE],
    bearer_methods_supported: ["header"],
    resource_name: "fintrack",
  });
}

export const OPTIONS = preflight;
