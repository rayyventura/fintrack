import { redirect } from "next/navigation";
import { auth, signIn } from "@/auth";
import { LogoMark, Wordmark } from "@/components/ui";

export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

const ERRORS: Record<string, string> = {
  AccessDenied: "This account isn't allowed to sign in.",
  Configuration: "Sign-in isn't configured yet. Check the AUTH_* environment variables.",
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const session = await auth();
  if (session?.user) redirect("/");
  const { error } = await searchParams;
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="mb-10 text-center">
          <div className="mb-6 flex flex-col items-center gap-3">
            <LogoMark size={72} />
            <Wordmark className="text-2xl" />
          </div>
          <h1 className="text-[28px] font-bold tracking-tight">Your money, in one place</h1>
          <p className="mt-2 text-sm text-muted">Balances, spending, budgets and goals. Private to you.</p>
        </div>
        {error && (
          <p role="alert" className="mb-4 rounded-2xl bg-negative/10 px-4 py-3 text-sm font-medium text-negative">
            {ERRORS[error] ?? "Sign-in failed. Please try again."}
          </p>
        )}
        <form
          action={async () => {
            "use server";
            await signIn("github", { redirectTo: "/" });
          }}
        >
          <button className="btn btn-primary w-full !h-12 !bg-ink !text-card">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M12 .5a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.6-1.4-1.4-1.8-1.4-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0C17.3 4.7 18.3 5 18.3 5c.7 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .5z" />
            </svg>
            Continue with GitHub
          </button>
        </form>
      </div>
    </main>
  );
}
