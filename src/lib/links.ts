import { getBusinessById, type Business } from "@/core/business";
import { readToken, tokenBusiness, type TokenKind, type TokenRow } from "@/core/tokens";
import { withBusiness, withPublic, type Tx } from "@/lib/db";

/** Resuelve un enlace individual a su barbería y registro. Solo da acceso a la cita u oferta del enlace. */
export async function withToken<T>(token: string, kind: TokenKind, fn: (tx: Tx, b: Business, t: TokenRow) => Promise<T>): Promise<T | null> {
  const bid = await withPublic((tx) => tokenBusiness(tx, token));
  if (!bid) return null;
  return withBusiness(bid, async (tx) => {
    const t = await readToken(tx, token, kind);
    const b = await getBusinessById(tx, bid);
    if (!t || !b) return null;
    return fn(tx, b, t);
  });
}

export async function appointmentView(tx: Tx, id: string) {
  const { rows: [a] } = await tx.query(
    `SELECT a.*, s.name AS service_name, s.duration_min, br.name AS barber_name, br.photo_media_id, br.photo_url, c.name AS customer_name, c.phone
     FROM appointments a JOIN services s ON s.id = a.service_id JOIN barbers br ON br.id = a.barber_id JOIN customers c ON c.id = a.customer_id
     WHERE a.id = $1`, [id]);
  if (!a) return null;
  return { ...a, barber_photo: a.photo_media_id ? `/m/${a.photo_media_id}` : a.photo_url };
}
