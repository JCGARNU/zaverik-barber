"use client";
import { useState } from "react";

export default function AcceptOffer({ token, slug }: { token: string; slug: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div>
      {err && <div className="alert bad" role="alert">{err} <a href={`/b/${slug}/reservar`}>Ver otros horarios</a></div>}
      <button className="btn" disabled={busy} onClick={async () => {
        setBusy(true); setErr(null);
        const r = await fetch(`/api/o/${token}`, { method: "POST" });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { setErr(j.error?.message ?? "No se pudo apartar."); setBusy(false); return; }
        window.location.href = `/c/${j.manage}?nueva=1`;
      }}>{busy ? "Apartando…" : "Apartar este espacio"}</button>
    </div>
  );
}
