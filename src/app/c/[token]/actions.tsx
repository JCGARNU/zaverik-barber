"use client";
import { useCallback, useState } from "react";
import { type Slot, SlotPicker, diaTxt, horaTxt } from "@/components/slot-picker";

type B = { id: string; name: string; photo: string | null };

export default function ManageActions({ token, status, barberId, barbers, openChange, today }: {
  token: string; status: string; barberId: string; barbers: B[]; openChange: boolean; today: string;
}) {
  const [mode, setMode] = useState<"idle" | "change" | "cancel">(openChange ? "change" : "idle");
  const [who, setWho] = useState<string>(barberId);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [refresh, setRefresh] = useState(0);
  const names = Object.fromEntries(barbers.map((b) => [b.id, b.name]));

  async function act(body: Record<string, unknown>, reload = true) {
    setBusy(true); setMsg(null);
    const r = await fetch(`/api/c/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    setBusy(false);
    if (!r.ok) { setMsg({ error: j.error?.message ?? "No se pudo completar. Intenta de nuevo." }); setRefresh((x) => x + 1); return false; }
    if (reload) { setMsg({ ok: j.ok }); setTimeout(() => window.location.replace(`/c/${token}`), 900); }
    return true;
  }
  const url = useCallback((date: string | null) => `/api/c/${token}/slots?barber=${who}${date ? `&date=${date}` : ""}`, [token, who]);

  return (
    <div>
      {msg?.ok && <div className="alert ok" role="status">{msg.ok}</div>}
      {msg?.error && <div className="alert bad" role="alert">{msg.error}</div>}
      {mode === "idle" && (
        <div className="btns">
          {status === "booked" && <button className="btn" disabled={busy} onClick={() => act({ action: "confirm" })}>Confirmar cita</button>}
          {status === "confirmed" && <div className="alert ok" style={{ margin: 0 }}>Tu cita está confirmada. ¡Te esperamos!</div>}
          <button className="btn line" disabled={busy} onClick={async () => { setMode("change"); await act({ action: "change_request" }, false); }}>Cambiar horario</button>
          <button className="btn ghost" disabled={busy} onClick={() => setMode("cancel")}>Cancelar cita</button>
        </div>
      )}
      {mode === "cancel" && (
        <div className="card">
          <h2>¿Cancelar tu cita?</h2>
          <p>Liberaremos tu horario para alguien más. Esta acción no se puede deshacer.</p>
          <div className="btns">
            <button className="btn danger" disabled={busy} onClick={() => act({ action: "cancel", sure: true })}>Sí, cancelar mi cita</button>
            <button className="btn line" onClick={() => setMode("idle")}>No, conservarla</button>
          </div>
        </div>
      )}
      {mode === "change" && (
        <div>
          <h2>Elige otro horario</h2>
          <p className="small muted" style={{ marginTop: -4 }}>Tu cita actual sigue apartada hasta que confirmes la nueva.</p>
          <div className="chips" style={{ marginBottom: 10 }}>
            {barbers.map((b) => (
              <button key={b.id} type="button" className={`chip ${who === b.id ? "on" : ""}`} onClick={() => { setWho(b.id); setSlot(null); }}>
                <span className="avatar">{b.name[0]}{b.photo && <img src={b.photo} alt="" />}</span>{b.name.split(" ")[0]}
              </button>
            ))}
            <button type="button" className={`chip noimg ${who === "any" ? "on" : ""}`} onClick={() => { setWho("any"); setSlot(null); }}>⚡ Primero disponible</button>
          </div>
          <SlotPicker url={url} barberNames={names} selected={slot} onPick={setSlot} showBarber={who === "any"} refreshKey={refresh} />
          {slot && (
            <div className="card" style={{ marginTop: 14 }}>
              <div className="small muted">Nuevo horario</div>
              <div style={{ fontWeight: 800, fontSize: "1.15rem", textTransform: "capitalize" }} className="num">{diaTxt(slot.date, today)}, {horaTxt(slot.start)}</div>
              <div className="small">con {names[slot.barberId]}</div>
              <div style={{ height: 10 }} />
              <button className="btn" disabled={busy} onClick={() => act({ action: "reschedule", date: slot.date, start: slot.start, barberId: who === "any" ? null : who })}>Confirmar nuevo horario</button>
            </div>
          )}
          <button className="btn ghost" onClick={() => setMode("idle")}>Conservar mi horario actual</button>
        </div>
      )}
    </div>
  );
}
