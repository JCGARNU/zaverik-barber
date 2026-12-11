import type { Tx } from "@/lib/db";

export const TEMPLATE_KEYS = ["reminder", "confirm_chat", "change", "offer", "return_invite", "cancelled"] as const;
export type TemplateKey = (typeof TEMPLATE_KEYS)[number];

export const TEMPLATE_LABEL: Record<TemplateKey, string> = {
  reminder: "Recordatorio",
  confirm_chat: "Confirmación por chat",
  change: "Cambio de horario",
  offer: "Espacio disponible",
  return_invite: "Invitación de regreso",
  cancelled: "Cancelación registrada",
};

export const DEFAULT_TEMPLATES: Record<TemplateKey, string> = {
  reminder: "Hola, {nombre} 💈 Te esperamos el {día} a las {hora} para {servicio} con {barbero} en {barbería}. Puedes confirmar, cambiar o cancelar aquí: {enlace_cita}. Si prefieres contestar por aquí, responde Confirmo, Quiero cambiarla o Cancelar.",
  confirm_chat: "¡Listo, {nombre}! Quedó confirmada tu cita con {barbero} para el {día} a las {hora}. Nos vemos en {barbería} 💈",
  change: "Claro, {nombre}. Aquí puedes elegir otro horario: {enlace_cambio}. Tu cita actual sigue apartada hasta que confirmes la nueva.",
  offer: "Hola, {nombre}. Se liberó un espacio con {barbero} el {día} a las {hora} para {servicio}. Si te queda bien, puedes apartarlo aquí: {enlace_espacio}.",
  return_invite: "Hola, {nombre} 💈 ¿Te apartamos tu próximo {servicio} con {barbero}? Aquí puedes elegir el día y la hora que te queden mejor: {enlace_reserva}.",
  cancelled: "Listo, {nombre}. Ya cancelamos tu cita del {día} a las {hora}. Cuando quieras volver, puedes reservar aquí: {enlace_reserva}.",
};

export const VARIABLES = ["{nombre}", "{día}", "{hora}", "{servicio}", "{barbero}", "{barbería}", "{enlace_cita}", "{enlace_cambio}", "{enlace_espacio}", "{enlace_reserva}"];

export async function getTemplates(tx: Tx): Promise<Record<TemplateKey, string>> {
  const { rows } = await tx.query("SELECT key, body FROM templates");
  const out = { ...DEFAULT_TEMPLATES };
  for (const r of rows) if ((TEMPLATE_KEYS as readonly string[]).includes(r.key)) out[r.key as TemplateKey] = r.body;
  return out;
}

export async function saveTemplate(tx: Tx, businessId: string, key: TemplateKey, body: string) {
  await tx.query(
    "INSERT INTO templates (business_id, key, body) VALUES ($1,$2,$3) ON CONFLICT (business_id, key) DO UPDATE SET body = excluded.body",
    [businessId, key, body.slice(0, 1000)]);
}

/** Sustituye {variables}. Una variable sin valor se deja vacía (nunca se envía "{...}"). */
export function render(body: string, vars: Record<string, string | undefined>): string {
  return body.replace(/\{([a-záéíóúñ_]+)\}/gi, (_, k: string) => vars[k] ?? vars[k.normalize("NFD").replace(/[̀-ͯ]/g, "")] ?? "")
    .replace(/\s+([.,])/g, "$1");
}
