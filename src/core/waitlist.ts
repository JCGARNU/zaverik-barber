import type { Tx } from "@/lib/db";
import { weekday } from "@/lib/format";
import type { Business } from "./business";
import { type Clock, dayModels, earliestFor, loadRange, nowFor } from "./availability";
import { book, upsertCustomer } from "./booking";
import { DomainError } from "./errors";
import { slotStarts } from "./schedule";

export async function addToWaitlist(tx: Tx, b: Business, p: {
  name: string; phone: string; serviceId: string; preferredBarberId: string | null;
  weekdays: number[]; fromMin: number; toMin: number; dateFrom: string; dateTo: string;
}) {
  if (!p.phone) throw new DomainError("invalid_input", "Para avisarle necesitamos su celular.");
  if (p.toMin <= p.fromMin) throw new DomainError("invalid_input", "El horario final debe ser después del inicial.");
  if (p.weekdays.length === 0) throw new DomainError("invalid_input", "Elige al menos un día.");
  const customerId = await upsertCustomer(tx, b.id, { name: p.name, phone: p.phone });
  const { rows } = await tx.query(
    `INSERT INTO waitlist (business_id, customer_id, service_id, preferred_barber_id, weekdays, from_min, to_min, date_from, date_to)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [b.id, customerId, p.serviceId, p.preferredBarberId, p.weekdays, p.fromMin, p.toMin, p.dateFrom, p.dateTo]);
  return rows[0].id as string;
}

/**
 * Al liberarse un hueco (cancelación o cambio de horario) busca personas en Avísame compatibles:
 * mismo servicio que el barbero realiza, barbero preferido (o cualquiera), día y horas que le sirven,
 * y que el servicio completo quepa en la agenda actual. Crea una oferta por persona (máximo 3).
 * Ofrecer no aparta: al aceptar se valida otra vez.
 */
export async function matchFreedSlot(tx: Tx, b: Business, p: { barberId: string; date: string; start: number; end: number; sourceAppointmentId: string; clock?: Clock }) {
  const clock = p.clock ?? nowFor(b);
  const earliest = earliestFor(b, p.date, clock);
  if (earliest === null || (p.date === clock.date && p.end <= earliest)) return [];
  const { rows: cands } = await tx.query(
    `SELECT w.id, w.service_id, w.from_min, w.to_min, s.duration_min
     FROM waitlist w JOIN services s ON s.id = w.service_id
     JOIN barber_services bs ON bs.service_id = w.service_id AND bs.barber_id = $1
     WHERE w.status = 'active' AND $2 BETWEEN w.date_from AND w.date_to AND $3 = ANY(w.weekdays)
       AND (w.preferred_barber_id IS NULL OR w.preferred_barber_id = $1)
       AND w.from_min < $5 AND w.to_min > $4
     ORDER BY w.created_at LIMIT 10`, [p.barberId, p.date, weekday(p.date), p.start, p.end]);
  if (cands.length === 0) return [];
  const data = await loadRange(tx, p.date, p.date, { barberIds: [p.barberId] });
  const day = dayModels(data, p.date, clock)[0];
  if (!day) return [];
  const created: string[] = [];
  for (const w of cands) {
    if (created.length >= 3) break;
    const s = slotStarts(day, w.duration_min, b.slot_step_min, earliest)
      .find((x) => x < p.end && x + w.duration_min > p.start && x >= w.from_min && x + w.duration_min <= w.to_min);
    if (s === undefined) continue;
    const { rows } = await tx.query(
      `INSERT INTO offers (business_id, waitlist_id, source_appointment_id, barber_id, service_id, date, start_min)
       VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (waitlist_id, source_appointment_id) DO NOTHING RETURNING id`,
      [b.id, w.id, p.sourceAppointmentId, p.barberId, w.service_id, p.date, s]);
    if (rows[0]) created.push(rows[0].id);
  }
  return created;
}

export type Offer = { id: string; waitlist_id: string; barber_id: string; service_id: string; date: string; start_min: number; status: string; customer_id: string; appointment_id: string | null };

export async function getOffer(tx: Tx, id: string): Promise<Offer | null> {
  const { rows } = await tx.query(
    "SELECT o.*, w.customer_id FROM offers o JOIN waitlist w ON w.id = o.waitlist_id WHERE o.id = $1", [id]);
  return rows[0] ?? null;
}

/** Aceptar un espacio ofrecido: se vuelve a verificar la disponibilidad al reservar. */
export async function acceptOffer(tx: Tx, b: Business, offerId: string, clock?: Clock) {
  const { rows } = await tx.query(
    "SELECT o.*, w.customer_id, w.status AS w_status FROM offers o JOIN waitlist w ON w.id = o.waitlist_id WHERE o.id = $1 FOR UPDATE OF o", [offerId]);
  const o = rows[0];
  if (!o) throw new DomainError("not_found", "No encontramos este espacio.");
  if (o.status === "accepted") return { id: o.appointment_id as string, already: true };
  if (o.status !== "open") throw new DomainError("expired", "Este espacio ya no está disponible.");
  try {
    const r = await book(tx, b, {
      serviceId: o.service_id, barberId: o.barber_id, date: o.date, start: o.start_min,
      customer: { id: o.customer_id }, source: "offer", offerId, clock, status: "confirmed",
    });
    await tx.query("UPDATE appointments SET confirmed_via = 'link' WHERE id = $1", [r.id]);
    await tx.query("UPDATE offers SET status = 'accepted', appointment_id = $2 WHERE id = $1", [offerId, r.id]);
    await tx.query("UPDATE waitlist SET status = 'booked' WHERE id = $1", [o.waitlist_id]);
    return { id: r.id, token: r.token, already: false };
  } catch (e) {
    if (e instanceof DomainError && e.code === "slot_unavailable") {
      await tx.query("UPDATE offers SET status = 'expired' WHERE id = $1", [offerId]);
      return { id: null, unavailable: true as const, message: e.message, alternatives: (e.data.alternatives ?? []) as unknown[] };
    }
    throw e;
  }
}
