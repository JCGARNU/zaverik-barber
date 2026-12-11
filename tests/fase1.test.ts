import { beforeAll, describe, expect, it } from "vitest";
import { slotsForDate, nextSlots } from "@/core/availability";
import { addDelay, book, cancel, finishService, reschedule, startService, startWalkin } from "@/core/booking";
import { DomainError } from "@/core/errors";
import { addWalkin, estimateForNew, leaveQueue, queueView } from "@/core/queue";
import { withBusiness } from "@/lib/db";
import { CLOCK, type Ctx, resetDb, run } from "./helpers";

const H = (h: number, m = 0) => h * 60 + m;
let ctx: Ctx;
beforeAll(async () => { ctx = await resetDb(); });

describe("Fase 1 · disponibilidad y reservas", () => {
  it("cada servicio calcula sus horarios con su propia duración", async () => {
    const { b, ids } = ctx;
    const [s30, s60] = await run(b, async (tx) => [
      await slotsForDate(tx, b, { date: CLOCK.date, duration: 30, barberIds: [ids.luis], any: false, clock: CLOCK }),
      await slotsForDate(tx, b, { date: CLOCK.date, duration: 60, barberIds: [ids.luis], any: false, clock: CLOCK }),
    ]);
    expect(s30.map((s) => s.start)).toContain(H(13, 30));
    expect(s60.map((s) => s.start)).not.toContain(H(13, 30)); // chocaría con el descanso de 2 p. m.
    expect(s30.every((s) => s.start >= CLOCK.minutes + b.min_lead_min)).toBe(true);
  });

  it("próximo espacio por barbero", async () => {
    const { b, ids } = ctx;
    const next = await run(b, (tx) => nextSlots(tx, b, { duration: 30, barberIds: [ids.luis, ids.andres], clock: CLOCK }));
    expect(next.get(ids.luis)).toMatchObject({ date: CLOCK.date, start: H(13, 30) });
    expect(next.get(ids.andres)).toMatchObject({ date: CLOCK.date });
  });

  it("dos clientes intentan el mismo espacio: solo uno lo obtiene y el otro recibe alternativas", async () => {
    const { b, ids } = ctx;
    const date = "2026-12-16";
    const attempt = (name: string, phone: string) => withBusiness(b.id, (tx) => book(tx, b, {
      serviceId: ids.corte, barberId: ids.luis, date, start: H(11), customer: { name, phone, inviteOptIn: false }, source: "web", clock: CLOCK,
    }));
    const results = await Promise.allSettled([attempt("Ana Uno", "5510000001"), attempt("Beto Dos", "5510000002")]);
    const ok = results.filter((r) => r.status === "fulfilled");
    const ko = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(ok).toHaveLength(1);
    expect(ko).toHaveLength(1);
    expect(ko[0].reason).toBeInstanceOf(DomainError);
    expect(ko[0].reason.code).toBe("slot_unavailable");
    expect((ko[0].reason.data.alternatives as unknown[]).length).toBeGreaterThan(0);
    const n = await run(b, async (tx) => (await tx.query("SELECT count(*)::int n FROM appointments WHERE barber_id=$1 AND date=$2 AND start_min=$3", [ids.luis, date, H(11)])).rows[0].n);
    expect(n).toBe(1);
  });

  it("si el cambio de horario falla, la reserva original sigue vigente", async () => {
    const { b, ids } = ctx;
    const date = "2026-12-16";
    const mine = await run(b, (tx) => book(tx, b, { serviceId: ids.corte, barberId: ids.luis, date, start: H(16), customer: { name: "Carla", phone: "5510000003" }, source: "web", clock: CLOCK }));
    await run(b, (tx) => book(tx, b, { serviceId: ids.corte, barberId: ids.luis, date, start: H(17), customer: { name: "Dani", phone: "5510000004" }, source: "web", clock: CLOCK }));
    await expect(run(b, (tx) => reschedule(tx, b, mine.id, { date, start: H(17), barberId: ids.luis, actor: "customer", clock: CLOCK })))
      .rejects.toMatchObject({ code: "slot_unavailable" });
    const row = await run(b, async (tx) => (await tx.query("SELECT status, start_min FROM appointments WHERE id=$1", [mine.id])).rows[0]);
    expect(row).toEqual({ status: "booked", start_min: H(16) });
    const ok = await run(b, (tx) => reschedule(tx, b, mine.id, { date, start: H(18), barberId: ids.luis, actor: "customer", clock: CLOCK }));
    expect(ok.start).toBe(H(18));
  });

  it("Primero disponible asigna un barbero real antes de guardar", async () => {
    const { b, ids } = ctx;
    const r = await run(b, (tx) => book(tx, b, { serviceId: ids.corteBarba, barberId: null, date: "2026-12-17", start: H(11), customer: { name: "Eli", phone: "5510000005" }, source: "web", clock: CLOCK }));
    expect([ids.luis, ids.andres]).toContain(r.barberId);
  });
});

describe("Fase 1 · mostrador (llega sin cita)", () => {
  it("a las 12:10 ofrece a quien sí puede terminar el corte o la siguiente hora viable con Luis", async () => {
    const { b, ids } = ctx;
    // Sin nadie en fila: Andrés puede empezar ya; con Luis, hasta que termine su cita de 12:30.
    const { rows } = await run(b, (tx) => tx.query("SELECT id FROM walkins WHERE status='waiting'"));
    for (const w of rows) await run(b, (tx) => leaveQueue(tx, w.id));
    const est = await run(b, (tx) => estimateForNew(tx, b, ids.corte, ids.luis, CLOCK));
    expect(est.best).toEqual({ barberId: ids.andres, start: H(12, 10) });
    expect(est.preferred).toEqual({ barberId: ids.luis, start: H(13, 30) });
  });

  it("la espera respeta la fila y se ajusta cuando cambia la operación", async () => {
    const { b, ids } = ctx;
    const toño = await run(b, (tx) => addWalkin(tx, b, { name: "Toño", serviceId: ids.corte, preferredBarberId: null, clock: CLOCK }));
    const est1 = await run(b, (tx) => estimateForNew(tx, b, ids.corte, null, CLOCK));
    // Toño ocupa a Andrés 12:10–12:40; el siguiente corte ya no cabe antes de su cita de 1 p. m.
    expect(est1.best!.start).toBe(H(13, 20));
    // Andrés registra 15 minutos de retraso en la barba de 1 p. m. → la estimación se recorre.
    const barbaAndres = await run(b, async (tx) => (await tx.query("SELECT id FROM appointments WHERE barber_id=$1 AND date=$2 AND start_min=$3", [ids.andres, CLOCK.date, H(13)])).rows[0].id);
    await run(b, (tx) => addDelay(tx, b, barbaAndres, 15));
    const est2 = await run(b, (tx) => estimateForNew(tx, b, ids.corte, null, CLOCK));
    expect(est2.best!.start).toBe(H(13, 30)); // ahora empata con Luis a la 1:30
    // Toño pasa a la silla con Andrés.
    await run(b, (tx) => startWalkin(tx, b, toño, ids.andres, CLOCK));
    const q = await run(b, (tx) => queueView(tx, b, CLOCK));
    expect(q.waiting).toHaveLength(0);
  });

  it("no deja iniciar con un barbero que invadiría su siguiente cita", async () => {
    const { b, ids } = ctx;
    const w = await run(b, (tx) => addWalkin(tx, b, { name: "Memo", serviceId: ids.corte, preferredBarberId: ids.luis, clock: CLOCK }));
    await expect(run(b, (tx) => startWalkin(tx, b, w, ids.luis, CLOCK))).rejects.toMatchObject({ code: "slot_unavailable" });
    await run(b, (tx) => leaveQueue(tx, w));
  });

  it("iniciar, terminar con importe y liberar tiempo", async () => {
    const { b, ids } = ctx;
    const clk = { date: CLOCK.date, minutes: H(12, 30) };
    const a = await run(b, async (tx) => (await tx.query("SELECT id FROM appointments WHERE barber_id=$1 AND date=$2 AND start_min=$3", [ids.luis, CLOCK.date, H(12, 30)])).rows[0].id);
    await run(b, (tx) => startService(tx, b, a, clk));
    await run(b, (tx) => finishService(tx, b, a, 45000, { date: CLOCK.date, minutes: H(13, 10) }));
    const row = await run(b, async (tx) => (await tx.query("SELECT status, amount_cents FROM appointments WHERE id=$1", [a])).rows[0]);
    expect(row).toEqual({ status: "completed", amount_cents: 45000 });
    const est = await run(b, (tx) => estimateForNew(tx, b, ids.corte, ids.luis, { date: CLOCK.date, minutes: H(13, 10) }));
    expect(est.preferred!.start).toBe(H(13, 10)); // terminó antes: Luis ya está libre
  });

  it("cancelar dos veces no hace nada la segunda", async () => {
    const { b, ids } = ctx;
    const r = await run(b, (tx) => book(tx, b, { serviceId: ids.barba, barberId: ids.andres, date: "2026-12-18", start: H(12), customer: { name: "Fer", phone: "5510000006" }, source: "web", clock: CLOCK }));
    await run(b, (tx) => cancel(tx, b, r.id, "customer", CLOCK));
    await run(b, (tx) => cancel(tx, b, r.id, "customer", CLOCK));
    const n = await run(b, async (tx) => (await tx.query("SELECT count(*)::int n FROM appointment_events WHERE appointment_id=$1 AND kind='cancelled'", [r.id])).rows[0].n);
    expect(n).toBe(1);
  });

  it("aislamiento: la otra barbería no ve citas ni clientes de Bowery", async () => {
    const { ids } = ctx;
    const n = await withBusiness(ids.B2, async (tx) => (await tx.query("SELECT (SELECT count(*) FROM appointments)::int a, (SELECT count(*) FROM customers)::int c")).rows[0]);
    expect(n).toEqual({ a: 0, c: 1 });
  });
});
