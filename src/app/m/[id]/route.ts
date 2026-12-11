import { withPublic } from "@/lib/db";

/** Fotos públicas (retratos, logo, portada). Inmutables: un reemplazo crea otra imagen con otro id. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) return new Response("No encontrada", { status: 404 });
  const row = await withPublic(async (tx) => (await tx.query("SELECT * FROM media_public($1)", [id])).rows[0]);
  if (!row) return new Response("No encontrada", { status: 404 });
  return new Response(new Uint8Array(row.bytes), {
    headers: { "Content-Type": row.mime, "Cache-Control": "public, max-age=31536000, immutable" },
  });
}
