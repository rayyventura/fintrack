"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { SCOPE, createAuthCode, getClient, pruneExpiredCodes, revokeConnection } from "../oauth";
import { requireUser } from "../session";
import { back } from "../form";
import { getI18n } from "@/i18n/server";

interface AuthorizeRequest {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  state: string;
}

function read(fd: FormData): AuthorizeRequest {
  return {
    clientId: String(fd.get("client_id") ?? ""),
    redirectUri: String(fd.get("redirect_uri") ?? ""),
    codeChallenge: String(fd.get("code_challenge") ?? ""),
    state: String(fd.get("state") ?? ""),
  };
}

/** Re-checks the request on the server: never trust the hidden fields on their own. */
async function validated(r: AuthorizeRequest) {
  const client = await getClient(r.clientId);
  if (!client || !client.redirectUris.includes(r.redirectUri) || !/^[A-Za-z0-9_-]{43,128}$/.test(r.codeChallenge)) {
    throw new Error("Invalid authorization request");
  }
  return client;
}

function withParams(uri: string, params: Record<string, string>) {
  const u = new URL(uri);
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  return u.toString();
}

export async function approveAuthorization(fd: FormData) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) redirect("/signin");
  const r = read(fd);
  await validated(r);
  await pruneExpiredCodes();
  const code = await createAuthCode({ clientId: r.clientId, userId, redirectUri: r.redirectUri, codeChallenge: r.codeChallenge, scope: SCOPE });
  redirect(withParams(r.redirectUri, { code, state: r.state }));
}

export async function denyAuthorization(fd: FormData) {
  const r = read(fd);
  await validated(r);
  redirect(withParams(r.redirectUri, { error: "access_denied", state: r.state }));
}

export async function disconnectApp(fd: FormData) {
  const user = await requireUser();
  const { m } = await getI18n();
  await revokeConnection(user.id, String(fd.get("grantId") ?? ""));
  revalidatePath("/settings");
  back("/settings", { notice: m.flash.appDisconnected });
}
