"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Slot, SlotPicker, diaTxt, horaTxt } from "./slot-picker";

type Svc = { id: string; name: string; description: string | null; price_cents: number; duration_min: number; barber_ids: string[] };
type Brb = { id: string; name: string; photo: string | null; bio: string | null; next: Slot | null };
type Catalog = { today: string; services: Svc[]; barbers: Brb[] };

export type WizardInit = { serviceId?: string | null; barberId?: string | null; inv?: string | null; name?: string; phone?: string; inviteOptIn?: boolean };

const money = (c: number) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", minimumFractionDigits: c % 100 ? 2 : 0 }).format(c / 100);
const dur = (m: number) => (m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`);
const ini = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");

function Portrait({ src, name }: { src: string | null; name: string }) {
  return <div className="portrait"><span className="ini" aria-hidden="true">{ini(name)}</span>{src && <img src={src} alt={`Foto de ${name}`} style={{ position: "relative" }} />}</div>;
}

const STEPS = ["Servicio", "Barbero", "Fecha y hora", "Tus datos", "Revisar"];

/**
 * Reserva en 5 pasos. Conserva lo capturado al regresar (y si se recarga la página).
 * mode="staff" la usa el mostrador: sin anticipación mínima, celular opcional y regresa a la cita creada.
 */
export default function BookingWizard({ slug, businessName, branch, mode = "public", init = {} }: {
  slug: string; businessName: string; branch: string; mode?: "public" | "staff"; init?: WizardInit;
}) {
  const staff = mode === "staff";
  const storeKey = `zbb_${slug}_${mode}`;
  const [step, setStep] = useState(0);
  const [cat, setCat] = useState<Catalog | null>(null);
  const [serviceId, setServiceId] = useState<string | null>(init.serviceId ?? null);
  const [barber, setBarber] = useState<string | null>(init.barberId ?? null); // id o "any"
  const [slot, setSlot] = useState<Slot | null>(null);
  const [name, setName] = useState(init.name ?? "");
  const [phone, setPhone] = useState(init.phone ?? "");
  const [optIn, setOptIn] = useState(init.inviteOptIn ?? false);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [alts, setAlts] = useState<Slot[]>([]);
  const [refresh, setRefresh] = useState(0);
  const idem = useRef<string>("");
  const top = useRef<HTMLDivElement>(null);
  const restored = useRef(false);

  // Restaurar lo capturado (sessionStorage) salvo que el enlace traiga otra selección.
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    try {
      const s = JSON.parse(sessionStorage.getItem(storeKey) ?? "null");
      if (s && !init.serviceId && !init.barberId && !init.inv) {
        setServiceId(s.serviceId); setBarber(s.barber); setSlot(s.slot); setName(s.name ?? ""); setPhone(s.phone ?? ""); setOptIn(!!s.optIn); setStep(s.step ?? 0);
      }
      idem.current = s?.idem ?? crypto.randomUUID();
    } catch { idem.current = crypto.randomUUID(); }
    if (init.serviceId && init.barberId) setStep(2); else if (init.serviceId) setStep(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!restored.current) return;
    sessionStorage.setItem(storeKey, JSON.stringify({ serviceId, barber, slot, name, phone, optIn, step, idem: idem.current }));
  }, [storeKey, serviceId, barber, slot, name, phone, optIn, step]);

  useEffect(() => {
    fetch(`/api/b/${slug}/catalog?service=${serviceId ?? ""}${staff ? "&staff=1" : ""}`).then((r) => r.json()).then(setCat).catch(() => setError("Sin conexión. Intenta de nuevo."));
  }, [slug, serviceId, staff, refresh]);

  const svc = cat?.services.find((s) => s.id === serviceId) ?? null;
  const barberNames = useMemo(() => Object.fromEntries((cat?.barbers ?? []).map((b) => [b.id, b.name])), [cat]);
  const assigned = cat?.barbers.find((b) => b.id === (slot?.barberId ?? (barber !== "any" ? barber : null))) ?? null;
  const anyNext = cat?.barbers.map((b) => b.next).filter(Boolean).sort((a, b) => (a!.date + String(a!.start).padStart(4, "0")).localeCompare(b!.date + String(b!.start).padStart(4, "0")))[0] ?? null;

  const go = (n: number) => { setError(null); setStep(n); top.current?.scrollIntoView({ block: "start" }); window.scrollTo({ top: 0 }); };
  const slotsUrl = useCallback((date: string | null) =>
    `/api/b/${slug}/slots?service=${serviceId}&barber=${barber}${date ? `&date=${date}` : ""}${staff ? "&staff=1" : ""}`, [slug, serviceId, barber, staff]);

  async function submit() {
    if (!svc || !slot) return;
    setBusy(true); setError(null); setAlts([]);
    try {
      const r = await fetch(`/api/b/${slug}/book`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ serviceId: svc.id, barberId: barber === "any" ? null : barber, date: slot.date, start: slot.start, name, phone, inviteOptIn: optIn, idempotencyKey: idem.current, inv: init.inv, staff, confirmed }),
      });
      const j = await r.json();
      if (!r.ok) {
        setError(j.error?.message ?? "No se pudo reservar.");
        setAlts(j.error?.alternatives ?? []);
        if (r.status === 409) { idem.current = crypto.randomUUID(); setRefresh((x) => x + 1); }
        setBusy(false);
        return;
      }
      sessionStorage.removeItem(storeKey);
      window.location.href = staff ? `/panel/cita/${j.id}?ok=Cita+guardada` : `/c/${j.token}?nueva=1`;
    } catch {
      setError("Sin conexión. Tu información sigue aquí; intenta de nuevo.");
      setBusy(false);
    }
  }

  const back = step > 0 ? <button type="button" className="back" onClick={() => go(step - 1)}>‹ {STEPS[step - 1]}</button>
    : <a href={staff ? "/panel" : `/b/${slug}`}>‹ {staff ? "Menú" : businessName}</a>;

  return (
    <div ref={top}>
      <div className="flow-top">
        <div className="wrap">
          <div className="row between">{back}<span className="small" style={{ opacity: 0.8 }}>Paso {step + 1} de 5</span></div>
          <div className="steps" aria-hidden="true">{STEPS.map((s, i) => <span key={s} className={i <= step ? "on" : ""} />)}</div>
        </div>
      </div>
      <main className="wrap" style={{ paddingBottom: 40 }}>
        {error && <div className="alert bad" role="alert">{error}</div>}
        {alts.length > 0 && (
          <div className="card">
            <div style={{ fontWeight: 700, marginBottom: 8 }}>Horarios cercanos disponibles</div>
            {alts.map((a) => (
              <button key={`${a.date}${a.start}${a.barberId}`} type="button" className="choice" onClick={() => { setSlot(a); setBarber(a.barberId); setAlts([]); setError(null); go(4); }}>
                <span className="t num">{diaTxt(a.date, cat?.today ?? a.date)}, {horaTxt(a.start)}</span>
                <span className="r small">con {barberNames[a.barberId] ?? ""}</span>
              </button>
            ))}
          </div>
        )}

        {step === 0 && (
          <section>
            <h1>Elige tu servicio</h1>
            {!cat && <p className="muted">Cargando…</p>}
            {cat?.services.map((s) => (
              <button key={s.id} type="button" className={`choice ${serviceId === s.id ? "on" : ""}`} aria-pressed={serviceId === s.id}
                onClick={() => { if (s.id !== serviceId) { setSlot(null); if (barber && barber !== "any" && !s.barber_ids.includes(barber)) setBarber(null); } setServiceId(s.id); go(barber && (barber === "any" || s.barber_ids.includes(barber)) ? 2 : 1); }}>
                <span className="grow"><span className="t" style={{ display: "block" }}>{s.name}</span><span className="small muted">{dur(s.duration_min)}{s.description ? ` · ${s.description}` : ""}</span></span>
                <span className="r"><b className="num" style={{ fontSize: "1.1rem" }}>{money(s.price_cents)}</b></span>
              </button>
            ))}
          </section>
        )}

        {step === 1 && svc && (
          <section>
            <h1>Elige a tu barbero</h1>
            <p className="muted" style={{ marginTop: -2 }}>{svc.name} · {dur(svc.duration_min)} · <span className="num">{money(svc.price_cents)}</span></p>
            <button type="button" className={`any-card ${barber === "any" ? "on" : ""}`} aria-pressed={barber === "any"} onClick={() => { setBarber("any"); setSlot(null); go(2); }}>
              <span className="ic">⚡</span>
              <span className="grow">
                <span className="display" style={{ fontSize: "1.35rem", display: "block", margin: 0 }}>Primero disponible</span>
                <span className="small" style={{ opacity: 0.85 }}>{anyNext ? <>Lo antes posible · <b className="num">{diaTxt(anyNext.date, cat!.today)}, {horaTxt(anyNext.start)}</b></> : "Sin espacios próximos"}</span>
              </span>
            </button>
            <div className="pick-grid">
              {cat?.barbers.map((b) => (
                <button key={b.id} type="button" className={`barber-card ${barber === b.id ? "on" : ""}`} aria-pressed={barber === b.id}
                  onClick={() => { if (barber !== b.id) setSlot(null); setBarber(b.id); go(2); }}>
                  <Portrait src={b.photo} name={b.name} />
                  <div className="meta">
                    <div className="name">{b.name}</div>
                    <div className="next">{b.next ? <>Próximo espacio · <b className="num">{diaTxt(b.next.date, cat.today).replace(/^./, (c) => c.toUpperCase())}, {horaTxt(b.next.start)}</b></> : "Sin espacios próximos"}</div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {step === 2 && svc && barber && (
          <section>
            <h1>Fecha y hora</h1>
            <div className="row" style={{ marginBottom: 10 }}>
              {assigned && barber !== "any" ? <span className="avatar">{ini(assigned.name)}{assigned.photo && <img src={assigned.photo} alt="" />}</span> : <span className="avatar" style={{ background: "var(--brick)" }}>⚡</span>}
              <div className="grow">
                <div style={{ fontWeight: 700 }}>{barber === "any" ? "Primero disponible" : assigned?.name}</div>
                <div className="small muted">{svc.name} · {dur(svc.duration_min)}</div>
              </div>
              <button type="button" className="btn ghost sm" onClick={() => go(1)}>Cambiar</button>
            </div>
            <SlotPicker url={slotsUrl} barberNames={barberNames} selected={slot} showBarber={barber === "any"} refreshKey={refresh}
              onPick={(s) => { setSlot(s); go(3); }}
              onNoSlots={<button type="button" className="btn line" style={{ marginTop: 10 }} onClick={() => go(1)}>Ver otro barbero</button>} />
          </section>
        )}

        {step === 3 && svc && slot && (
          <section>
            <h1>{staff ? "Datos del cliente" : "Tus datos"}</h1>
            <form onSubmit={(e) => { e.preventDefault(); go(4); }}>
              <label htmlFor="n">Nombre</label>
              <input id="n" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required maxLength={80} placeholder="¿Cómo te llamamos?" />
              <label htmlFor="p">Celular {staff && <span className="muted">(opcional)</span>}</label>
              <input id="p" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" required={!staff} pattern="[\d\s+()-]{10,18}" placeholder="10 dígitos" />
              <div className="hint">{staff ? "Para recordatorios por WhatsApp." : "Solo para tu cita. No necesitas crear cuenta."}</div>
              <label className="check">
                <input type="checkbox" checked={optIn} onChange={(e) => setOptIn(e.target.checked)} />
                <span>{staff ? "Acepta invitaciones para su próxima visita" : "Quiero recibir una invitación cuando se acerque mi próxima visita"}<span className="hint" style={{ display: "block" }}>Opcional. Puedes desactivarla cuando quieras.</span></span>
              </label>
              {staff && <label className="check"><input type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>El cliente ya confirmó (no necesita recordatorio)</span></label>}
              <button className="btn">Continuar</button>
            </form>
          </section>
        )}

        {step === 4 && svc && slot && (
          <section>
            <h1>Revisa y reserva</h1>
            <div className="ticket">
              <div className="head">
                <span className="avatar lg">{ini(assigned?.name ?? "")}{assigned?.photo && <img src={assigned.photo} alt={`Foto de ${assigned.name}`} />}</span>
                <div className="grow">
                  <div className="eyebrow" style={{ color: "#bdb6aa" }}>{barber === "any" ? "Primero disponible · te atiende" : "Te atiende"}</div>
                  <div className="display" style={{ fontSize: "1.6rem", margin: 0 }}>{assigned?.name}</div>
                </div>
              </div>
              <div className="body">
                <div className="small muted" style={{ textTransform: "capitalize", fontWeight: 600 }}>{diaTxt(slot.date, cat!.today)}</div>
                <div className="big-time num">{horaTxt(slot.start).split(" ")[0]}<small>{horaTxt(slot.start).split(" ").slice(1).join(" ")}</small></div>
                <table className="summary" style={{ marginTop: 10 }}>
                  <tbody>
                    <tr><td>Servicio</td><td>{svc.name}</td></tr>
                    <tr><td>Precio</td><td className="num">{money(svc.price_cents)}</td></tr>
                    <tr><td>Duración</td><td>{dur(svc.duration_min)} <span className="muted small">(termina {horaTxt(slot.start + svc.duration_min)})</span></td></tr>
                    <tr><td>Sucursal</td><td>{businessName}<div className="small muted" style={{ fontWeight: 500 }}>{branch}</div></td></tr>
                    <tr><td>A nombre de</td><td style={{ overflowWrap: "anywhere" }}>{name}{phone ? <div className="small muted num" style={{ fontWeight: 500 }}>{phone}</div> : null}</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
            <div style={{ height: 14 }} />
            <button type="button" className="btn" disabled={busy} onClick={submit}>{busy ? "Reservando…" : staff ? "Guardar cita" : "Reservar cita"}</button>
            <button type="button" className="btn ghost" onClick={() => go(2)}>Cambiar fecha u hora</button>
          </section>
        )}
      </main>
    </div>
  );
}
