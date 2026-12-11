import pg from "pg";

export const dynamic = "force-dynamic";

/** Diagnóstico sin secretos: ¿hay base, secreto, tablas y datos demo? */
export async function GET() {
  const out: Record<string, unknown> = {
    DATABASE_URL: Boolean(process.env.DATABASE_URL),
    APP_SECRET: (process.env.APP_SECRET?.length ?? 0) >= 16,
  };
  if (process.env.DATABASE_URL) {
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
    try {
      await c.connect();
      const t = await c.query("SELECT to_regclass('public.businesses') IS NOT NULL AS ok");
      out.tablas = t.rows[0].ok;
      if (t.rows[0].ok) out.negocios = (await c.query("SELECT count(*)::int AS n FROM businesses")).rows[0].n;
    } catch (e) {
      out.error_base = (e as Error).message.replace(/postgres(ql)?:\/\/\S+/g, "[url]");
    } finally {
      await c.end().catch(() => {});
    }
  }
  return Response.json(out);
}
