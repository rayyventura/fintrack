import { redirect } from "next/navigation";
import { auth, googleEnabled, signIn } from "@/auth";
import { LogoMark, Wordmark } from "@/components/ui";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { getI18n } from "@/i18n/server";

export const dynamic = "force-dynamic";

export async function generateMetadata() {
  const { m } = await getI18n();
  return { title: m.signin.title };
}

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string; callbackUrl?: string }> }) {
  const { error, callbackUrl } = await searchParams;
  // Only same-site paths, so the sign-in page can never bounce someone to another site.
  const to = callbackUrl && callbackUrl.startsWith("/") && !callbackUrl.startsWith("//") ? callbackUrl : "/";
  const session = await auth();
  if (session?.user) redirect(to);
  const { m } = await getI18n();
  const errors: Record<string, string> = { AccessDenied: m.signin.accessDenied, Configuration: m.signin.notConfigured };
  return (
    <main className="relative flex min-h-dvh items-center justify-center p-6">
      <LocaleSwitcher className="absolute right-4 top-4 sm:right-6 sm:top-6" />
      <div className="w-full max-w-sm">
        <div className="mb-10 text-center">
          <div className="mb-6 flex flex-col items-center gap-3">
            <LogoMark size={72} />
            <Wordmark className="text-2xl" />
          </div>
          <h1 className="text-[28px] font-bold tracking-tight">{m.signin.headline}</h1>
          <p className="mt-2 text-sm text-muted">{m.signin.subtitle}</p>
        </div>
        {error && (
          <p role="alert" className="mb-4 rounded-2xl bg-negative/10 px-4 py-3 text-sm font-medium text-negative">
            {errors[error] ?? m.signin.failed}
          </p>
        )}
        <form
          action={async () => {
            "use server";
            await signIn("github", { redirectTo: to });
          }}
        >
          <button className="btn btn-primary w-full !h-12 !bg-ink !text-card">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.6-1.4-1.4-1.8-1.4-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.7 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .5z" />
            </svg>
            {m.signin.github}
          </button>
        </form>
        {googleEnabled && (
          <form
            className="mt-3"
            action={async () => {
              "use server";
              await signIn("google", { redirectTo: to });
            }}
          >
            <button className="btn btn-secondary w-full !h-12 ring-1 ring-line">
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
                <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
                <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
                <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
                <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
              </svg>
              {m.signin.google}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
