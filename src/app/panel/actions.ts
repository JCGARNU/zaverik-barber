"use server";
import { redirect } from "next/navigation";
import { addDelay, cancel, confirm, finishService, markNoShow, reschedule, startService, startWalkin } from "@/core/booking";
import { DomainError } from "@/core/errors";
import { dismiss, logMessage, markSent, recordResponse, reopen, snooze, type Response } from "@/core/pending";
import { addWalkin, leaveQueue } from "@/core/queue";
import { addToWaitlist } from "@/core/waitlist";
import { withBusiness } from "@/lib/db";
import { parseHHMM } from "@/lib/format";
import { baseUrl, requireStaff } from "@/lib/session";

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const back = (f: FormData, fallback: string) => {
  const r = s(f, "back");
  return r.startsWith("/panel") ? r : fallback;
};
const withMsg = (url: string, k: "ok" | "e", msg: string) => `${url}${url.includes("?") ? "&" : "?"}${k}=${encodeURIComponent(msg)}`;

/** Ejecuta una acción del panel y regresa con un mensaje breve de éxito o error. */
async function act(f: FormData, fallback: string, okMsg: string, fn: (ctx: Awaited<ReturnType<typeof requireStaff>>) => Promise<unknown>, roles?: ("owner" | "manager" | "barber")[]) {
  const ctx = await requireStaff(roles ?? ["owner", "manager", "barber"]);
  const to = back(f, fallback);
  try {
    await fn(ctx);
  } catch (e) {
    if (e instanceof DomainError) redirect(withMsg(to, "e", e.message));
    throw e;
  }
  redirect(withMsg(to, "ok", okMsg));
}

/** El barbero solo puede operar sus propias citas. */
async function ownAppt(ctx: Awaited<ReturnType<typeof requireStaff>>, id: string) {
  if (ctx.session.role !== "barber") return;
  const ok = await withBusiness(ctx.business.id, async (tx) => (await tx.query("SELECT 1 FROM appointments WHERE id = $1 AND barber_id = $2", [id, ctx.session.barberId])).rows[0]);
  if (!ok) throw new DomainError("not_allowed", "Solo puedes operar tus propias citas.");
}

export async function startAction(f: FormData) {
  await act(f, "/panel/hoy", "Servicio iniciado", async (c) => { await ownAppt(c, s(f, "id")); await withBusiness(c.business.id, (tx) => startService(tx, c.business, s(f, "id"))); });
}
export async function finishAction(f: FormData) {
  const pesos = Number(s(f, "amount").replace(/[^\d.]/g, ""));
  await act(f, "/panel/hoy", "Servicio terminado", async (c) => {
    await ownAppt(c, s(f, "id"));
    await withBusiness(c.business.id, (tx) => finishService(tx, c.business, s(f, "id"), Number.isFinite(pesos) && s(f, "amount") ? Math.round(pesos * 100) : null));
  });
}
export async function delayAction(f: FormData) {
  await act(f, "/panel/hoy", "Retraso registrado: la fila se recalculó", async (c) => { await ownAppt(c, s(f, "id")); await withBusiness(c.business.id, (tx) => addDelay(tx, c.business, s(f, "id"), Number(s(f, "min")) || 10)); });
}
export async function noShowAction(f: FormData) {
  await act(f, "/panel/hoy", "Marcada como ausencia", async (c) => { await ownAppt(c, s(f, "id")); await withBusiness(c.business.id, (tx) => markNoShow(tx, c.business, s(f, "id"))); });
}
export async function confirmAction(f: FormData) {
  await act(f, "/panel/hoy", "Cita confirmada", (c) => withBusiness(c.business.id, (tx) => confirm(tx, c.business, s(f, "id"), "staff")), ["owner", "manager"]);
}
export async function cancelAction(f: FormData) {
  if (s(f, "sure") !== "1") redirect(withMsg(back(f, "/panel/hoy"), "e", "Marca la casilla para confirmar la cancelación."));
  await act(f, "/panel/hoy", "Cita cancelada", (c) => withBusiness(c.business.id, (tx) => cancel(tx, c.business, s(f, "id"), "staff")), ["owner", "manager"]);
}
export async function rescheduleAction(f: FormData) {
  await act(f, "/panel/hoy", "Cita cambiada", (c) => withBusiness(c.business.id, (tx) => reschedule(tx, c.business, s(f, "id"), {
    date: s(f, "date"), start: Number(s(f, "start")), barberId: s(f, "barber") || null, actor: "staff",
  })), ["owner", "manager"]);
}

export async function addWalkinAction(f: FormData) {
  await act(f, "/panel/fila", "Agregado a la fila", (c) => withBusiness(c.business.id, (tx) => addWalkin(tx, c.business, {
    name: s(f, "name"), phone: s(f, "phone") || null, serviceId: s(f, "service"), preferredBarberId: s(f, "barber") || null,
  })), ["owner", "manager"]);
}
export async function startWalkinAction(f: FormData) {
  await act(f, "/panel/fila", "Pasó a la silla", (c) => withBusiness(c.business.id, (tx) => startWalkin(tx, c.business, s(f, "id"), s(f, "barber"))), ["owner", "manager"]);
}
export async function leaveQueueAction(f: FormData) {
  await act(f, "/panel/fila", "Salió de la fila", (c) => withBusiness(c.business.id, (tx) => leaveQueue(tx, s(f, "id"))), ["owner", "manager"]);
}

export async function addWaitlistAction(f: FormData) {
  await act(f, "/panel/avisame", "Agregado a Avísame", (c) => withBusiness(c.business.id, (tx) => addToWaitlist(tx, c.business, {
    name: s(f, "name"), phone: s(f, "phone"), serviceId: s(f, "service"), preferredBarberId: s(f, "barber") || null,
    weekdays: f.getAll("days").map(Number), fromMin: parseHHMM(s(f, "from")), toMin: parseHHMM(s(f, "to")),
    dateFrom: s(f, "date_from"), dateTo: s(f, "date_to"),
  })), ["owner", "manager"]);
}
export async function closeWaitlistAction(f: FormData) {
  await act(f, "/panel/avisame", "Quitado de la lista", (c) => withBusiness(c.business.id, (tx) => tx.query("UPDATE waitlist SET status = 'closed' WHERE id = $1", [s(f, "id")])), ["owner", "manager"]);
}

// ------------------------------------------------------------ pendientes
export async function snoozeAction(f: FormData) {
  await act(f, "/panel/pendientes", "Pospuesto", (c) => withBusiness(c.business.id, (tx) => snooze(tx, s(f, "id"), Number(s(f, "hours")) || 3)), ["owner", "manager"]);
}
export async function dismissAction(f: FormData) {
  await act(f, "/panel/pendientes", "Descartado", (c) => withBusiness(c.business.id, (tx) => dismiss(tx, s(f, "id"))), ["owner", "manager"]);
}
export async function reopenAction(f: FormData) {
  await act(f, "/panel/pendientes", "De vuelta en la bandeja", (c) => withBusiness(c.business.id, (tx) => reopen(tx, s(f, "id"))), ["owner", "manager"]);
}
/** "Marcar como enviado": el encargado reporta que sí pulsó Enviar en su WhatsApp. */
export async function markSentAction(f: FormData) {
  await act(f, "/panel/pendientes", "Envío registrado", (c) => withBusiness(c.business.id, (tx) => markSent(tx, c.business, s(f, "id"), {
    templateKey: s(f, "template"), body: s(f, "body"), userId: c.session.userId,
  })), ["owner", "manager"]);
}
/** Registrar respuesta recibida por chat; lleva a la contestación predefinida lista para WhatsApp. */
export async function recordResponseAction(f: FormData) {
  const c = await requireStaff(["owner", "manager"]);
  const id = s(f, "id");
  const resp = s(f, "response") as Response;
  if (resp === "cancel" && s(f, "sure") !== "1") redirect(withMsg(back(f, `/panel/cita/${id}`), "e", "Marca la casilla para confirmar la cancelación."));
  const base = await baseUrl();
  try {
    await withBusiness(c.business.id, (tx) => recordResponse(tx, c.business, id, resp, base));
  } catch (e) {
    if (e instanceof DomainError) redirect(withMsg(back(f, `/panel/cita/${id}`), "e", e.message));
    throw e;
  }
  redirect(`/panel/cita/${id}/responder?r=${resp}`);
}
export async function logReplyAction(f: FormData) {
  await act(f, "/panel/hoy", "Envío registrado", (c) => withBusiness(c.business.id, (tx) => logMessage(tx, c.business, {
    customerId: s(f, "customer"), appointmentId: s(f, "appointment") || null, templateKey: s(f, "template"), body: s(f, "body"), userId: c.session.userId,
  })), ["owner", "manager"]);
}
