"use client";
import { useEffect, useState } from "react";

/**
 * Flujo manual de WhatsApp: el encargado revisa y edita el texto, abre su propio WhatsApp con wa.me
 * y pulsa Enviar ahí. Al regresar elige "Marcar como enviado" o "Dejar pendiente".
 * Abrir el chat por sí solo nunca acredita el envío.
 */
export default function WaFlow({ phone, text, templateKey, hidden, action, leaveHref, sentLabel = "Marcar como enviado" }: {
  phone: string | null; text: string; templateKey: string; hidden: Record<string, string>;
  action: (f: FormData) => Promise<void>; leaveHref: string; sentLabel?: string;
}) {
  const [body, setBody] = useState(text);
  const [opened, setOpened] = useState(false);
  const [back, setBack] = useState(false);
  useEffect(() => {
    if (!opened) return;
    const onVis = () => { if (document.visibilityState === "visible") setBack(true); };
    document.addEventListener("visibilitychange", onVis);
    const t = setTimeout(() => setBack(true), 1500);
    return () => { document.removeEventListener("visibilitychange", onVis); clearTimeout(t); };
  }, [opened]);
  const digits = (phone ?? "").replace(/\D/g, "");
  const wa = `https://wa.me/${digits.length === 10 ? `52${digits}` : digits}?text=${encodeURIComponent(body)}`;
  return (
    <div>
      <label htmlFor="msg">Texto final (puedes editarlo)</label>
      <textarea id="msg" value={body} onChange={(e) => setBody(e.target.value)} rows={7} />
      <div className="small muted" style={{ margin: "8px 0 4px" }}>Vista previa</div>
      <div className="bubble">{body}</div>
      <div style={{ height: 14 }} />
      {!digits ? <div className="alert bad">Este cliente no tiene celular registrado.</div> : (
        <a className="btn wa" href={wa} target="_blank" rel="noopener" onClick={() => { setOpened(true); setBack(false); }} data-testid="open-wa">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.5 3.5A11 11 0 003.1 17.1L2 22l5-1.1A11 11 0 1020.5 3.5z" /></svg>
          Abrir WhatsApp
        </a>
      )}
      {opened && back && (
        <div className="card" style={{ marginTop: 14, borderColor: "var(--carbon)" }} role="dialog" aria-label="¿Enviaste el mensaje?">
          <h3>¿Enviaste el mensaje?</h3>
          <p className="small muted" style={{ marginTop: 0 }}>Solo cuenta si pulsaste Enviar en WhatsApp.</p>
          <div className="btns two">
            <form action={action}>
              {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
              <input type="hidden" name="template" value={templateKey} />
              <input type="hidden" name="body" value={body} />
              <button className="btn dark">{sentLabel}</button>
            </form>
            <a className="btn line" href={leaveHref}>Dejar pendiente</a>
          </div>
        </div>
      )}
    </div>
  );
}
