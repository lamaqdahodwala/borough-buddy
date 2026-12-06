import "dotenv/config";
import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Pool } from "pg";

const url = process.env.MIGRATIONS_DATABASE_URL;
if (!url) throw new Error("MIGRATIONS_DATABASE_URL is required");

const pool = new Pool({ connectionString: url });
try {
  const client = await pool.connect();
  try {
    await client.query("select pg_advisory_lock(728468210)");
    const alreadyApplied = await client.query(
      "select to_regclass('public.schema_migrations') as table_name",
    );
    if (!alreadyApplied.rows[0]?.table_name) {
      await client.query(
        "create table public.schema_migrations (name text primary key, applied_at timestamptz not null default now())",
      );
    }
    const directory = fileURLToPath(new URL("../drizzle/", import.meta.url));
    const migrations = (await readdir(directory))
      .filter((name) => /^\d+_[a-z0-9_-]+\.sql$/i.test(name))
      .sort((a, b) => a.localeCompare(b, "en"));
    let appliedCount = 0;
    for (const name of migrations) {
      const prior = await client.query(
        "select 1 from public.schema_migrations where name = $1",
        [name],
      );
      if (prior.rowCount) continue;
      const migration = await readFile(
        new URL(`../drizzle/${name}`, import.meta.url),
        "utf8",
      );
      await client.query("begin");
      try {
        await client.query(migration);
        await client.query(
          "insert into public.schema_migrations (name) values ($1)",
          [name],
        );
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw error;
      }
      appliedCount += 1;
      console.info("Applied " + name);
    }
    if (appliedCount === 0) console.info("Database schema is current");
    await client.query("select pg_advisory_unlock(728468210)");
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
