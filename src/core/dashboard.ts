import type { Tx } from "@/lib/db";
import { addDays, weekday } from "@/lib/format";

/** Lunes de la semana de una fecha. */
export function weekStart(date: string): string {
  const wd = weekday(date);
  return addDays(date, wd === 0 ? -6 : 1 - wd);
}

/**
 * Tablero semanal. Cada visita se cuenta una sola vez (por id de cita).
 * Invitaciones de regreso: envíos reportados, reservas atribuibles (cita creada desde el enlace de una invitación
 * cuyo envío se reportó) y visitas completadas de esas reservas, con su importe registrado.
 */
export async function weeklyDashboard(tx: Tx, monday: string, tz = "America/Mexico_City") {
  const sunday = addDays(monday, 6);
  const { rows: [m] } = await tx.query(
    `SELECT
       count(*) FILTER (WHERE source <> 'walkin')::int AS reservadas,
       count(*) FILTER (WHERE source = 'walkin')::int AS sin_cita,
       count(DISTINCT id) FILTER (WHERE status = 'completed')::int AS completadas,
       coalesce(sum(amount_cents) FILTER (WHERE status = 'completed'), 0)::int AS ingreso,
       count(*) FILTER (WHERE status = 'cancelled')::int AS canceladas,
       count(*) FILTER (WHERE status = 'no_show')::int AS ausencias,
       count(DISTINCT id) FILTER (WHERE offer_id IS NOT NULL AND status <> 'cancelled')::int AS reocupados
     FROM appointments WHERE date BETWEEN $1 AND $2`, [monday, sunday]);
  const { rows: [inv] } = await tx.query(
    `WITH sent AS (
       SELECT DISTINCT m.pending_id FROM message_log m JOIN pending_items p ON p.id = m.pending_id
       WHERE p.kind = 'return' AND m.template_key = 'return_invite'
     ), attributed AS (
       SELECT DISTINCT a.id, a.status, a.amount_cents, a.date, a.created_at FROM appointments a JOIN sent s ON s.pending_id = a.invite_pending_id
     )
     SELECT
       (SELECT count(*)::int FROM message_log m JOIN pending_items p ON p.id = m.pending_id
         WHERE p.kind = 'return' AND m.template_key = 'return_invite' AND (m.reported_at AT TIME ZONE $3)::date BETWEEN $1 AND $2) AS envios,
       (SELECT count(*)::int FROM attributed WHERE (created_at AT TIME ZONE $3)::date BETWEEN $1 AND $2) AS reservas,
       (SELECT count(*)::int FROM attributed WHERE status = 'completed' AND date BETWEEN $1 AND $2) AS visitas,
       (SELECT coalesce(sum(amount_cents),0)::int FROM attributed WHERE status = 'completed' AND date BETWEEN $1 AND $2) AS ingreso`,
    [monday, sunday, tz]);
  const { rows: byBarber } = await tx.query(
    `SELECT b.name, count(a.id) FILTER (WHERE a.status = 'completed')::int AS completadas,
            coalesce(sum(a.amount_cents) FILTER (WHERE a.status = 'completed'),0)::int AS ingreso
     FROM barbers b LEFT JOIN appointments a ON a.barber_id = b.id AND a.date BETWEEN $1 AND $2
     WHERE b.active GROUP BY b.id ORDER BY b.sort`, [monday, sunday]);
  return { monday, sunday, ...m, invitaciones: inv, byBarber };
}
