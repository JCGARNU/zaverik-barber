import { addDays } from "@/lib/format";
import { daysWithSlots, nextSlots, nowFor, slotsForDate } from "@/core/availability";
import type { Business } from "@/core/business";
import { listBarbers, listServices } from "@/core/catalog";
import { DomainError } from "@/core/errors";
import type { Tx } from "@/lib/db";

/** Barberos que realizan el servicio, con foto y próximo espacio. */
export async function catalogFor(tx: Tx, b: Business, serviceId: string | null, staff = false) {
  const clock = nowFor(b);
  const bb = staff ? { ...b, min_lead_min: 0 } : b;
  const services = await listServices(tx);
  const barbers = await listBarbers(tx);
  const svc = services.find((s) => s.id === serviceId) ?? null;
  const eligible = svc ? barbers.filter((x) => svc.barber_ids.includes(x.id)) : barbers;
  const next = svc ? await nextSlots(tx, bb, { duration: svc.duration_min, barberIds: eligible.map((x) => x.id), clock }) : new Map();
  return {
    today: clock.date,
    services: services.map((s) => ({ id: s.id, name: s.name, description: s.description, price_cents: s.price_cents, duration_min: s.duration_min, barber_ids: s.barber_ids })),
    barbers: eligible.map((x) => ({ id: x.id, name: x.name, photo: x.photo, bio: x.bio, next: next.get(x.id) ?? null })),
  };
}

export async function slotsFor(tx: Tx, b: Business, p: { serviceId: string; barber: string; date: string | null; staff?: boolean; excludeAppointmentId?: string }) {
  const clock = nowFor(b);
  const bb = p.staff ? { ...b, min_lead_min: 0 } : b;
  const services = await listServices(tx);
  const svc = services.find((s) => s.id === p.serviceId);
  if (!svc) throw new DomainError("not_found", "Servicio no encontrado.");
  const any = p.barber === "any";
  if (!any && !svc.barber_ids.includes(p.barber)) throw new DomainError("invalid_input", "Ese barbero no realiza este servicio.");
  const barberIds = any ? svc.barber_ids : [p.barber];
  const days = await daysWithSlots(tx, bb, { duration: svc.duration_min, barberIds, any, clock, days: 14, excludeAppointmentId: p.excludeAppointmentId });
  const date = p.date && p.date >= clock.date ? p.date : (days.find((d) => d.count > 0)?.date ?? clock.date);
  const slots = await slotsForDate(tx, bb, { date, duration: svc.duration_min, barberIds, any, clock, excludeAppointmentId: p.excludeAppointmentId });
  let nextDate: string | null = null;
  if (slots.length === 0) {
    const n = await nextSlots(tx, bb, { duration: svc.duration_min, barberIds, clock, fromDate: addDays(date, 1) });
    nextDate = [...n.values()].map((s) => s.date).sort()[0] ?? null;
  }
  return { today: clock.date, date, days, slots, nextDate, duration: svc.duration_min };
}
