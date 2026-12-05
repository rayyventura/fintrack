import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 p-6 text-center">
      <h1 className="text-2xl font-bold">Not found</h1>
      <p className="text-sm text-muted">That page doesn't exist or isn't yours.</p>
      <Link href="/" className="btn btn-primary">Go home</Link>
    </main>
  );
}
