import { describe, expect, it } from "vitest";
import { type BarberDay, estimateNew, firstAvailable, simulateQueue, slotStarts, subtract } from "@/core/schedule";

const H = (h: number, m = 0) => h * 60 + m;
const day = (id: string, busy: [number, number][], sort = 1): BarberDay => ({
  barberId: id, sort, bookedMinutes: busy.reduce((s, [a, b]) => s + b - a, 0),
  work: subtract([[H(10), H(19)]], [[H(14), H(15)]]), busy,
});

describe("reglas puras de agenda", () => {
  it("solo ofrece espacios donde cabe el servicio completo", () => {
    const luis = day("luis", [[H(12, 30), H(13, 30)]]);
    const s30 = slotStarts(luis, 30, 15, H(12, 10));
    expect(s30).not.toContain(H(12, 15)); // 12:15–12:45 invadiría la cita de 12:30
    expect(s30).toContain(H(13, 30));
    const s60 = slotStarts(luis, 60, 15, H(12, 10));
    expect(s60).not.toContain(H(13, 30)); // 13:30–14:30 invadiría el descanso
    expect(s60[0]).toBe(H(15));
  });

  it("caso obligatorio 12:10: Luis tiene 20 min antes de su cita de 12:30 y el corte dura 30", () => {
    const luis = day("luis", [[H(11, 30), H(12)], [H(12, 30), H(13, 30)]], 1);
    const andres = day("andres", [[H(11), H(12)], [H(13), H(13, 20)]], 2);
    const est = estimateNew([luis, andres], H(12, 10), [], 30, ["luis", "andres"]);
    expect(est[0]).toEqual({ barberId: "andres", start: H(12, 10) });       // Andrés sí puede terminarlo
    expect(est.find((e) => e.barberId === "luis")!.start).toBe(H(13, 30)); // siguiente hora viable con Luis
  });

  it("la fila respeta el orden de llegada y la siguiente reserva", () => {
    const andres = day("andres", [[H(13), H(13, 20)]]);
    const { placements } = simulateQueue([andres], H(12, 10), [
      { id: "toño", duration: 30, preferredBarberId: null, eligible: ["andres"] },
      { id: "beto", duration: 30, preferredBarberId: null, eligible: ["andres"] },
    ]);
    expect(placements.map((p) => p.start)).toEqual([H(12, 10), H(13, 20)]); // 12:40–13:10 invadiría la cita de 1 p. m.
  });

  it("Primero disponible reparte al barbero con menos carga", () => {
    const a = day("a", [[H(10), H(12)]], 1);
    const b = day("b", [], 2);
    expect(firstAvailable([a, b], 30, 15, H(12, 10))[0]).toEqual({ start: H(12, 15), barberId: "b" });
  });
});
