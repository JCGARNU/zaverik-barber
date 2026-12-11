import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import { seed } from "../scripts/seed";
import { getBusinessById, type Business } from "@/core/business";
import { withBusiness } from "@/lib/db";

/** Lunes 14 de diciembre de 2026, 12:10 p. m. en Ciudad de México. */
export const AT = new Date("2026-12-14T18:10:00Z");
export const CLOCK = { date: "2026-12-14", minutes: 12 * 60 + 10 };

export async function resetDb(at = AT) {
  const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  const dir = join(process.cwd(), "db", "migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) await client.query(readFileSync(join(dir, f), "utf8"));
  await client.query("BEGIN");
  const ids = await seed(client, at);
  await client.query("COMMIT");
  await client.end();
  const b = (await withBusiness(ids.B, (tx) => getBusinessById(tx, ids.B)))!;
  return { ids, b };
}

export type Ctx = Awaited<ReturnType<typeof resetDb>>;
export const run = <T>(b: Business, fn: Parameters<typeof withBusiness<T>>[1]) => withBusiness<T>(b.id, fn);
