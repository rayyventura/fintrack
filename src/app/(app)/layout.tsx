import Link from "next/link";
import { requireUser } from "@/server/session";
import { getI18n } from "@/i18n/server";
import { BottomNav, SideNav } from "@/components/nav";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { Avatar, LogoMark, Wordmark } from "@/components/ui";
import { NumberLocaleProvider } from "@/components/money-input";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [user, { m }] = await Promise.all([requireUser(), getI18n()]);
  const name = user.name ?? user.email ?? m.common.you;
  return (
    <div className="mx-auto flex min-h-dvh max-w-6xl">
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col gap-6 p-5 lg:flex">
        <Link href="/" className="flex items-center gap-2.5 px-3">
          <LogoMark size={32} />
          <Wordmark className="text-xl" />
        </Link>
        <SideNav labels={m.nav} />
        <Link href="/settings" className="mt-auto flex items-center gap-3 rounded-2xl px-3 py-2 hover:bg-card">
          <Avatar label={name} color="#191c1f" size={32} />
          <span className="truncate text-sm font-medium">{name}</span>
        </Link>
      </aside>
      <main className="min-w-0 flex-1 px-4 pb-28 pt-4 sm:px-6 lg:pb-10 lg:pt-6">
        <div className="mb-3 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2 lg:invisible" aria-label="fintrack">
            <LogoMark size={28} />
            <Wordmark className="text-lg" />
          </Link>
          <LocaleSwitcher />
        </div>
        <NumberLocaleProvider locale={user.locale}>{children}</NumberLocaleProvider>
      </main>
      <BottomNav labels={m.nav} />
    </div>
  );
}
