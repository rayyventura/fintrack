"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Messages } from "@/i18n/messages";
import { GridIcon } from "./icons";
import { moreLinks as secondary, primaryLinks as primary } from "./nav-links";

type NavLabels = Messages["nav"];

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
}

export function SideNav({ labels }: { labels: NavLabels }) {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1" aria-label={labels.main}>
      {[...primary, ...secondary].map(({ href, key, Icon }) => (
        <Link
          key={href}
          href={href}
          className={`flex h-11 items-center gap-3 rounded-2xl px-3 text-[15px] font-medium transition ${
            isActive(path, href) ? "bg-card text-ink shadow-sm" : "text-muted hover:bg-card/60 hover:text-ink"
          }`}
        >
          <Icon width={20} height={20} />
          {labels[key]}
        </Link>
      ))}
    </nav>
  );
}

export function BottomNav({ labels }: { labels: NavLabels }) {
  const path = usePathname();
  const moreActive = secondary.some((s) => isActive(path, s.href)) || path === "/more";
  const items = [...primary, { href: "/more", key: "more", Icon: GridIcon } as const];
  return (
    <nav
      aria-label={labels.main}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
    >
      <ul className="mx-auto flex max-w-lg justify-around">
        {items.map(({ href, key, Icon }) => {
          const active = href === "/more" ? moreActive : isActive(path, href);
          return (
            <li key={href}>
              <Link href={href} className={`flex w-[4.5rem] flex-col items-center gap-1 py-2 text-[10px] font-semibold ${active ? "text-accent" : "text-muted"}`}>
                <Icon width={22} height={22} />
                <span className="max-w-full truncate">{labels[key]}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
