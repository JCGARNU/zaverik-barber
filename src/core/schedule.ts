/**
 * Reglas puras de agenda (sin base de datos). Todo en minutos desde medianoche de una fecha local.
 */
export type Interval = [number, number];

/** Ordena y une intervalos traslapados o contiguos. */
export function merge(list: Interval[]): Interval[] {
  const s = list.filter(([a, b]) => b > a).map((i) => [...i] as Interval).sort((x, y) => x[0] - y[0]);
  const out: Interval[] = [];
  for (const i of s) {
    const last = out[out.length - 1];
    if (last && i[0] <= last[1]) last[1] = Math.max(last[1], i[1]);
    else out.push(i);
  }
  return out;
}

/** a − b */
export function subtract(a: Interval[], b: Interval[]): Interval[] {
  let res = merge(a);
  for (const [bs, be] of merge(b)) {
    const next: Interval[] = [];
    for (const [as, ae] of res) {
      if (be <= as || bs >= ae) { next.push([as, ae]); continue; }
      if (bs > as) next.push([as, bs]);
      if (be < ae) next.push([be, ae]);
    }
    res = next;
  }
  return res;
}

/** a ∩ b */
export function intersect(a: Interval[], b: Interval[]): Interval[] {
  const out: Interval[] = [];
  for (const [as, ae] of merge(a)) for (const [bs, be] of merge(b)) {
    const s = Math.max(as, bs), e = Math.min(ae, be);
    if (e > s) out.push([s, e]);
  }
  return merge(out);
}

/** Modelo de un barbero en un día: tiempo de trabajo (ya sin descansos ni ausencias) y tiempo ocupado. */
export type BarberDay = {
  barberId: string;
  work: Interval[];
  busy: Interval[];
  /** Minutos ya reservados ese día (para repartir "Primero disponible"). */
  bookedMinutes: number;
  sort: number;
};

export function freeIntervals(day: BarberDay): Interval[] {
  return subtract(day.work, day.busy);
}

/**
 * Inicios válidos donde cabe el servicio completo.
 * Candidatos: múltiplos del paso y el inicio exacto de cada hueco (para no desperdiciar minutos tras una cita).
 */
export function slotStarts(day: BarberDay, duration: number, step: number, earliest = 0): number[] {
  const out = new Set<number>();
  for (const [a, b] of freeIntervals(day)) {
    const from = Math.max(a, earliest);
    if (a >= earliest && a + duration <= b && a % 5 === 0) out.add(a);
    for (let s = Math.ceil(from / step) * step; s + duration <= b; s += step) out.add(s);
  }
  return [...out].sort((x, y) => x - y);
}

export function fits(day: BarberDay, start: number, duration: number): boolean {
  return freeIntervals(day).some(([a, b]) => start >= a && start + duration <= b);
}

/** Primero disponible: para cada hora, el barbero libre con menos minutos reservados (empate: orden del equipo). */
export function firstAvailable(days: BarberDay[], duration: number, step: number, earliest = 0): { start: number; barberId: string }[] {
  const byStart = new Map<number, BarberDay[]>();
  for (const d of days) for (const s of slotStarts(d, duration, step, earliest)) {
    if (!byStart.has(s)) byStart.set(s, []);
    byStart.get(s)!.push(d);
  }
  return [...byStart.entries()].sort((a, b) => a[0] - b[0]).map(([start, ds]) => ({
    start, barberId: pickBarber(ds).barberId,
  }));
}

export function pickBarber(ds: BarberDay[]): BarberDay {
  return [...ds].sort((a, b) => a.bookedMinutes - b.bookedMinutes || a.sort - b.sort)[0];
}

/** Primer momento ≥ desde en que cabe `duration` sin pausas (sin alinear al paso: fila de mostrador). */
export function earliestFit(free: Interval[], from: number, duration: number): number | null {
  for (const [a, b] of merge(free)) {
    const s = Math.max(a, from);
    if (s + duration <= b) return s;
  }
  return null;
}

export type QueueEntry = { id: string; duration: number; preferredBarberId: string | null; eligible: string[] };
export type QueuePlacement = { id: string; barberId: string | null; start: number | null };

/**
 * Simula la fila de mostrador. Cada barbero arranca con su tiempo libre desde `now`
 * (el servicio en curso y las citas ya están en `busy`). Las personas en fila se atienden
 * en orden de llegada: con barbero preferido van con él; sin preferencia, con quien termine primero.
 * Nadie invade la siguiente cita reservada: solo se usa un hueco donde cabe el servicio completo.
 */
export function simulateQueue(days: BarberDay[], now: number, queue: QueueEntry[]): {
  placements: QueuePlacement[]; free: Map<string, Interval[]>;
} {
  const free = new Map<string, Interval[]>();
  for (const d of days) free.set(d.barberId, subtract(freeIntervals(d), [[0, now]]));
  const placements: QueuePlacement[] = [];
  for (const q of queue) {
    const candidates = (q.preferredBarberId ? [q.preferredBarberId] : q.eligible).filter((id) => free.has(id));
    let best: { barberId: string; start: number } | null = null;
    for (const id of candidates) {
      const s = earliestFit(free.get(id)!, now, q.duration);
      if (s !== null && (!best || s < best.start)) best = { barberId: id, start: s };
    }
    if (best) free.set(best.barberId, subtract(free.get(best.barberId)!, [[best.start, best.start + q.duration]]));
    placements.push({ id: q.id, barberId: best?.barberId ?? null, start: best?.start ?? null });
  }
  return { placements, free };
}

/** Estimación para alguien nuevo, por barbero habilitado (después de la fila actual). */
export function estimateNew(days: BarberDay[], now: number, queue: QueueEntry[], duration: number, eligible: string[]) {
  const { free } = simulateQueue(days, now, queue);
  return eligible.filter((id) => free.has(id)).map((id) => ({ barberId: id, start: earliestFit(free.get(id)!, now, duration) }))
    .sort((a, b) => (a.start ?? 1e9) - (b.start ?? 1e9));
}

/** Mediana de una lista de números. */
export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
}
