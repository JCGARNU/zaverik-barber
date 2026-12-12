"use client";
import { useEffect, useState } from "react";

type Opt = { barberId: string; start: number | null };
type Est = { clock: { minutes: number }; duration: number; options: Opt[]; best: Opt | null; preferred: Opt | null };
const h = (min: number) => { const H = Math.floor(min / 60) % 24, m = min % 60; return `${H % 12 === 0 ? 12 : H % 12}:${String(m).padStart(2, "0")} ${H < 12 ? "a. m." : "p. m."}`; };
const wait = (m: number) => (m <= 0 ? "puede empezar ya" : m < 60 ? `espera ~${m} min` : `espera ~${Math.floor(m / 60)} h ${m % 60} min`);

/** Formulario "Agregar a la fila" con la espera estimada en vivo. */
export default function AddWalkin({ services, barbers, action }: {
  services: { id: string; name: string; duration_min: number; barber_ids: string[] }[];
  barbers: { id: string; name: string }[];
  action: (f: FormData) => Promise<void>;
}) {
  const [service, setService] = useState(services[0]?.id ?? "");
  const [barber, setBarber] = useState("");
  const [est, setEst] = useState<Est | null>(null);
  useEffect(() => {
    if (!service) return;
    fetch(`/api/panel/estimate?service=${service}&barber=${barber}`).then((r) => r.json()).then(setEst).catch(() => setEst(null));
  }, [service, barber]);
  const names = Object.fromEntries(barbers.map((b) => [b.id, b.name]));
  const svc = services.find((s) => s.id === service);
  const pref = barber && est?.preferred;
  return (
    <form action={action} className="card">
      <h2>Agregar a la fila</h2>
      <label htmlFor="wn">Nombre o alias</label>
      <input id="wn" name="name" required maxLength={60} placeholder="Ej. Toño (gorra roja)" />
      <label htmlFor="ws">Servicio</label>
      <select id="ws" name="service" value={service} onChange={(e) => { setService(e.target.value); setBarber(""); }}>
        {services.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.duration_min} min</option>)}
      </select>
      <label htmlFor="wb">Preferencia de barbero</label>
      <select id="wb" name="barber" value={barber} onChange={(e) => setBarber(e.target.value)}>
        <option value="">El que se desocupe primero</option>
        {barbers.filter((b) => svc?.barber_ids.includes(b.id)).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      <label htmlFor="wp">Celular <span className="muted">(opcional)</span></label>
      <input id="wp" name="phone" inputMode="tel" placeholder="10 dígitos" />
      {est && (
        <div className="alert" style={{ background: "var(--carbon-2)", borderColor: "var(--line)" }} aria-live="polite">
          {est.best?.start != null ? (
            <div><b>Lo antes posible: {names[est.best.barberId]} a las <span className="num">{h(est.best.start)}</span></b> · {wait(est.best.start - est.clock.minutes)}</div>
          ) : <div><b>Hoy ya no cabe este servicio.</b> Ofrece una cita para otro día o Avísame.</div>}
          {pref && est.preferred && (est.preferred.start != null
            ? <div className="small" style={{ marginTop: 4 }}>Con {names[est.preferred.barberId]}: siguiente hora viable <b className="num">{h(est.preferred.start)}</b> ({wait(est.preferred.start - est.clock.minutes)})</div>
            : <div className="small" style={{ marginTop: 4 }}>Con {names[est.preferred.barberId]} ya no cabe hoy.</div>)}
          <div className="tiny muted" style={{ marginTop: 6 }}>Incluye el servicio en curso, la fila, las citas reservadas y los descansos. Nadie invade la siguiente reserva.</div>
        </div>
      )}
      <button className="btn">Agregar a la fila</button>
    </form>
  );
}
