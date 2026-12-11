// Aplica migraciones SQL en orden.
// Uso: npm run db:migrate   |   --reset (solo base local) reinicia el esquema antes.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { loadEnv } from "./env";

loadEnv();
const url = process.env.DATABASE_ADMIN_URL ?? process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
if (!url) throw new Error("Falta DATABASE_ADMIN_URL o DATABASE_URL");

async function main() {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  if (process.argv.includes("--reset")) {
    const local = /localhost|127\.0\.0\.1|host=\/tmp/.test(url!);
    if (!local) throw new Error("--reset solo se permite contra una base local");
    await client.query("DROP SCHEMA public CASCADE");
    await client.query("CREATE SCHEMA public");
    console.log("Esquema local reiniciado.");
  }
  await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  const dir = join(process.cwd(), "db", "migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const { rows } = await client.query("SELECT name FROM schema_migrations");
  const done = new Set(rows.map((r) => r.name));
  for (const f of files) {
    if (done.has(f)) continue;
    const sql = readFileSync(join(dir, f), "utf8");
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [f]);
      await client.query("COMMIT");
      console.log("Aplicada", f);
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    }
  }
  await client.end();
}

main().catch((e) => { console.error(e); process.exit(1); });
