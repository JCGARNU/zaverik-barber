/** Formatos en español de México. Fechas locales 'YYYY-MM-DD', horas en minutos desde medianoche. */

export function mxn(cents: number): string {
  const v = cents / 100;
  return new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: Number.isInteger(v) ? 0 : 2 }).format(v);
}

/** 750 -> '12:30 p. m.' ; 870 -> '2:30 p. m.' ; 540 -> '9:00 a. m.' (siempre con minutos para distinguir 12:30 de 2:30). */
export function hora(min: number): string {
  const h = Math.floor(min / 60) % 24, m = min % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${h < 12 ? "a. m." : "p. m."}`;
}

/** Solo la parte numérica y el sufijo por separado, para tipografía grande. */
export function horaPartes(min: number): { n: string; s: string } {
  const [n, ...s] = hora(min).split(" ");
  return { n, s: s.join(" ") };
}

export function hhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}
export function parseHHMM(s: string): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(s.trim());
  if (!m) return NaN;
  return Number(m[1]) * 60 + Number(m[2]);
}

export function duracion(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export const DIAS_CORTOS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export function weekday(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** '2026-12-10' -> 'jueves 10 de diciembre' */
export function fechaLarga(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${DIAS[weekday(date)]} ${d} de ${MESES[m - 1]}`;
}

export function fechaCorta(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${DIAS_CORTOS[weekday(date)]} ${d} ${MESES[m - 1].slice(0, 3)}`;
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  const pa = a.split("-").map(Number), pb = b.split("-").map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86_400_000);
}

/** 'Hoy' / 'Mañana' / 'jueves 10 de diciembre', relativo a la fecha local de hoy. */
export function diaRelativo(date: string, today: string): string {
  if (date === today) return "Hoy";
  if (date === addDays(today, 1)) return "Mañana";
  return fechaLarga(date);
}

/** 'Hoy, 5:30 p. m.' */
export function cuando(date: string, min: number, today: string): string {
  const d = diaRelativo(date, today);
  return `${d[0].toUpperCase()}${d.slice(1)}, ${hora(min)}`;
}

export function capital(s: string): string { return s ? s[0].toUpperCase() + s.slice(1) : s; }

/** Fecha y minuto local en la zona de la barbería. */
export function localNow(timezone: string, now: Date = new Date()): { date: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, minutes: Number(get("hour")) * 60 + Number(get("minute")) };
}

/** Instante UTC de una fecha y minuto locales (para vencimientos). */
export function localToInstant(timezone: string, date: string, min: number): Date {
  const [y, m, d] = date.split("-").map(Number);
  let guess = Date.UTC(y, m - 1, d, Math.floor(min / 60), min % 60);
  for (let i = 0; i < 2; i++) {
    const l = localNow(timezone, new Date(guess));
    const diff = (daysBetween(l.date, date) * 1440 + (min - l.minutes)) * 60_000;
    guess += diff;
  }
  return new Date(guess);
}

/** Celular MX a 10 dígitos; null si no es válido. */
export function normalizePhone(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = raw.replace(/\D/g, "");
  if (d.length === 13 && d.startsWith("521")) d = d.slice(3);
  else if (d.length === 12 && d.startsWith("52")) d = d.slice(2);
  return /^\d{10}$/.test(d) ? d : null;
}
export function telefono(d: string | null): string {
  if (!d) return "";
  return `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}`;
}
/** Teléfono internacional para wa.me (México: 52 + 10 dígitos). */
export function waPhone(d: string): string {
  const n = d.replace(/\D/g, "");
  return n.length === 10 ? `52${n}` : n;
}
export function waLink(phone: string, text: string): string {
  return `https://wa.me/${waPhone(phone)}?text=${encodeURIComponent(text)}`;
}

export function iniciales(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
}

export const ESTADO_CITA: Record<string, { label: string; tone: string }> = {
  booked: { label: "Reservada", tone: "booked" },
  confirmed: { label: "Confirmada", tone: "confirmed" },
  in_service: { label: "En servicio", tone: "live" },
  completed: { label: "Completada", tone: "done" },
  cancelled: { label: "Cancelada", tone: "cancelled" },
  no_show: { label: "No vino", tone: "noshow" },
};
export const ORIGEN: Record<string, string> = {
  web: "Reserva en línea", counter: "Mostrador", phone: "Teléfono", walkin: "Sin cita (fila)", offer: "Espacio liberado", invite: "Invitación de regreso",
};
