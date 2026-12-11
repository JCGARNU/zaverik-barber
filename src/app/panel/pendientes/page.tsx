import Link from "next/link";
import { nowFor } from "@/core/availability";
import { KIND_ACTION, KIND_LABEL, listPending, refreshPending, type PendingCard } from "@/core/pending";
import PanelHeader from "@/components/panel-header";
import { Toast } from "@/components/ui";
import { withBusiness } from "@/lib/db";
import { capital, diaRelativo, fechaCorta, hora } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { dismissAction, reopenAction, snoozeAction } from "../actions";

export const dynamic = "force-dynamic";

const TABS = [["open", "Por atender"], ["snoozed", "Pospuestos"], ["sent", "Enviados"]] as const;

function reason(p: PendingCard, today: string) {
  const when = p.date ? `${capital(diaRelativo(p.date, today))}, ${hora(p.start_min!)}` : "";
  switch (p.kind) {
    case "confirm": return `Cita sin confirmar · ${when}`;
    case "change": return `Pidió otro horario · cita actual ${when}`;
    case "offer": return `Se liberó ${when} y coincide con su lista de espera`;
    case "return": return `Le toca regresar el ${fechaCorta(p.due_date!)} · sin cita futura`;
  }
}

export default async function Pendientes({ searchParams }: { searchParams: Promise<{ t?: string; ok?: string; e?: string }> }) {
  const { business: b } = await requireStaff(["owner", "manager"]);
  const sp = await searchParams;
  const tab = (TABS.find(([k]) => k === sp.t)?.[0] ?? "open") as string;
  const today = nowFor(b).date;
  const d = await withBusiness(b.id, async (tx) => {
    await refreshPending(tx, b);
    const counts: Record<string, number> = {};
    for (const [k] of TABS) counts[k] = (await listPending(tx, [k])).length;
    return { list: await listPending(tx, [tab]), counts };
  });
  const here = `/panel/pendientes?t=${tab}`;
  return (
    <div>
      <PanelHeader title="Pendientes" sub="La app prepara el mensaje; tú lo envías desde tu WhatsApp." />
      <main className="wrap wide">
        <Toast ok={sp.ok} error={sp.e} />
        <nav className="tabs">{TABS.map(([k, l]) => <Link key={k} href={`/panel/pendientes?t=${k}`} className={tab === k ? "on" : ""}>{l} <span className="num">{d.counts[k]}</span></Link>)}</nav>
        {d.list.length === 0 && <div className="card muted">{tab === "open" ? "Nada pendiente. 💈" : "Vacío."}</div>}
        {d.list.map((p) => (
          <div key={p.id} className={`card pending k-${p.kind}`}>
            <div className="eyebrow" style={{ color: "var(--muted)" }}>{KIND_LABEL[p.kind]}</div>
            <div style={{ fontWeight: 800, fontSize: "1.12rem", overflowWrap: "anywhere" }}>{p.customer_name}</div>
            <div className="small">{reason(p, today)}</div>
            <div className="small muted">{[p.service_name, p.barber_name && `con ${p.barber_name}`].filter(Boolean).join(" · ")}</div>
            {p.last_sent_at && <div className="small" style={{ color: "var(--st-confirmed)", fontWeight: 600 }}>Envío reportado {new Date(p.last_sent_at).toLocaleString("es-MX", { timeZone: b.timezone, dateStyle: "short", timeStyle: "short" })}</div>}
            <div className="row wrapr" style={{ gap: 6, marginTop: 10 }}>
              <Link className="btn sm" href={`/panel/pendientes/${p.id}`}>{KIND_ACTION[p.kind]}</Link>
              {p.appointment_id && <Link className="btn sm line" href={`/panel/cita/${p.appointment_id}#responder`}>Registrar respuesta</Link>}
              {tab !== "snoozed" && <form action={snoozeAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="hours" value="3" /><input type="hidden" name="back" value={here} /><button className="btn xs ghost">Posponer 3 h</button></form>}
              {tab !== "open" && <form action={reopenAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="back" value={here} /><button className="btn xs ghost">Volver a pendientes</button></form>}
              <form action={dismissAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="back" value={here} /><button className="btn xs ghost">Descartar</button></form>
            </div>
          </div>
        ))}
      </main>
    </div>
  );
}
