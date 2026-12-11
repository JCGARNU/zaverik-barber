import type { Tx } from "@/lib/db";
import { DomainError } from "./errors";

export async function createBarber(tx: Tx, businessId: string, name: string) {
  const n = name.trim().slice(0, 60);
  if (!n) throw new DomainError("invalid_input", "Escribe el nombre visible.");
  const { rows } = await tx.query(
    "INSERT INTO barbers (business_id, name, sort) VALUES ($1,$2,(SELECT coalesce(max(sort),0)+1 FROM barbers)) RETURNING id", [businessId, n]);
  return rows[0].id as string;
}

export async function updateBarber(tx: Tx, id: string, p: { name: string; bio: string | null; active: boolean; serviceIds: string[]; businessId: string }) {
  const n = p.name.trim().slice(0, 60);
  if (!n) throw new DomainError("invalid_input", "Escribe el nombre visible.");
  await tx.query("UPDATE barbers SET name = $2, bio = $3, active = $4 WHERE id = $1", [id, n, p.bio, p.active]);
  await tx.query("DELETE FROM barber_services WHERE barber_id = $1", [id]);
  for (const s of p.serviceIds) await tx.query("INSERT INTO barber_services (business_id, barber_id, service_id) VALUES ($1,$2,$3)", [p.businessId, id, s]);
}

export type DayPlan = { weekday: number; on: boolean; start: number; end: number; breakStart: number | null; breakEnd: number | null };
export async function setSchedule(tx: Tx, businessId: string, barberId: string, plan: DayPlan[]) {
  for (const d of plan) {
    if (!d.on) continue;
    if (!(d.end > d.start)) throw new DomainError("invalid_input", "La salida debe ser después de la entrada.");
    if (d.breakStart != null && d.breakEnd != null && !(d.breakEnd > d.breakStart && d.breakStart >= d.start && d.breakEnd <= d.end))
      throw new DomainError("invalid_input", "El descanso debe quedar dentro del turno.");
  }
  await tx.query("DELETE FROM barber_shifts WHERE barber_id = $1", [barberId]);
  for (const d of plan.filter((x) => x.on)) {
    await tx.query("INSERT INTO barber_shifts (business_id, barber_id, weekday, start_min, end_min, kind) VALUES ($1,$2,$3,$4,$5,'work')", [businessId, barberId, d.weekday, d.start, d.end]);
    if (d.breakStart != null && d.breakEnd != null)
      await tx.query("INSERT INTO barber_shifts (business_id, barber_id, weekday, start_min, end_min, kind) VALUES ($1,$2,$3,$4,$5,'break')", [businessId, barberId, d.weekday, d.breakStart, d.breakEnd]);
  }
}

export async function addAbsence(tx: Tx, businessId: string, barberId: string, p: { from: string; to: string; start: number | null; end: number | null; reason: string | null }) {
  if (!p.from || !p.to || p.to < p.from) throw new DomainError("invalid_input", "Revisa las fechas de la ausencia.");
  if ((p.start == null) !== (p.end == null) || (p.start != null && p.end! <= p.start)) throw new DomainError("invalid_input", "Revisa el horario de la ausencia.");
  await tx.query("INSERT INTO barber_absences (business_id, barber_id, date_from, date_to, start_min, end_min, reason) VALUES ($1,$2,$3,$4,$5,$6,$7)",
    [businessId, barberId, p.from, p.to, p.start, p.end, p.reason]);
}

export async function saveService(tx: Tx, businessId: string, p: { id?: string; name: string; description: string | null; priceCents: number; durationMin: number; active: boolean; barberIds: string[] }) {
  if (!p.name.trim()) throw new DomainError("invalid_input", "Escribe el nombre del servicio.");
  if (!Number.isInteger(p.priceCents) || p.priceCents < 0) throw new DomainError("invalid_input", "Precio inválido.");
  if (!Number.isInteger(p.durationMin) || p.durationMin < 5 || p.durationMin > 480) throw new DomainError("invalid_input", "La duración debe estar entre 5 y 480 minutos.");
  let id = p.id;
  if (id) {
    await tx.query("UPDATE services SET name=$2, description=$3, price_cents=$4, duration_min=$5, active=$6 WHERE id=$1", [id, p.name.trim(), p.description, p.priceCents, p.durationMin, p.active]);
  } else {
    id = (await tx.query("INSERT INTO services (business_id, name, description, price_cents, duration_min, active, sort) VALUES ($1,$2,$3,$4,$5,$6,(SELECT coalesce(max(sort),0)+1 FROM services)) RETURNING id",
      [businessId, p.name.trim(), p.description, p.priceCents, p.durationMin, p.active])).rows[0].id as string;
  }
  await tx.query("DELETE FROM barber_services WHERE service_id = $1", [id]);
  for (const b of p.barberIds) await tx.query("INSERT INTO barber_services (business_id, barber_id, service_id) VALUES ($1,$2,$3)", [businessId, b, id]);
  return id;
}

/** Guarda una imagen optimizada (WebP/JPEG generada en el celular) y devuelve su id. */
export async function saveMedia(tx: Tx, businessId: string, bytes: Buffer, mime: string, width: number, height: number) {
  if (!["image/webp", "image/jpeg", "image/png"].includes(mime)) throw new DomainError("invalid_input", "Formato de imagen no permitido.");
  if (bytes.length > 2_000_000) throw new DomainError("invalid_input", "La imagen es demasiado pesada.");
  const { rows } = await tx.query("INSERT INTO media (business_id, mime, bytes, width, height) VALUES ($1,$2,$3,$4,$5) RETURNING id", [businessId, mime, bytes, width, height]);
  return rows[0].id as string;
}
