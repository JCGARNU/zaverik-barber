import pg from "pg";

export const dynamic = "force-dynamic";

/** Diagnóstico sin secretos: ¿hay base, secreto, tablas y datos demo? */
export async function GET() {
  const out: Record<string, unknown> = {
    DATABASE_URL: Boolean(process.env.DATABASE_URL),
    APP_SECRET: (process.env.APP_SECRET?.length ?? 0) >= 16,
    // Solo nombres (nunca valores) de variables que parecen de base de datos.
    variables_base: Object.keys(process.env).filter((k) => /DATABASE|POSTGRES|^PG|NEON/i.test(k)).sort(),
  };
  const url = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
  if (url) {
    const c = new pg.Client({ connectionString: url });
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
