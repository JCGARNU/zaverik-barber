import type { Tx } from "@/lib/db";
import { addDays, daysBetween, fechaLarga, hora, localToInstant, waLink } from "@/lib/format";
import type { Business } from "./business";
import { type Clock, dayModels, loadRange, nowFor } from "./availability";
import { cancel, confirm, manageToken, requestChange } from "./booking";
import { DomainError } from "./errors";
import { fits, median } from "./schedule";
import { type TemplateKey, getTemplates, render } from "./templates";
import { issueToken } from "./tokens";

export type PendingKind = "confirm" | "change" | "offer" | "return";
export const KIND_LABEL: Record<PendingKind, string> = {
  confirm: "Cita por confirmar", change: "Cambio solicitado", offer: "Espacio liberado", return: "Próxima visita sugerida",
};
export const KIND_ACTION: Record<PendingKind, string> = {
  confirm: "Preparar recordatorio", change: "Ofrecer horarios", offer: "Ofrecer espacio", return: "Preparar invitación",
};
const KIND_TEMPLATE: Record<PendingKind, TemplateKey> = { confirm: "reminder", change: "change", offer: "offer", return: "return_invite" };

const abs = (date: string, min: number) => daysBetween("2000-01-01", date) * 1440 + min;

async function upsert(tx: Tx, b: Business, p: { kind: PendingKind; key: string; customerId: string; appointmentId?: string | null; offerId?: string | null; serviceId?: string | null; barberId?: string | null; dueDate?: string | null }) {
  await tx.query(
    `INSERT INTO pending_items (business_id, kind, dedupe_key, customer_id, appointment_id, offer_id, service_id, barber_id, due_date)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (business_id, dedupe_key) DO NOTHING`,
    [b.id, p.kind, p.key, p.customerId, p.appointmentId ?? null, p.offerId ?? null, p.serviceId ?? null, p.barberId ?? null, p.dueDate ?? null]);
}

/** Datos de regreso de cada cliente que acepta invitaciones: intervalo (mediana con 3+ visitas, o frecuencia acordada). */
export async function returnCandidates(tx: Tx, clock: Clock) {
  const { rows } = await tx.query(
    `SELECT c.id AS customer_id, c.invite_opt_in, c.agreed_frequency_days, a.service_id,
            array_agg(a.date ORDER BY a.date) AS dates,
            (array_agg(a.barber_id ORDER BY a.date DESC))[1] AS last_barber_id,
            EXISTS (SELECT 1 FROM appointments f WHERE f.customer_id = c.id AND f.service_id = a.service_id
                    AND f.status IN ('booked','confirmed','in_service') AND f.date >= $1) AS has_future
     FROM customers c JOIN appointments a ON a.customer_id = c.id AND a.status = 'completed'
     GROUP BY c.id, a.service_id`, [clock.date]);
  return rows.map((r) => {
    const dates: string[] = [...new Set<string>(r.dates)];
    const gaps = dates.slice(1).map((d, i) => daysBetween(dates[i], d));
    const interval = dates.length >= 3 ? median(gaps) : r.agreed_frequency_days ?? null;
    const last = dates[dates.length - 1];
    return {
      customerId: r.customer_id as string, serviceId: r.service_id as string, barberId: r.last_barber_id as string,
      optIn: r.invite_opt_in as boolean, hasFuture: r.has_future as boolean, visits: dates.length, last,
      interval: interval as number | null, basis: dates.length >= 3 ? "mediana" as const : interval ? "acordada" as const : null,
      due: interval ? addDays(last, interval) : null,
    };
  });
}

/**
 * Genera y depura la bandeja. Idempotente: la clave anti-duplicado impide repetir tarjetas,
 * y las que pierden vigencia (cita confirmada, cancelada o pasada; espacio ocupado; invitaciones desactivadas) se retiran.
 */
export async function refreshPending(tx: Tx, b: Business, clock?: Clock) {
  const c = clock ?? nowFor(b);
  const nowAbs = abs(c.date, c.minutes);
  // Pospuestos que ya vencieron vuelven a la bandeja.
  await tx.query("UPDATE pending_items SET status = 'open', snooze_until = NULL WHERE status = 'snoozed' AND snooze_until <= now()");

  // 1. Citas por confirmar dentro de la anticipación.
  const { rows: booked } = await tx.query(
    "SELECT id, customer_id, service_id, barber_id, date, start_min FROM appointments WHERE status = 'booked' AND date BETWEEN $1 AND $2",
    [c.date, addDays(c.date, Math.ceil(b.reminder_lead_hours / 24) + 1)]);
  for (const a of booked) {
    const t = abs(a.date, a.start_min);
    if (t > nowAbs && t - nowAbs <= b.reminder_lead_hours * 60) {
      await upsert(tx, b, { kind: "confirm", key: `confirm:${a.id}`, customerId: a.customer_id, appointmentId: a.id, serviceId: a.service_id, barberId: a.barber_id });
    }
  }
  // 2. Cambios solicitados.
  const { rows: changes } = await tx.query(
    `SELECT id, customer_id, service_id, barber_id, extract(epoch FROM change_requested_at)::bigint AS at
     FROM appointments WHERE change_requested_at IS NOT NULL AND status IN ('booked','confirmed') AND date >= $1`, [c.date]);
  for (const a of changes) {
    await upsert(tx, b, { kind: "change", key: `change:${a.id}:${a.at}`, customerId: a.customer_id, appointmentId: a.id, serviceId: a.service_id, barberId: a.barber_id });
  }
  // 3. Espacios liberados con oferta abierta y vigente.
  const { rows: offers } = await tx.query(
    `SELECT o.id, o.barber_id, o.service_id, o.date, o.start_min, s.duration_min, w.customer_id
     FROM offers o JOIN waitlist w ON w.id = o.waitlist_id JOIN services s ON s.id = o.service_id WHERE o.status = 'open'`);
  for (const o of offers) {
    let valid = abs(o.date, o.start_min) > nowAbs;
    if (valid) {
      const day = dayModels(await loadRange(tx, o.date, o.date, { barberIds: [o.barber_id] }), o.date, c)[0];
      valid = !!day && fits(day, o.start_min, o.duration_min);
    }
    if (!valid) { await tx.query("UPDATE offers SET status = 'expired' WHERE id = $1", [o.id]); continue; }
    await upsert(tx, b, { kind: "offer", key: `offer:${o.id}`, customerId: o.customer_id, offerId: o.id, serviceId: o.service_id, barberId: o.barber_id });
  }
  // 4. Próxima visita sugerida.
  for (const r of await returnCandidates(tx, c)) {
    if (!r.optIn || r.hasFuture || !r.due) continue;
    if (daysBetween(c.date, r.due) > b.return_lead_days) continue;
    await upsert(tx, b, { kind: "return", key: `return:${r.customerId}:${r.serviceId}:${r.last}`, customerId: r.customerId, serviceId: r.serviceId, barberId: r.barberId, dueDate: r.due });
  }

  // Retirar lo que perdió vigencia.
  await tx.query(
    `UPDATE pending_items p SET status = CASE WHEN a.status = 'confirmed' THEN 'done' ELSE 'expired' END, resolved_at = now()
     FROM appointments a WHERE p.appointment_id = a.id AND p.kind = 'confirm' AND p.status IN ('open','snoozed','sent')
       AND (a.status <> 'booked' OR a.date < $1 OR (a.date = $1 AND a.start_min <= $2))`, [c.date, c.minutes]);
  await tx.query(
    `UPDATE pending_items p SET status = 'done', resolved_at = now()
     FROM appointments a WHERE p.appointment_id = a.id AND p.kind = 'change' AND p.status IN ('open','snoozed','sent')
       AND (a.change_requested_at IS NULL OR a.status NOT IN ('booked','confirmed') OR a.date < $1)`, [c.date]);
  await tx.query(
    `UPDATE pending_items p SET status = CASE WHEN o.status = 'accepted' THEN 'done' ELSE 'expired' END, resolved_at = now()
     FROM offers o WHERE p.offer_id = o.id AND p.kind = 'offer' AND p.status IN ('open','snoozed','sent') AND o.status <> 'open'`);
  const future = `EXISTS (SELECT 1 FROM appointments y WHERE y.customer_id = p.customer_id AND y.service_id = p.service_id
                     AND y.status IN ('booked','confirmed','in_service') AND y.date >= $1)`;
  await tx.query(
    `UPDATE pending_items p SET status = CASE WHEN ${future} THEN 'done' ELSE 'expired' END, resolved_at = now()
     FROM customers cu WHERE p.customer_id = cu.id AND p.kind = 'return' AND p.status IN ('open','snoozed','sent')
       AND (NOT cu.invite_opt_in OR ${future})`, [c.date]);
}

export type PendingCard = {
  id: string; kind: PendingKind; status: string; customer_id: string; customer_name: string; phone: string | null;
  appointment_id: string | null; offer_id: string | null; service_name: string | null; barber_name: string | null;
  date: string | null; start_min: number | null; due_date: string | null; snooze_until: Date | null; created_at: Date;
  appt_status: string | null; last_sent_at: Date | null;
};

export async function listPending(tx: Tx, statuses: string[]): Promise<PendingCard[]> {
  const { rows } = await tx.query(
    `SELECT p.id, p.kind, p.status, p.customer_id, cu.name AS customer_name, cu.phone, p.appointment_id, p.offer_id,
            s.name AS service_name, br.name AS barber_name, p.due_date, p.snooze_until, p.created_at,
            coalesce(a.date, o.date) AS date, coalesce(a.start_min, o.start_min) AS start_min, a.status AS appt_status,
            (SELECT max(reported_at) FROM message_log m WHERE m.pending_id = p.id) AS last_sent_at
     FROM pending_items p JOIN customers cu ON cu.id = p.customer_id
     LEFT JOIN appointments a ON a.id = p.appointment_id LEFT JOIN offers o ON o.id = p.offer_id
     LEFT JOIN services s ON s.id = coalesce(a.service_id, o.service_id, p.service_id)
     LEFT JOIN barbers br ON br.id = coalesce(a.barber_id, o.barber_id, p.barber_id)
     WHERE p.status = ANY($1)
     ORDER BY CASE p.kind WHEN 'offer' THEN 0 WHEN 'change' THEN 1 WHEN 'confirm' THEN 2 ELSE 3 END,
              coalesce(a.date, o.date, p.due_date), coalesce(a.start_min, o.start_min), p.created_at`, [statuses]);
  return rows;
}

export async function getPending(tx: Tx, id: string): Promise<PendingCard | null> {
  const { rows } = await tx.query("SELECT status FROM pending_items WHERE id = $1", [id]);
  if (!rows[0]) return null;
  return (await listPending(tx, [rows[0].status])).find((p) => p.id === id) ?? null;
}

export async function countOpen(tx: Tx): Promise<number> {
  const { rows } = await tx.query("SELECT count(*)::int AS n FROM pending_items WHERE status = 'open'");
  return rows[0].n;
}

/** Variables del mensaje y enlaces individuales nuevos (con vencimiento). */
export async function messageVars(tx: Tx, b: Business, p: { customerId: string; appointmentId?: string | null; offerId?: string | null; serviceId?: string | null; barberId?: string | null; pendingId?: string | null }, base: string) {
  const vars: Record<string, string> = { "barbería": b.name };
  const { rows: [cu] } = await tx.query("SELECT name, phone FROM customers WHERE id = $1", [p.customerId]);
  vars.nombre = cu.name.split(" ")[0];
  let date: string | null = null, start: number | null = null, serviceId = p.serviceId ?? null, barberId = p.barberId ?? null;
  if (p.appointmentId) {
    const { rows: [a] } = await tx.query("SELECT date, start_min, service_id, barber_id FROM appointments WHERE id = $1", [p.appointmentId]);
    ({ date, start_min: start, service_id: serviceId, barber_id: barberId } = a);
    const t = await manageToken(tx, b, p.appointmentId);
    vars.enlace_cita = `${base}/c/${t}`;
    vars.enlace_cambio = `${base}/c/${t}?cambiar=1`;
  }
  if (p.offerId) {
    const { rows: [o] } = await tx.query("SELECT date, start_min, service_id, barber_id FROM offers WHERE id = $1", [p.offerId]);
    ({ date, start_min: start, service_id: serviceId, barber_id: barberId } = o);
    const t = await issueToken(tx, b.id, { kind: "offer", offerId: p.offerId, customerId: p.customerId, expiresAt: localToInstant(b.timezone, o.date, o.start_min) });
    vars.enlace_espacio = `${base}/o/${t}`;
  }
  if (date !== null && start !== null) { vars["día"] = fechaLarga(date); vars.hora = hora(start); }
  if (serviceId) vars.servicio = (await tx.query("SELECT name FROM services WHERE id = $1", [serviceId])).rows[0]?.name ?? "";
  if (barberId) vars.barbero = (await tx.query("SELECT name FROM barbers WHERE id = $1", [barberId])).rows[0]?.name.split(" ")[0] ?? "";
  // Enlace de reserva: con invitación (atribuible) cuando nace de un pendiente de regreso.
  const inv = p.pendingId ? await issueToken(tx, b.id, {
    kind: "invite", customerId: p.customerId, serviceId: serviceId ?? undefined, barberId: barberId ?? undefined, messageId: p.pendingId,
    expiresAt: new Date(Date.now() + 14 * 86_400_000),
  }) : null;
  vars.enlace_reserva = inv ? `${base}/b/${b.slug}/reservar?inv=${inv}` : `${base}/b/${b.slug}`;
  return { vars, phone: cu.phone as string | null };
}

/** Texto final sugerido para una tarjeta de la bandeja. */
export async function prepareMessage(tx: Tx, b: Business, pendingId: string, base: string, templateKey?: TemplateKey) {
  const p = await getPending(tx, pendingId);
  if (!p) throw new DomainError("not_found", "Pendiente no encontrado.");
  const key = templateKey ?? KIND_TEMPLATE[p.kind];
  const { rows: [raw] } = await tx.query("SELECT service_id, barber_id FROM pending_items WHERE id = $1", [pendingId]);
  const { vars, phone } = await messageVars(tx, b, {
    customerId: p.customer_id, appointmentId: p.appointment_id, offerId: p.offer_id, serviceId: raw.service_id, barberId: raw.barber_id,
    pendingId: p.kind === "return" ? p.id : null,
  }, base);
  const tpl = await getTemplates(tx);
  return { card: p, templateKey: key, text: render(tpl[key], vars), phone };
}

export function whatsappUrl(phone: string, text: string) { return waLink(phone, text); }

/** El encargado reporta que sí envió el mensaje. Abrir el chat por sí solo nunca cuenta. */
export async function markSent(tx: Tx, b: Business, pendingId: string, p: { templateKey: string; body: string; userId: string | null }) {
  const { rows: [it] } = await tx.query("SELECT * FROM pending_items WHERE id = $1 FOR UPDATE", [pendingId]);
  if (!it) throw new DomainError("not_found", "Pendiente no encontrado.");
  await tx.query(
    `INSERT INTO message_log (business_id, pending_id, customer_id, appointment_id, template_key, body, reported_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7)`, [b.id, pendingId, it.customer_id, it.appointment_id, p.templateKey, p.body.slice(0, 2000), p.userId]);
  await tx.query("UPDATE pending_items SET status = 'sent', snooze_until = NULL WHERE id = $1", [pendingId]);
}

/** Registro de un mensaje suelto (contestación predefinida tras registrar una respuesta). */
export async function logMessage(tx: Tx, b: Business, p: { customerId: string; appointmentId: string | null; templateKey: string; body: string; userId: string | null }) {
  await tx.query(
    `INSERT INTO message_log (business_id, customer_id, appointment_id, template_key, body, reported_by) VALUES ($1,$2,$3,$4,$5,$6)`,
    [b.id, p.customerId, p.appointmentId, p.templateKey, p.body.slice(0, 2000), p.userId]);
}

export async function snooze(tx: Tx, id: string, hours: number) {
  await tx.query("UPDATE pending_items SET status = 'snoozed', snooze_until = now() + make_interval(hours => $2) WHERE id = $1 AND status IN ('open','sent')", [id, hours]);
}
export async function dismiss(tx: Tx, id: string) {
  await tx.query("UPDATE pending_items SET status = 'dismissed', resolved_at = now() WHERE id = $1 AND status IN ('open','snoozed','sent')", [id]);
}
export async function reopen(tx: Tx, id: string) {
  await tx.query("UPDATE pending_items SET status = 'open', snooze_until = NULL WHERE id = $1 AND status IN ('snoozed','sent')", [id]);
}

export type Response = "confirm" | "change" | "cancel";
export const RESPONSE_TEMPLATE: Record<Response, TemplateKey> = { confirm: "confirm_chat", change: "change", cancel: "cancelled" };

/** El cliente contestó directo en el chat: el encargado registra la respuesta y obtiene la contestación predefinida. */
export async function recordResponse(tx: Tx, b: Business, appointmentId: string, response: Response, base: string) {
  if (response === "confirm") await confirm(tx, b, appointmentId, "chat");
  else if (response === "change") await requestChange(tx, b, appointmentId, "staff");
  else await cancel(tx, b, appointmentId, "staff");
  await refreshPending(tx, b);
  const { rows: [a] } = await tx.query("SELECT customer_id FROM appointments WHERE id = $1", [appointmentId]);
  const { vars, phone } = await messageVars(tx, b, { customerId: a.customer_id, appointmentId }, base);
  const tpl = await getTemplates(tx);
  const key = RESPONSE_TEMPLATE[response];
  return { templateKey: key, text: render(tpl[key], vars), phone, customerId: a.customer_id as string };
}
