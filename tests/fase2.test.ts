import { beforeAll, describe, expect, it } from "vitest";
import { book, cancel, confirm, finishService, startService } from "@/core/booking";
import { weeklyDashboard, weekStart } from "@/core/dashboard";
import { listPending, markSent, prepareMessage, recordResponse, refreshPending, snooze } from "@/core/pending";
import { readToken, tokenBusiness } from "@/core/tokens";
import { acceptOffer } from "@/core/waitlist";
import { withPublic } from "@/lib/db";
import { CLOCK, type Ctx, resetDb, run } from "./helpers";

const H = (h: number, m = 0) => h * 60 + m;
const BASE = "https://barber.test";
let ctx: Ctx;
beforeAll(async () => { ctx = await resetDb(); });

const open = (ctx: Ctx) => run(ctx.b, async (tx) => { await refreshPending(tx, ctx.b, CLOCK); return listPending(tx, ["open"]); });

describe("Fase 2 · pendientes y WhatsApp manual", () => {
  it("genera recordatorios a 24 h sin duplicados", async () => {
    const a = await open(ctx);
    const confirms = a.filter((p) => p.kind === "confirm");
    expect(confirms.length).toBeGreaterThan(0);
    expect(confirms.every((p) => p.appt_status === "booked")).toBe(true);
    const again = await open(ctx);
    expect(again.length).toBe(a.length);
  });

  it("abrir WhatsApp y volver sin enviar deja la alerta pendiente", async () => {
    const card = (await open(ctx)).find((p) => p.kind === "confirm" && p.customer_name.startsWith("Mario"))!;
    const msg = await run(ctx.b, (tx) => prepareMessage(tx, ctx.b, card.id, BASE));
    expect(msg.text).toContain("Hola, Mario 💈");
    expect(msg.text).toMatch(/https:\/\/barber\.test\/c\/[A-Za-z0-9_-]{40,}/);
    expect(msg.text).not.toContain("{");
    // "Dejar pendiente": no se registra nada.
    const still = (await open(ctx)).find((p) => p.id === card.id);
    expect(still?.status).toBe("open");
    const sent = await run(ctx.b, async (tx) => (await tx.query("SELECT count(*)::int n FROM message_log")).rows[0].n);
    expect(sent).toBe(0);
  });

  it("un cliente confirma desde el enlace y otro por chat: ambos quedan registrados y salen de la bandeja", async () => {
    const cards = (await open(ctx)).filter((p) => p.kind === "confirm");
    const [viaLink, viaChat] = cards;
    // Cliente 1: abre el enlace (no cambia nada) y toca Confirmar.
    const msg = await run(ctx.b, (tx) => prepareMessage(tx, ctx.b, viaLink.id, BASE));
    const token = msg.text.match(/\/c\/([A-Za-z0-9_-]+)/)![1];
    const bid = await withPublic((tx) => tokenBusiness(tx, token));
    expect(bid).toBe(ctx.b.id);
    const t = await run(ctx.b, (tx) => readToken(tx, token, "manage"));
    const before = await run(ctx.b, async (tx) => (await tx.query("SELECT status FROM appointments WHERE id=$1", [t!.appointment_id])).rows[0].status);
    expect(before).toBe("booked");
    await run(ctx.b, (tx) => confirm(tx, ctx.b, t!.appointment_id!, "link"));
    // Cliente 2: el encargado envió el recordatorio y el cliente contestó "Confirmo" en el chat.
    await run(ctx.b, (tx) => markSent(tx, ctx.b, viaChat.id, { templateKey: "reminder", body: "texto", userId: null }));
    const reply = await run(ctx.b, (tx) => recordResponse(tx, ctx.b, viaChat.appointment_id!, "confirm", BASE));
    expect(reply.text).toContain("Quedó confirmada");
    const rows = await run(ctx.b, async (tx) => (await tx.query("SELECT id, status, confirmed_via FROM appointments WHERE id = ANY($1)", [[viaLink.appointment_id, viaChat.appointment_id]])).rows);
    expect(rows.find((r) => r.id === viaLink.appointment_id)).toMatchObject({ status: "confirmed", confirmed_via: "link" });
    expect(rows.find((r) => r.id === viaChat.appointment_id)).toMatchObject({ status: "confirmed", confirmed_via: "chat" });
    const left = (await open(ctx)).map((p) => p.id);
    expect(left).not.toContain(viaLink.id);
    const states = await run(ctx.b, async (tx) => (await tx.query("SELECT id, status FROM pending_items WHERE id = ANY($1)", [[viaLink.id, viaChat.id]])).rows);
    expect(states.every((s) => s.status === "done")).toBe(true);
  });

  it("posponer saca la tarjeta de la bandeja sin perderla", async () => {
    const card = (await open(ctx))[0];
    await run(ctx.b, (tx) => snooze(tx, card.id, 3));
    expect((await open(ctx)).map((p) => p.id)).not.toContain(card.id);
    const snoozed = await run(ctx.b, (tx) => listPending(tx, ["snoozed"]));
    expect(snoozed.map((p) => p.id)).toContain(card.id);
  });

  it("recuperación: una cancelación genera una oferta, el cliente la acepta y la visita cuenta una sola vez", async () => {
    const { b, ids } = ctx;
    // Rafael cancela su corte de las 5 p. m. con Luis → Emilio (Avísame: corte, con Luis, de 10 a 7) recibe la oferta.
    const rafaAppt = await run(b, async (tx) => (await tx.query("SELECT id FROM appointments WHERE customer_id=$1 AND date=$2", [ids.rafa, CLOCK.date])).rows[0].id);
    await run(b, (tx) => cancel(tx, b, rafaAppt, "customer", CLOCK));
    const offerCard = (await open(ctx)).find((p) => p.kind === "offer")!;
    expect(offerCard.customer_name).toBe("Emilio Ruiz");
    expect(offerCard.start_min).toBe(H(17));
    const msg = await run(b, (tx) => prepareMessage(tx, b, offerCard.id, BASE));
    expect(msg.text).toContain("Se liberó un espacio con Luis");
    await run(b, (tx) => markSent(tx, b, offerCard.id, { templateKey: msg.templateKey, body: msg.text, userId: null }));
    const res = await run(b, (tx) => acceptOffer(tx, b, offerCard.offer_id!, CLOCK));
    expect(res.id).toBeTruthy();
    // Aceptar dos veces no crea otra cita.
    const again = await run(b, (tx) => acceptOffer(tx, b, offerCard.offer_id!, CLOCK));
    expect(again.id).toBe(res.id);
    await run(b, (tx) => startService(tx, b, res.id!, { date: CLOCK.date, minutes: H(17) }));
    await run(b, (tx) => finishService(tx, b, res.id!, 25000, { date: CLOCK.date, minutes: H(17, 30) }));
    const d = await run(b, (tx) => weeklyDashboard(tx, weekStart(CLOCK.date)));
    expect(d.reocupados).toBe(1);
    const n = await run(b, async (tx) => (await tx.query("SELECT count(*)::int n FROM appointments WHERE offer_id=$1", [offerCard.offer_id])).rows[0].n);
    expect(n).toBe(1);
    expect((await open(ctx)).find((p) => p.id === offerCard.id)).toBeUndefined();
  });

  it("reactivación: Diego aparece 2 días antes; con cita futura o sin invitaciones nadie aparece", async () => {
    const { b, ids } = ctx;
    const ret = (await open(ctx)).filter((p) => p.kind === "return");
    const names = ret.map((p) => p.customer_name);
    expect(names).toContain("Diego Hernández");
    expect(names).toContain("Rafael Ortiz");        // frecuencia acordada (1 visita)
    expect(names).not.toContain("Carlos Vega");     // ya tiene cita futura del mismo servicio
    expect(names).not.toContain("Jorge Salinas");   // desactivó invitaciones
    const diego = ret.find((p) => p.customer_name === "Diego Hernández")!;
    expect(diego.due_date).toBe("2026-12-16");
    // Rafael desactiva las invitaciones → su tarjeta desaparece.
    await run(b, (tx) => tx.query("UPDATE customers SET invite_opt_in=false WHERE id=$1", [ids.rafa]));
    expect((await open(ctx)).map((p) => p.customer_name)).not.toContain("Rafael Ortiz");
    // Diego recibe la invitación (envío reportado) y reserva con el enlace → reserva atribuible y la tarjeta se cierra.
    const msg = await run(b, (tx) => prepareMessage(tx, b, diego.id, BASE));
    expect(msg.text).toContain("¿Te apartamos tu próximo Corte clásico con Luis?");
    await run(b, (tx) => markSent(tx, b, diego.id, { templateKey: msg.templateKey, body: msg.text, userId: null }));
    const inv = msg.text.match(/inv=([A-Za-z0-9_-]+)/)![1];
    const tok = await run(b, (tx) => readToken(tx, inv, "invite"));
    const r = await run(b, (tx) => book(tx, b, { serviceId: tok!.service_id!, barberId: tok!.barber_id, date: "2026-12-16", start: H(12), customer: { id: tok!.customer_id! }, source: "invite", invitePendingId: tok!.message_id, clock: CLOCK }));
    await run(b, (tx) => finishService(tx, b, r.id, 25000, { date: "2026-12-16", minutes: H(12, 30) }));
    const st = await run(b, async (tx) => { await refreshPending(tx, b, CLOCK); return (await tx.query("SELECT status FROM pending_items WHERE id=$1", [diego.id])).rows[0].status; });
    expect(["done", "sent"]).toContain(st);
    // Envío y reserva ocurrieron "hoy" del reloj de prueba.
    await run(b, (tx) => tx.query("UPDATE message_log SET reported_at = $1; UPDATE appointments SET created_at = $1 WHERE id = $2".split("; ")[0], ["2026-12-14T18:30:00Z"]));
    await run(b, (tx) => tx.query("UPDATE appointments SET created_at = $1 WHERE id = $2", ["2026-12-14T18:30:00Z", r.id]));
    const d = await run(b, (tx) => weeklyDashboard(tx, weekStart(CLOCK.date)));
    expect(d.invitaciones).toMatchObject({ envios: 1, reservas: 1, visitas: 1, ingreso: 25000 });
  });
});
