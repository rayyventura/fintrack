import Link from "next/link";
import { moreLinks } from "@/components/nav-links";
import { ChevronRight } from "@/components/icons";
import { PageHeader } from "@/components/ui";
import { getI18n } from "@/i18n/server";

export async function generateMetadata() {
  const { m } = await getI18n();
  return { title: m.nav.more };
}

export default async function MorePage() {
  const { m } = await getI18n();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={m.nav.more} />
      <ul className="card !p-2">
        {moreLinks.map(({ href, key, Icon }) => (
          <li key={href}>
            <Link href={href} className="flex items-center gap-3 rounded-2xl px-3 py-3.5 hover:bg-subtle">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-accent-soft text-accent"><Icon width={20} height={20} /></span>
              <span className="flex-1 font-semibold">{m.nav[key]}</span>
              <ChevronRight width={16} height={16} className="text-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
