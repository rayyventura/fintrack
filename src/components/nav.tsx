"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { GridIcon } from "./icons";
import { moreLinks as secondary, primaryLinks as primary } from "./nav-links";

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
}

export function SideNav() {
  const path = usePathname();
  return (
    <nav className="flex flex-col gap-1" aria-label="Main">
      {[...primary, ...secondary].map(({ href, label, Icon }) => (
        <Link
          key={href}
          href={href}
          className={`flex h-11 items-center gap-3 rounded-2xl px-3 text-[15px] font-medium transition ${
            isActive(path, href) ? "bg-card text-ink shadow-sm" : "text-muted hover:bg-card/60 hover:text-ink"
          }`}
        >
          <Icon width={20} height={20} />
          {label}
        </Link>
      ))}
    </nav>
  );
}

export function BottomNav() {
  const path = usePathname();
  const moreActive = secondary.some((s) => isActive(path, s.href)) || path === "/more";
  const items = [...primary, { href: "/more", label: "More", Icon: GridIcon }];
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-card/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
    >
      <ul className="mx-auto flex max-w-lg justify-around">
        {items.map(({ href, label, Icon }) => {
          const active = href === "/more" ? moreActive : isActive(path, href);
          return (
            <li key={href}>
              <Link href={href} className={`flex w-16 flex-col items-center gap-1 py-2 text-[10px] font-semibold ${active ? "text-accent" : "text-muted"}`}>
                <Icon width={22} height={22} />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
