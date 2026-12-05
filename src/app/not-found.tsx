import Link from "next/link";
import { getI18n } from "@/i18n/server";

export default async function NotFound() {
  const { m } = await getI18n();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-2xl font-bold">{m.notFound.title}</h1>
      <p className="text-sm text-muted">{m.notFound.body}</p>
      <Link href="/" className="btn btn-primary">{m.notFound.home}</Link>
    </main>
  );
}
