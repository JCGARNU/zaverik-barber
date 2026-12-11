import pg from "pg";

// Fechas (date) y horas (time) se manejan como texto local del comercio, nunca como Date.
pg.types.setTypeParser(1082, (v) => v); // date -> 'YYYY-MM-DD'
pg.types.setTypeParser(1083, (v) => v); // time -> 'HH:MM:SS'
pg.types.setTypeParser(1700, (v) => Number(v)); // numeric -> number
pg.types.setTypeParser(1182 as never, (v) => (v === "{}" ? [] : v.slice(1, -1).split(","))); // date[] -> string[]

const globalForPg = globalThis as unknown as { __barberPool?: pg.Pool };

export function pool(): pg.Pool {
  if (!globalForPg.__barberPool) {
    const connectionString = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
    if (!connectionString) throw new Error("Falta DATABASE_URL (ver .env.example)");
    globalForPg.__barberPool = new pg.Pool({ connectionString, max: Number(process.env.DB_POOL_MAX ?? 10) });
  }
  return globalForPg.__barberPool;
}

export type Tx = pg.PoolClient;

/**
 * Ejecuta fn dentro de una transacción con el rol restringido barber_app y el comercio fijado.
 * Postgres aplica la seguridad por fila: fuera de este comercio no hay filas visibles.
 */
export async function withBusiness<T>(businessId: string | null, fn: (tx: Tx) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SET LOCAL ROLE barber_app");
    await client.query("SELECT set_config('app.business_id', $1, true)", [businessId ?? ""]);
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/** Consulta pública (sin comercio fijado): solo ve la tabla businesses. */
export function withPublic<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return withBusiness(null, fn);
}
