// Applies SQL files in ./migrations in name order, once each, inside a transaction.
// Runs as a controlled deploy step (package.json "vercel-build").
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

// Prefer the direct (unpooled) connection: advisory locks need a real session.
const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  if (process.env.VERCEL_ENV === "production") {
    console.error("[migrate] DATABASE_URL is not set. Connect Neon to this Vercel project first.");
    process.exit(1);
  }
  console.warn("[migrate] DATABASE_URL not set, skipping migrations.");
  process.exit(0);
}

const dir = path.resolve(process.cwd(), "migrations");
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("SELECT pg_advisory_lock(727001)");
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  const { rows } = await client.query("SELECT name FROM schema_migrations");
  const applied = new Set(rows.map((r) => r.name));
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(path.join(dir, file), "utf8");
    console.log(`[migrate] applying ${file}`);
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations(name) VALUES ($1)", [file]);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    }
  }
  console.log("[migrate] up to date");
} finally {
  await client.query("SELECT pg_advisory_unlock(727001)").catch(() => {});
  await client.end();
}
