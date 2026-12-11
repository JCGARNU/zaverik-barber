import type { Tx } from "@/lib/db";
import { normalizePhone } from "@/lib/format";
import type { Business } from "./business";
import { type Clock, dayModels, loadRange, nowFor } from "./availability";
import { listServices } from "./catalog";
import { DomainError } from "./errors";
import { type QueueEntry, estimateNew, simulateQueue } from "./schedule";

export type WalkinRow = {
  id: string; name: string; phone: string | null; service_id: string; service_name: string; duration_min: number;
  preferred_barber_id: string | null; created_at: Date;
};

export type QueueView = {
  clock: Clock;
  waiting: (WalkinRow & { barberId: string | null; start: number | null; waitMin: number | null })[];
};

async function model(tx: Tx, b: Business, clock: Clock) {
  const data = await loadRange(tx, clock.date, clock.date);
  const days = dayModels(data, clock.date, clock);
  const services = await listServices(tx, { all: true });
  const { rows } = await tx.query(
    `SELECT w.id, w.name, w.phone, w.service_id, s.name AS service_name, s.duration_min, w.preferred_barber_id, w.created_at
     FROM walkins w JOIN services s ON s.id = w.service_id
     WHERE w.date = $1 AND w.status = 'waiting' ORDER BY w.created_at`, [clock.date]);
  const queue: QueueEntry[] = rows.map((w: WalkinRow) => ({
    id: w.id, duration: w.duration_min, preferredBarberId: w.preferred_barber_id,
    eligible: services.find((s) => s.id === w.service_id)?.barber_ids ?? [],
  }));
  return { days, services, rows: rows as WalkinRow[], queue };
}

/** Fila actual con la hora estimada de cada persona. */
export async function queueView(tx: Tx, b: Business, clock?: Clock): Promise<QueueView> {
  const c = clock ?? nowFor(b);
  const { days, rows, queue } = await model(tx, b, c);
  const { placements } = simulateQueue(days, c.minutes, queue);
  return {
    clock: c,
    waiting: rows.map((r, i) => ({
      ...r, barberId: placements[i].barberId, start: placements[i].start,
      waitMin: placements[i].start === null ? null : placements[i].start! - c.minutes,
    })),
  };
}

/** Cuánto espera alguien nuevo: por cada barbero que hace el servicio, la primera hora en que cabe completo. */
export async function estimateForNew(tx: Tx, b: Business, serviceId: string, preferredBarberId: string | null, clock?: Clock) {
  const c = clock ?? nowFor(b);
  const { days, services, queue } = await model(tx, b, c);
  const svc = services.find((s) => s.id === serviceId);
  if (!svc) throw new DomainError("not_found", "Servicio no encontrado.");
  const options = estimateNew(days, c.minutes, queue, svc.duration_min, svc.barber_ids);
  const best = options.find((o) => o.start !== null) ?? null;
  const preferred = preferredBarberId ? options.find((o) => o.barberId === preferredBarberId) ?? null : null;
  return { clock: c, duration: svc.duration_min, options, best, preferred };
}

export async function addWalkin(tx: Tx, b: Business, p: { name: string; phone?: string | null; serviceId: string; preferredBarberId: string | null; clock?: Clock }) {
  const c = p.clock ?? nowFor(b);
  const name = p.name.trim().slice(0, 60);
  if (!name) throw new DomainError("invalid_input", "Escribe un nombre o alias.");
  const phone = p.phone ? normalizePhone(p.phone) : null;
  if (p.phone && !phone) throw new DomainError("invalid_input", "El celular debe tener 10 dígitos.");
  const { rows } = await tx.query(
    "INSERT INTO walkins (business_id, date, name, phone, service_id, preferred_barber_id) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
    [b.id, c.date, name, phone, p.serviceId, p.preferredBarberId]);
  return rows[0].id as string;
}

export async function leaveQueue(tx: Tx, id: string) {
  await tx.query("UPDATE walkins SET status = 'left' WHERE id = $1 AND status = 'waiting'", [id]);
}
