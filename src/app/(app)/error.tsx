"use client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card mx-auto mt-10 max-w-md text-center">
      <h1 className="text-lg font-bold">Something went wrong</h1>
      <p className="mt-2 text-sm text-muted">The error was logged{error.digest ? ` (ref ${error.digest})` : ""}. Your data is safe.</p>
      <button onClick={reset} className="btn btn-primary mt-5">Try again</button>
    </div>
  );
}
