"use client";
import { useEffect, useState } from "react";

export type Slot = { date: string; start: number; barberId: string };
type SlotsResp = { today: string; date: string; days: { date: string; count: number }[]; slots: Slot[]; nextDate: string | null; duration: number };

const DN = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export function h12(min: number) {
  const h = Math.floor(min / 60) % 24, m = min % 60;
  return { n: `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")}`, s: h < 12 ? "a. m." : "p. m." };
}
export function horaTxt(min: number) { const t = h12(min); return `${t.n} ${t.s}`; }
export function wd(date: string) { return new Date(`${date}T12:00:00Z`).getUTCDay(); }
export function diaTxt(date: string, today: string) {
  if (date === today) return "Hoy";
  const t = new Date(`${today}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + 1);
  if (t.toISOString().slice(0, 10) === date) return "Mañana";
  const [, m, d] = date.split("-").map(Number);
  return `${["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"][wd(date)]} ${d} de ${["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"][m - 1]}`;
}

/** Tira de fechas + horas disponibles. Solo muestra horas donde cabe el servicio completo. */
export function SlotPicker({ url, barberNames, selected, onPick, onNoSlots, showBarber, refreshKey }: {
  url: (date: string | null) => string; barberNames: Record<string, string>; selected: Slot | null;
  onPick: (s: Slot) => void; onNoSlots?: React.ReactNode; showBarber?: boolean; refreshKey?: number;
}) {
  const [date, setDate] = useState<string | null>(selected?.date ?? null);
  const [data, setData] = useState<SlotsResp | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    fetch(url(date)).then(async (r) => {
      const j = await r.json();
      if (!alive) return;
      if (!r.ok) setErr(j.error?.message ?? "No pudimos cargar los horarios."); else { setErr(null); setData(j); }
      setLoading(false);
    }).catch(() => alive && (setErr("Sin conexión. Intenta de nuevo."), setLoading(false)));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, url(null), refreshKey]);

  if (err) return <div className="alert bad">{err}</div>;
  if (!data) return <p className="muted">Cargando horarios…</p>;
  const groups: [string, Slot[]][] = [
    ["Mañana", data.slots.filter((s) => s.start < 12 * 60)],
    ["Tarde", data.slots.filter((s) => s.start >= 12 * 60 && s.start < 18 * 60)],
    ["Noche", data.slots.filter((s) => s.start >= 18 * 60)],
  ];
  return (
    <div aria-busy={loading}>
      <div className="days" role="tablist" aria-label="Fecha">
        {data.days.map((d) => {
          const [, m, dd] = d.date.split("-").map(Number);
          return (
            <button key={d.date} type="button" role="tab" aria-selected={d.date === data.date} className={d.date === data.date ? "on" : ""}
              disabled={d.count === 0} onClick={() => setDate(d.date)} aria-label={`${diaTxt(d.date, data.today)}: ${d.count} horarios`}>
              <div className="d">{d.date === data.today ? "Hoy" : DN[wd(d.date)]}</div>
              <div className="n num">{dd}</div>
              <div className="c">{d.count ? `${d.count} lib.` : MES[m - 1]}</div>
            </button>
          );
        })}
      </div>
      <div className="small muted" style={{ textTransform: "capitalize", margin: "6px 0 2px", fontWeight: 600 }}>{diaTxt(data.date, data.today)}</div>
      {data.slots.length === 0 ? (
        <div className="card">
          <p style={{ marginTop: 0 }}><b>No hay espacios este día</b> para un servicio de {data.duration} minutos.</p>
          {data.nextDate && <button type="button" className="btn dark" onClick={() => setDate(data.nextDate)}>Ver siguiente fecha: {diaTxt(data.nextDate, data.today)}</button>}
          {onNoSlots}
        </div>
      ) : groups.filter(([, xs]) => xs.length).map(([label, xs]) => (
        <div key={label}>
          <div className="period">{label}</div>
          <div className="times">
            {xs.map((s) => {
              const t = h12(s.start);
              const on = selected?.date === s.date && selected.start === s.start && (!showBarber || selected.barberId === s.barberId);
              return (
                <button key={`${s.start}-${s.barberId}`} type="button" className={on ? "on" : ""} aria-pressed={on} onClick={() => onPick(s)}>
                  <span className="num">{t.n}</span> <small>{t.s}{showBarber ? ` · ${barberNames[s.barberId]?.split(" ")[0] ?? ""}` : ""}</small>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
