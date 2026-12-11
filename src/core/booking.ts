import type { Tx } from "@/lib/db";
import { addDays, localToInstant, normalizePhone } from "@/lib/format";
import { type Business } from "./business";
import { type Clock, type Slot, dayModels, loadRange, nextSlots, nowFor, slotsForDate } from "./availability";
import { getService } from "./catalog";
import { DomainError } from "./errors";
import { fits } from "./schedule";
import { issueToken } from "./tokens";
import { matchFreedSlot } from "./waitlist";

export type Source = "web" | "counter" | "phone" | "walkin" | "offer" | "invite";
export type Actor = "customer" | "staff" | "system";

export async function logEvent(tx: Tx, businessId: string, appointmentId: string, kind: string, actor: Actor, data: Record<string, unknown> = {}) {
  await tx.query("INSERT INTO appointment_events (business_id, appointment_id, kind, actor, data) VALUES ($1,$2,$3,$4,$5)",
    [businessId, appointmentId, kind, actor, data]);
}

/** Cliente por celular (o nuevo si no hay celular). Respeta la elección explícita de invitaciones. */
export async function upsertCustomer(tx: Tx, businessId: string, c: { name: string; phone?: string | null; inviteOptIn?: boolean }): Promise<string> {
  const name = c.name.trim().slice(0, 80);
  if (!name) throw new DomainError("invalid_input", "Escribe tu nombre.");
  const phone = c.phone ? normalizePhone(c.phone) : null;
  if (c.phone && !phone) throw new DomainError("invalid_input", "El celular debe tener 10 dígitos.");
  if (phone) {
    const { rows } = await tx.query(
      `INSERT INTO customers (business_id, name, phone, invite_opt_in) VALUES ($1,$2,$3,$4)
       ON CONFLICT (business_id, phone) WHERE phone IS NOT NULL
       DO UPDATE SET invite_opt_in = coalesce($5, customers.invite_opt_in)
       RETURNING id`, [businessId, name, phone, c.inviteOptIn ?? false, c.inviteOptIn ?? null]);
    return rows[0].id;
  }
  const { rows } = await tx.query("INSERT INTO customers (business_id, name, invite_opt_in) VALUES ($1,$2,false) RETURNING id", [businessId, name]);
  return rows[0].id;
}

async function eligibleBarbers(tx: Tx, serviceId: string): Promise<string[]> {
  const { rows } = await tx.query(
    "SELECT b.id FROM barber_services bs JOIN barbers b ON b.id = bs.barber_id WHERE bs.service_id = $1 AND b.active ORDER BY b.sort", [serviceId]);
  return rows.map((r) => r.id);
}

/** Alternativas cuando un espacio ya no está: más horarios del mismo barbero y otros barberos cerca de esa hora. */
export async function alternatives(tx: Tx, b: Business, p: { serviceId: string; date: string; start: number; barberId: string | null; clock: Clock; excludeAppointmentId?: string }): Promise<Slot[]> {
  const svc = await getService(tx, p.serviceId);
  if (!svc) return [];
  const all = await eligibleBarbers(tx, p.serviceId);
  const sameDay = await slotsForDate(tx, b, { date: p.date, duration: svc.duration_min, barberIds: all, any: false, clock: p.clock, excludeAppointmentId: p.excludeAppointmentId });
  const near = sameDay.filter((s) => Math.abs(s.start - p.start) <= 120);
  const mine = p.barberId ? near.filter((s) => s.barberId === p.barberId).slice(0, 4) : [];
  const others = near.filter((s) => s.barberId !== p.barberId).sort((x, y) => Math.abs(x.start - p.start) - Math.abs(y.start - p.start)).slice(0, 4);
  let out = [...mine, ...others];
  if (out.length === 0) {
    const next = await nextSlots(tx, b, { duration: svc.duration_min, barberIds: p.barberId ? [p.barberId] : all, clock: p.clock, fromDate: addDays(p.date, 1) });
    out = [...next.values()];
  }
  return out.sort((x, y) => x.date.localeCompare(y.date) || x.start - y.start);
}

function isOverlap(e: unknown) { return (e as { code?: string })?.code === "23P01"; }

export type BookInput = {
  serviceId: string; barberId: string | null; date: string; start: number;
  customer: { name: string; phone?: string | null; inviteOptIn?: boolean } | { id: string };
  source: Source; idempotencyKey?: string | null; offerId?: string | null; invitePendingId?: string | null;
  /** El mostrador puede reservar sin la anticipación mínima. */
  staff?: boolean; clock?: Clock; status?: "booked" | "confirmed";
};

/**
 * Reserva. Bloquea a los barberos candidatos, vuelve a calcular la disponibilidad en el servidor e inserta.
 * La restricción de exclusión de la tabla es la garantía final: si dos llegan a la vez, solo una cita se guarda.
 */
export async function book(tx: Tx, b: Business, input: BookInput): Promise<{ id: string; token: string; barberId: string }> {
  if (input.idempotencyKey) {
    const { rows } = await tx.query("SELECT id, barber_id FROM appointments WHERE idempotency_key = $1", [input.idempotencyKey]);
    if (rows[0]) {
      const token = await manageToken(tx, b, rows[0].id);
      return { id: rows[0].id, token, barberId: rows[0].barber_id };
    }
  }
  const clock = input.clock ?? nowFor(b);
  const svc = await getService(tx, input.serviceId);
  if (!svc || !svc.active) throw new DomainError("not_found", "Ese servicio ya no está disponible.");
  const eligible = await eligibleBarbers(tx, svc.id);
  const candidates = input.barberId ? eligible.filter((id) => id === input.barberId) : eligible;
  if (candidates.length === 0) throw new DomainError("invalid_input", "Ese barbero no realiza este servicio.");
  // Bloqueo en orden fijo para que dos reservas simultáneas se formen en fila y no se crucen.
  await tx.query("SELECT id FROM barbers WHERE id = ANY($1) ORDER BY id FOR UPDATE", [candidates]);
  const effClock = input.staff ? clock : clock;
  const bb = input.staff ? { ...b, min_lead_min: 0 } : b;
  const slots = await slotsForDate(tx, bb, { date: input.date, duration: svc.duration_min, barberIds: candidates, any: !input.barberId, clock: effClock });
  const slot = slots.find((s) => s.start === input.start);
  const unavailable = async () => new DomainError("slot_unavailable", "Ese horario se acaba de ocupar. Elige otra opción:", {
    alternatives: await alternatives(tx, b, { serviceId: svc.id, date: input.date, start: input.start, barberId: input.barberId, clock }),
  });
  if (!slot) throw await unavailable();

  const customerId = "id" in input.customer ? input.customer.id : await upsertCustomer(tx, b.id, input.customer);
  await tx.query("SAVEPOINT book");
  let id: string;
  try {
    const { rows } = await tx.query(
      `INSERT INTO appointments (business_id, customer_id, barber_id, service_id, date, start_min, end_min, status, price_cents, source,
                                 chose_any, idempotency_key, offer_id, invite_pending_id, confirmed_at, confirmed_via)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14, CASE WHEN $8 = 'confirmed' THEN now() END, CASE WHEN $8 = 'confirmed' THEN 'staff' END)
       RETURNING id`,
      [b.id, customerId, slot.barberId, svc.id, input.date, slot.start, slot.start + svc.duration_min, input.status ?? "booked", svc.price_cents,
        input.source, !input.barberId, input.idempotencyKey ?? null, input.offerId ?? null, input.invitePendingId ?? null]);
    id = rows[0].id;
  } catch (e) {
    await tx.query("ROLLBACK TO SAVEPOINT book");
    if (isOverlap(e)) throw await unavailable();
    throw e;
  }
  await tx.query("RELEASE SAVEPOINT book");
  await logEvent(tx, b.id, id, "created", input.source === "web" || input.source === "offer" || input.source === "invite" ? "customer" : "staff",
    { barberId: slot.barberId, date: input.date, start: slot.start, source: input.source });
  const token = await manageToken(tx, b, id);
  return { id, token, barberId: slot.barberId };
}

/** Enlace de gestión: vence al terminar el día siguiente a la cita. */
export async function manageToken(tx: Tx, b: Business, appointmentId: string): Promise<string> {
  const { rows } = await tx.query("SELECT date, customer_id FROM appointments WHERE id = $1", [appointmentId]);
  const exp = localToInstant(b.timezone, addDays(rows[0].date, 1), 1439);
  return issueToken(tx, b.id, { kind: "manage", appointmentId, customerId: rows[0].customer_id, expiresAt: exp });
}

export type Appointment = {
  id: string; customer_id: string; barber_id: string; service_id: string; date: string; start_min: number; end_min: number;
  status: string; price_cents: number; amount_cents: number | null; source: string; chose_any: boolean; delay_min: number;
  confirmed_via: string | null; change_requested_at: Date | null; offer_id: string | null; invite_pending_id: string | null;
};

async function lockAppointment(tx: Tx, id: string): Promise<Appointment> {
  const { rows } = await tx.query("SELECT * FROM appointments WHERE id = $1 FOR UPDATE", [id]);
  if (!rows[0]) throw new DomainError("not_found", "No encontramos esa cita.");
  return rows[0];
}

/**
 * Cambio de horario: se actualiza la misma cita en una sola transacción.
 * Si el nuevo espacio ya no está, se revierte y la cita original sigue apartada.
 */
export async function reschedule(tx: Tx, b: Business, id: string, p: { date: string; start: number; barberId: string | null; actor: Actor; clock?: Clock }) {
  const clock = p.clock ?? nowFor(b);
  const a = await lockAppointment(tx, id);
  if (!["booked", "confirmed"].includes(a.status)) throw new DomainError("not_allowed", "Esta cita ya no se puede cambiar.");
  const svc = (await getService(tx, a.service_id))!;
  const eligible = await eligibleBarbers(tx, svc.id);
  const candidates = p.barberId ? eligible.filter((x) => x === p.barberId) : eligible;
  await tx.query("SELECT id FROM barbers WHERE id = ANY($1) ORDER BY id FOR UPDATE", [candidates]);
  const bb = p.actor === "staff" ? { ...b, min_lead_min: 0 } : b;
  const slots = await slotsForDate(tx, bb, { date: p.date, duration: svc.duration_min, barberIds: candidates, any: !p.barberId, clock, excludeAppointmentId: id });
  const slot = slots.find((s) => s.start === p.start);
  const unavailable = async () => new DomainError("slot_unavailable", "Ese horario ya no está disponible. Tu cita original sigue apartada.", {
    alternatives: await alternatives(tx, b, { serviceId: svc.id, date: p.date, start: p.start, barberId: p.barberId, clock, excludeAppointmentId: id }),
  });
  if (!slot) throw await unavailable();
  await tx.query("SAVEPOINT resched");
  try {
    await tx.query(
      `UPDATE appointments SET date = $2, start_min = $3, end_min = $4, barber_id = $5, change_requested_at = NULL, delay_min = 0,
         status = CASE WHEN $6 = 'customer' THEN 'confirmed' ELSE status END,
         confirmed_via = CASE WHEN $6 = 'customer' THEN 'link' ELSE confirmed_via END,
         confirmed_at = CASE WHEN $6 = 'customer' THEN now() ELSE confirmed_at END
       WHERE id = $1`, [id, p.date, slot.start, slot.start + svc.duration_min, slot.barberId, p.actor]);
  } catch (e) {
    await tx.query("ROLLBACK TO SAVEPOINT resched");
    if (isOverlap(e)) throw await unavailable();
    throw e;
  }
  await tx.query("RELEASE SAVEPOINT resched");
  await logEvent(tx, b.id, id, "rescheduled", p.actor, { from: { date: a.date, start: a.start_min, barberId: a.barber_id }, to: { date: p.date, start: slot.start, barberId: slot.barberId } });
  // El hueco que dejó la cita original puede servirle a alguien en Avísame.
  await matchFreedSlot(tx, b, { barberId: a.barber_id, date: a.date, start: a.start_min, end: a.end_min, sourceAppointmentId: id, clock });
  return { barberId: slot.barberId, start: slot.start, date: p.date };
}

export async function confirm(tx: Tx, b: Business, id: string, via: "link" | "chat" | "staff") {
  const a = await lockAppointment(tx, id);
  if (a.status === "confirmed") return a;
  if (a.status !== "booked") throw new DomainError("not_allowed", "Esta cita ya no se puede confirmar.");
  await tx.query("UPDATE appointments SET status = 'confirmed', confirmed_via = $2, confirmed_at = now() WHERE id = $1", [id, via]);
  await logEvent(tx, b.id, id, "confirmed", via === "link" ? "customer" : "staff", { via });
  return { ...a, status: "confirmed" };
}

export async function requestChange(tx: Tx, b: Business, id: string, actor: Actor) {
  const a = await lockAppointment(tx, id);
  if (!["booked", "confirmed"].includes(a.status)) throw new DomainError("not_allowed", "Esta cita ya no se puede cambiar.");
  await tx.query("UPDATE appointments SET change_requested_at = coalesce(change_requested_at, now()) WHERE id = $1", [id]);
  await logEvent(tx, b.id, id, "change_requested", actor);
}

export async function cancel(tx: Tx, b: Business, id: string, by: "customer" | "staff", clock?: Clock) {
  const a = await lockAppointment(tx, id);
  if (a.status === "cancelled") return a; // repetir no hace nada
  if (!["booked", "confirmed"].includes(a.status)) throw new DomainError("not_allowed", "Esta cita ya no se puede cancelar.");
  await tx.query("UPDATE appointments SET status = 'cancelled', cancelled_at = now(), cancelled_by = $2 WHERE id = $1", [id, by]);
  await logEvent(tx, b.id, id, "cancelled", by);
  await matchFreedSlot(tx, b, { barberId: a.barber_id, date: a.date, start: a.start_min, end: a.end_min, sourceAppointmentId: id, clock: clock ?? nowFor(b) });
  return { ...a, status: "cancelled" };
}

export async function startService(tx: Tx, b: Business, id: string, clock?: Clock) {
  const c = clock ?? nowFor(b);
  const a = await lockAppointment(tx, id);
  if (!["booked", "confirmed"].includes(a.status)) throw new DomainError("not_allowed", "Este servicio no se puede iniciar.");
  // Si empieza tarde, el retraso extiende su fin para que la fila y la agenda se recalculen.
  const late = a.date === c.date ? Math.max(0, c.minutes - a.start_min) : 0;
  await tx.query("UPDATE appointments SET status = 'in_service', started_at = now(), delay_min = greatest(delay_min, $2) WHERE id = $1", [id, late]);
  await logEvent(tx, b.id, id, "started", "staff", { late });
}

export async function finishService(tx: Tx, b: Business, id: string, amountCents: number | null, clock?: Clock) {
  const c = clock ?? nowFor(b);
  const a = await lockAppointment(tx, id);
  if (!["in_service", "booked", "confirmed"].includes(a.status)) throw new DomainError("not_allowed", "Este servicio ya se cerró.");
  const amount = amountCents ?? a.price_cents;
  if (!Number.isInteger(amount) || amount < 0) throw new DomainError("invalid_input", "Importe inválido.");
  // Terminar antes libera el tiempo que sobra.
  const end = a.date === c.date && c.minutes > a.start_min && c.minutes < a.end_min + a.delay_min ? c.minutes : null;
  await tx.query(`UPDATE appointments SET status = 'completed', finished_at = now(), amount_cents = $2,
                  started_at = coalesce(started_at, now()) WHERE id = $1`, [id, amount]);
  await logEvent(tx, b.id, id, "completed", "staff", { amount, endedAt: end });
}

export async function addDelay(tx: Tx, b: Business, id: string, minutes: number) {
  const a = await lockAppointment(tx, id);
  if (!["booked", "confirmed", "in_service"].includes(a.status)) throw new DomainError("not_allowed", "No aplica.");
  await tx.query("UPDATE appointments SET delay_min = delay_min + $2 WHERE id = $1", [id, minutes]);
  await logEvent(tx, b.id, id, "delayed", "staff", { minutes });
}

export async function markNoShow(tx: Tx, b: Business, id: string) {
  const a = await lockAppointment(tx, id);
  if (!["booked", "confirmed"].includes(a.status)) throw new DomainError("not_allowed", "No aplica.");
  await tx.query("UPDATE appointments SET status = 'no_show' WHERE id = $1", [id]);
  await logEvent(tx, b.id, id, "no_show", "staff");
}

/** Cita inmediata para quien estaba en fila (empieza ahora con el barbero indicado). */
export async function startWalkin(tx: Tx, b: Business, walkinId: string, barberId: string, clock?: Clock) {
  const c = clock ?? nowFor(b);
  const { rows } = await tx.query("SELECT * FROM walkins WHERE id = $1 FOR UPDATE", [walkinId]);
  const w = rows[0];
  if (!w || w.status !== "waiting") throw new DomainError("not_allowed", "Esta persona ya no está en fila.");
  const svc = (await getService(tx, w.service_id))!;
  if (!svc.barber_ids.includes(barberId)) throw new DomainError("invalid_input", "Ese barbero no realiza este servicio.");
  await tx.query("SELECT id FROM barbers WHERE id = $1 FOR UPDATE", [barberId]);
  const data = await loadRange(tx, c.date, c.date, { barberIds: [barberId] });
  const day = dayModels(data, c.date, c)[0];
  // Si el barbero ya terminó antes de lo previsto, su servicio anterior ya no ocupa la agenda.
  if (!day || !fits(day, c.minutes, svc.duration_min)) {
    throw new DomainError("slot_unavailable", "Con este barbero no alcanza a terminar antes de su siguiente cita o su descanso.");
  }
  const customerId = w.customer_id ?? await upsertCustomer(tx, b.id, { name: w.name, phone: w.phone });
  const { rows: [ap] } = await tx.query(
    `INSERT INTO appointments (business_id, customer_id, barber_id, service_id, date, start_min, end_min, status, price_cents, source, started_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'in_service',$8,'walkin', now()) RETURNING id`,
    [b.id, customerId, barberId, svc.id, c.date, c.minutes, c.minutes + svc.duration_min, svc.price_cents]);
  await tx.query("UPDATE walkins SET status = 'started', appointment_id = $2, customer_id = $3 WHERE id = $1", [walkinId, ap.id, customerId]);
  await logEvent(tx, b.id, ap.id, "started", "staff", { walkin: walkinId });
  return ap.id as string;
}
