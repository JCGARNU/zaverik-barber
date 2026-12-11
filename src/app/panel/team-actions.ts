"use server";
import { redirect } from "next/navigation";
import { DomainError } from "@/core/errors";
import { addAbsence, createBarber, saveService, setSchedule, updateBarber, type DayPlan } from "@/core/team";
import { saveTemplate, TEMPLATE_KEYS, type TemplateKey } from "@/core/templates";
import { updateCustomer } from "@/core/customers";
import { withBusiness } from "@/lib/db";
import { normalizePhone, parseHHMM } from "@/lib/format";
import { requireStaff } from "@/lib/session";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const tm = (f: FormData, k: string) => { const v = s(f, k); return v ? parseHHMM(v) : null; };

async function run(f: FormData, to: string, ok: string, fn: (c: Awaited<ReturnType<typeof requireStaff>>) => Promise<unknown>, roles: ("owner" | "manager")[] = ["owner", "manager"]) {
  const c = await requireStaff(roles);
  const dest = s(f, "back") || to;
  try { await fn(c); } catch (e) {
    if (e instanceof DomainError) redirect(`${dest}${dest.includes("?") ? "&" : "?"}e=${encodeURIComponent(e.message)}`);
    throw e;
  }
  redirect(`${dest}${dest.includes("?") ? "&" : "?"}ok=${encodeURIComponent(ok)}`);
}

export async function createBarberAction(f: FormData) {
  const c = await requireStaff(["owner", "manager"]);
  const id = await withBusiness(c.business.id, (tx) => createBarber(tx, c.business.id, s(f, "name")));
  redirect(`/panel/equipo/${id}?ok=${encodeURIComponent("Barbero agregado. Ahora agrega su foto y horario.")}`);
}
export async function updateBarberAction(f: FormData) {
  const id = s(f, "id");
  await run(f, `/panel/equipo/${id}`, "Datos guardados", (c) => withBusiness(c.business.id, (tx) => updateBarber(tx, id, {
    name: s(f, "name"), bio: s(f, "bio") || null, active: f.get("active") === "on", serviceIds: f.getAll("services").map(String), businessId: c.business.id,
  })));
}
export async function scheduleAction(f: FormData) {
  const id = s(f, "id");
  const plan: DayPlan[] = [0, 1, 2, 3, 4, 5, 6].map((d) => ({
    weekday: d, on: f.get(`on${d}`) === "on", start: tm(f, `s${d}`) ?? 0, end: tm(f, `e${d}`) ?? 0, breakStart: tm(f, `bs${d}`), breakEnd: tm(f, `be${d}`),
  }));
  await run(f, `/panel/equipo/${id}`, "Horario guardado", (c) => withBusiness(c.business.id, (tx) => setSchedule(tx, c.business.id, id, plan)));
}
export async function absenceAction(f: FormData) {
  const id = s(f, "id");
  await run(f, `/panel/equipo/${id}`, "Ausencia registrada", (c) => withBusiness(c.business.id, (tx) => addAbsence(tx, c.business.id, id, {
    from: s(f, "from"), to: s(f, "to") || s(f, "from"), start: tm(f, "start"), end: tm(f, "end"), reason: s(f, "reason") || null,
  })));
}
export async function deleteAbsenceAction(f: FormData) {
  await run(f, `/panel/equipo`, "Ausencia eliminada", (c) => withBusiness(c.business.id, (tx) => tx.query("DELETE FROM barber_absences WHERE id = $1", [s(f, "absence")])));
}
export async function removePhotoAction(f: FormData) {
  const target = s(f, "target");
  const to = target.startsWith("barber:") ? `/panel/equipo/${target.slice(7)}` : "/panel/negocio";
  await run(f, to, "Foto quitada", (c) => withBusiness(c.business.id, async (tx) => {
    if (target.startsWith("barber:")) await tx.query("UPDATE barbers SET photo_media_id = NULL, photo_source_id = NULL, photo_crop = NULL, photo_url = NULL WHERE id = $1", [target.slice(7)]);
    else if (target === "cover") await tx.query("UPDATE businesses SET cover_media_id = NULL, cover_url = NULL WHERE id = $1", [c.business.id]);
    else if (target === "logo") await tx.query("UPDATE businesses SET logo_media_id = NULL WHERE id = $1", [c.business.id]);
  }));
}
export async function saveServiceAction(f: FormData) {
  const pesos = Number(s(f, "price").replace(/[^\d.]/g, ""));
  await run(f, "/panel/servicios", "Servicio guardado", (c) => withBusiness(c.business.id, (tx) => saveService(tx, c.business.id, {
    id: s(f, "id") || undefined, name: s(f, "name"), description: s(f, "description") || null, priceCents: Math.round(pesos * 100),
    durationMin: Number(s(f, "duration")), active: f.get("active") === "on", barberIds: f.getAll("barbers").map(String),
  })));
}
export async function saveTemplateAction(f: FormData) {
  const key = s(f, "key") as TemplateKey;
  await run(f, "/panel/mensajes", "Plantilla guardada", async (c) => {
    if (!TEMPLATE_KEYS.includes(key)) throw new DomainError("invalid_input", "Plantilla inválida.");
    await withBusiness(c.business.id, (tx) => saveTemplate(tx, c.business.id, key, s(f, "body")));
  });
}
export async function resetTemplateAction(f: FormData) {
  await run(f, "/panel/mensajes", "Plantilla restablecida", (c) => withBusiness(c.business.id, (tx) => tx.query("DELETE FROM templates WHERE key = $1", [s(f, "key")])));
}
export async function updateCustomerAction(f: FormData) {
  const id = s(f, "id");
  const freq = s(f, "freq");
  await run(f, `/panel/clientes/${id}`, "Cliente actualizado", (c) => withBusiness(c.business.id, (tx) => updateCustomer(tx, id, {
    inviteOptIn: f.get("optin") === "on", agreedFrequencyDays: freq ? Number(freq) : null, notes: s(f, "notes") || null,
  })));
}
export async function saveBusinessAction(f: FormData) {
  await run(f, "/panel/negocio", "Datos guardados", async (c) => {
    const wa = s(f, "whatsapp");
    const phone = wa ? normalizePhone(wa) : null;
    if (wa && !phone) throw new DomainError("invalid_input", "El WhatsApp debe tener 10 dígitos.");
    const hours: { d: number; o: number; c: number }[] = [];
    for (let d = 0; d < 7; d++) if (f.get(`on${d}`) === "on") {
      const o = tm(f, `o${d}`), cl = tm(f, `c${d}`);
      if (o == null || cl == null || cl <= o) throw new DomainError("invalid_input", "Revisa el horario de apertura.");
      hours.push({ d, o, c: cl });
    }
    try { new Intl.DateTimeFormat("es-MX", { timeZone: s(f, "timezone") }); } catch { throw new DomainError("invalid_input", "Zona horaria inválida."); }
    await withBusiness(c.business.id, async (tx) => {
      await tx.query(
        `UPDATE businesses SET name=$2, tagline=$3, address=$4, colonia=$5, city=$6, maps_url=$7, whatsapp=$8, timezone=$9,
           reminder_lead_hours=$10, return_lead_days=$11 WHERE id=$1`,
        [c.business.id, s(f, "name"), s(f, "tagline") || null, s(f, "address") || null, s(f, "colonia") || null, s(f, "city") || null, s(f, "maps") || null,
          phone ? `521${phone}` : null, s(f, "timezone"), Math.max(1, Number(s(f, "reminder")) || 24), Math.max(0, Number(s(f, "return")) || 2)]);
      await tx.query("DELETE FROM business_hours WHERE business_id = $1", [c.business.id]);
      for (const h of hours) await tx.query("INSERT INTO business_hours VALUES ($1,$2,$3,$4)", [c.business.id, h.d, h.o, h.c]);
    });
  }, ["owner"]);
}
