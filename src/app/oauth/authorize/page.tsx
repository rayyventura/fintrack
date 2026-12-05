import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getClient } from "@/server/oauth";
import { approveAuthorization, denyAuthorization } from "@/server/actions/oauth";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { LogoMark } from "@/components/ui";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/config";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const { m } = await getI18n();
  return { title: m.connect.title };
}

type SP = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function AuthorizePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const { m } = await getI18n();
  const c = m.connect;
  const req = {
    clientId: one(sp.client_id),
    redirectUri: one(sp.redirect_uri),
    responseType: one(sp.response_type),
    codeChallenge: one(sp.code_challenge),
    method: one(sp.code_challenge_method) || "plain",
    state: one(sp.state),
  };

  const client = req.clientId ? await getClient(req.clientId) : null;
  // Bad client or redirect URI: show an error here, never redirect to an unverified URI.
  const problem = !client
    ? c.unknownApp
    : !client.redirectUris.includes(req.redirectUri)
      ? c.badRedirect
      : req.responseType !== "code" || req.method !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(req.codeChallenge)
        ? c.badRequest
        : null;

  if (!problem) {
    const session = await auth();
    if (!session?.user?.id) {
      const here = `/oauth/authorize?${new URLSearchParams(Object.entries(sp).map(([k, v]) => [k, one(v)])).toString()}`;
      redirect(`/signin?callbackUrl=${encodeURIComponent(here)}`);
    }
  }
  const session = problem ? null : await auth();
  const appName = client?.clientName || c.anApp;
  let host = "";
  try {
    host = new URL(req.redirectUri).host;
  } catch {}

  return (
    <main className="relative flex min-h-dvh items-center justify-center p-6">
      <LocaleSwitcher className="absolute right-4 top-4 sm:right-6 sm:top-6" />
      <div className="card w-full max-w-md">
        <div className="mb-5 flex flex-col items-center gap-3 text-center">
          <LogoMark size={56} />
          <h1 className="text-[22px] font-bold tracking-tight">{problem ? c.errorTitle : fmt(c.heading, { app: appName })}</h1>
          {!problem && session?.user?.email && <p className="text-sm text-muted">{fmt(c.signedInAs, { email: session.user.email })}</p>}
        </div>

        {problem ? (
          <p role="alert" className="rounded-2xl bg-negative/10 px-4 py-3 text-sm font-medium text-negative">{problem}</p>
        ) : (
          <>
            <p className="mb-2 text-sm font-semibold">{c.willBeAble}</p>
            <ul className="mb-4 space-y-1.5 text-sm text-muted">
              {c.abilities.map((a) => (
                <li key={a} className="flex gap-2"><span aria-hidden>•</span>{a}</li>
              ))}
            </ul>
            <p className="mb-5 rounded-2xl bg-subtle px-4 py-3 text-xs text-muted">{fmt(c.note, { host })}</p>
            <div className="grid grid-cols-2 gap-2">
              <form action={denyAuthorization}>
                <Hidden req={req} />
                <button className="btn btn-secondary w-full">{c.deny}</button>
              </form>
              <form action={approveAuthorization}>
                <Hidden req={req} />
                <button className="btn btn-primary w-full">{c.allow}</button>
              </form>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

function Hidden({ req }: { req: { clientId: string; redirectUri: string; codeChallenge: string; state: string } }) {
  return (
    <>
      <input type="hidden" name="client_id" value={req.clientId} />
      <input type="hidden" name="redirect_uri" value={req.redirectUri} />
      <input type="hidden" name="code_challenge" value={req.codeChallenge} />
      <input type="hidden" name="state" value={req.state} />
    </>
  );
}
