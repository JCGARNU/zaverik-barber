import type { Tx } from "@/lib/db";
import { addDays, localNow, weekday } from "@/lib/format";
import { now as clockNow } from "@/lib/clock";
import type { Business } from "./business";
import { type BarberDay, type Interval, firstAvailable, intersect, merge, slotStarts, subtract } from "./schedule";

export const ACTIVE = ["booked", "confirmed", "in_service"] as const;

type RangeData = {
  hours: { weekday: number; open_min: number; close_min: number }[];
  shifts: { barber_id: string; weekday: number; start_min: number; end_min: number; kind: string }[];
  absences: { barber_id: string; date_from: string; date_to: string; start_min: number | null; end_min: number | null }[];
  appts: { id: string; barber_id: string; date: string; start_min: number; end_min: number; status: string; delay_min: number }[];
  barbers: { id: string; sort: number }[];
};

export type Clock = { date: string; minutes: number };
export function nowFor(b: Business, at?: Date): Clock {
  return localNow(b.timezone, at ?? clockNow());
}

/** Carga horarios, ausencias y citas activas de un rango de fechas (una sola vez). */
export async function loadRange(tx: Tx, from: string, to: string, opts: { barberIds?: string[]; excludeAppointmentId?: string } = {}): Promise<RangeData> {
  const ids = opts.barberIds ?? null;
  // Una conexión no ejecuta consultas en paralelo: van en secuencia.
  const hours = await tx.query("SELECT weekday, open_min, close_min FROM business_hours");
  const shifts = await tx.query("SELECT barber_id, weekday, start_min, end_min, kind FROM barber_shifts WHERE $1::uuid[] IS NULL OR barber_id = ANY($1)", [ids]);
  const absences = await tx.query("SELECT barber_id, date_from, date_to, start_min, end_min FROM barber_absences WHERE date_to >= $1 AND date_from <= $2 AND ($3::uuid[] IS NULL OR barber_id = ANY($3))", [from, to, ids]);
  const appts = await tx.query(`SELECT id, barber_id, date, start_min, end_min, status, delay_min FROM appointments
              WHERE date BETWEEN $1 AND $2 AND status = ANY($3) AND ($4::uuid[] IS NULL OR barber_id = ANY($4))
                AND ($5::uuid IS NULL OR id <> $5)`, [from, to, ACTIVE, ids, opts.excludeAppointmentId ?? null]);
  const barbers = await tx.query("SELECT id, sort FROM barbers WHERE active AND ($1::uuid[] IS NULL OR id = ANY($1)) ORDER BY sort", [ids]);
  return { hours: hours.rows, shifts: shifts.rows, absences: absences.rows, appts: appts.rows, barbers: barbers.rows };
}

/** Modelo del día de cada barbero: turnos ∩ apertura − descansos − ausencias; ocupado = citas activas (+ retraso). */
export function dayModels(data: RangeData, date: string, clock: Clock): BarberDay[] {
  const wd = weekday(date);
  const open: Interval[] = data.hours.filter((h) => h.weekday === wd).map((h) => [h.open_min, h.close_min]);
  return data.barbers.map((b) => {
    const mine = data.shifts.filter((s) => s.barber_id === b.id && s.weekday === wd);
    const shifts: Interval[] = mine.filter((s) => s.kind === "work").map((s) => [s.start_min, s.end_min]);
    const breaks: Interval[] = mine.filter((s) => s.kind === "break").map((s) => [s.start_min, s.end_min]);
    const abs: Interval[] = data.absences
      .filter((a) => a.barber_id === b.id && a.date_from <= date && a.date_to >= date)
      .map((a) => [a.start_min ?? 0, a.end_min ?? 1440]);
    const work = subtract(intersect(shifts, open), [...breaks, ...abs]);
    const appts = data.appts.filter((a) => a.barber_id === b.id && a.date === date);
    const busy: Interval[] = appts.map((a) => {
      let end = a.end_min + a.delay_min;
      // Un servicio en curso que ya se pasó ocupa al menos 5 minutos más desde ahora.
      if (a.status === "in_service" && date === clock.date) end = Math.max(end, clock.minutes + 5);
      return [a.start_min, end] as Interval;
    });
    return {
      barberId: b.id, sort: b.sort, work, busy: merge(busy),
      bookedMinutes: appts.reduce((s, a) => s + (a.end_min - a.start_min), 0),
    };
  });
}

export function earliestFor(b: Business, date: string, clock: Clock): number | null {
  if (date < clock.date) return null;
  return date === clock.date ? clock.minutes + b.min_lead_min : 0;
}

export type Slot = { date: string; start: number; barberId: string };

/** Espacios de una fecha para un servicio: de un barbero o "Primero disponible" entre los habilitados. */
export async function slotsForDate(tx: Tx, b: Business, p: {
  date: string; duration: number; barberIds: string[]; any: boolean; clock?: Clock; excludeAppointmentId?: string;
}): Promise<Slot[]> {
  const clock = p.clock ?? nowFor(b);
  const earliest = earliestFor(b, p.date, clock);
  if (earliest === null || p.barberIds.length === 0) return [];
  if (p.date > addDays(clock.date, b.horizon_days)) return [];
  const data = await loadRange(tx, p.date, p.date, { barberIds: p.barberIds, excludeAppointmentId: p.excludeAppointmentId });
  const days = dayModels(data, p.date, clock);
  if (p.any) return firstAvailable(days, p.duration, b.slot_step_min, earliest).map((s) => ({ date: p.date, ...s }));
  return days.flatMap((d) => slotStarts(d, p.duration, b.slot_step_min, earliest).map((start) => ({ date: p.date, start, barberId: d.barberId })))
    .sort((x, y) => x.start - y.start);
}

/** Próximo espacio de cada barbero (y el más cercano entre todos) dentro del horizonte. */
export async function nextSlots(tx: Tx, b: Business, p: { duration: number; barberIds: string[]; clock?: Clock; fromDate?: string }) {
  const clock = p.clock ?? nowFor(b);
  const from = p.fromDate && p.fromDate > clock.date ? p.fromDate : clock.date;
  const to = addDays(clock.date, b.horizon_days);
  const data = await loadRange(tx, from, to, { barberIds: p.barberIds });
  const result = new Map<string, Slot>();
  for (let d = from; d <= to && result.size < p.barberIds.length; d = addDays(d, 1)) {
    const earliest = earliestFor(b, d, clock)!;
    for (const day of dayModels(data, d, clock)) {
      if (result.has(day.barberId)) continue;
      const s = slotStarts(day, p.duration, b.slot_step_min, earliest)[0];
      if (s !== undefined) result.set(day.barberId, { date: d, start: s, barberId: day.barberId });
    }
  }
  return result;
}

/** Días con al menos un espacio (para la tira de fechas). */
export async function daysWithSlots(tx: Tx, b: Business, p: { duration: number; barberIds: string[]; any: boolean; clock?: Clock; days?: number; excludeAppointmentId?: string }) {
  const clock = p.clock ?? nowFor(b);
  const to = addDays(clock.date, Math.min(p.days ?? b.horizon_days, b.horizon_days));
  const data = await loadRange(tx, clock.date, to, { barberIds: p.barberIds, excludeAppointmentId: p.excludeAppointmentId });
  const out: { date: string; count: number }[] = [];
  for (let d = clock.date; d <= to; d = addDays(d, 1)) {
    const earliest = earliestFor(b, d, clock)!;
    const days = dayModels(data, d, clock);
    const n = p.any ? firstAvailable(days, p.duration, b.slot_step_min, earliest).length
      : days.reduce((s, x) => s + slotStarts(x, p.duration, b.slot_step_min, earliest).length, 0);
    out.push({ date: d, count: n });
  }
  return out;
}
