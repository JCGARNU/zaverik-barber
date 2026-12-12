import Link from "next/link";
import { notFound } from "next/navigation";
import { nowFor } from "@/core/availability";
import PanelHeader from "@/components/panel-header";
import { Avatar, StatusBadge, Toast } from "@/components/ui";
import { withBusiness } from "@/lib/db";
import { appointmentView } from "@/lib/links";
import { capital, diaRelativo, duracion, hora, mxn, ORIGEN, telefono } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { cancelAction, confirmAction, recordResponseAction } from "../../actions";

export const dynamic = "force-dynamic";

const EV: Record<string, string> = { created: "Creada", confirmed: "Confirmada", rescheduled: "Cambio de horario", cancelled: "Cancelada", started: "Inició servicio",
  completed: "Terminada", delayed: "Retraso registrado", no_show: "No vino", change_requested: "Pidió cambio de horario" };
const ACT: Record<string, string> = { customer: "cliente", staff: "barbería", system: "sistema" };

export default async function Cita({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { business: b } = await requireStaff(["owner", "manager"]);
  const { id } = await params;
  const sp = await searchParams;
  const today = nowFor(b).date;
  const d = await withBusiness(b.id, async (tx) => {
    const a = await appointmentView(tx, id);
    if (!a) return null;
    const { rows: events } = await tx.query("SELECT kind, actor, data, at FROM appointment_events WHERE appointment_id = $1 ORDER BY at", [id]);
    const { rows: msgs } = await tx.query("SELECT template_key, reported_at FROM message_log WHERE appointment_id = $1 ORDER BY reported_at", [id]);
    return { a, events, msgs };
  });
  if (!d) notFound();
  const { a } = d;
  const active = ["booked", "confirmed"].includes(a.status);
  const here = `/panel/cita/${id}`;
  return (
    <div>
      <PanelHeader title={a.customer_name} sub={`${a.service_name} · ${capital(diaRelativo(a.date, today))}, ${hora(a.start_min)}`} back={`/panel/hoy?b=${a.barber_id}`} backLabel="Agenda" />
      <main className="wrap">
        <Toast ok={sp.ok} error={sp.e} />
        <div className="card">
          <div className="row"><Avatar src={a.barber_photo} name={a.barber_name} size="lg" /><div className="grow"><div className="small muted">Con</div><div style={{ fontWeight: 800 }}>{a.barber_name}</div></div><StatusBadge status={a.status} /></div>
          <table className="summary" style={{ marginTop: 10 }}><tbody>
            <tr><td>Horario</td><td className="num">{hora(a.start_min)} – {hora(a.end_min + a.delay_min)}</td></tr>
            <tr><td>Servicio</td><td>{a.service_name} · {duracion(a.duration_min)}</td></tr>
            <tr><td>Precio</td><td className="num">{mxn(a.price_cents)}{a.amount_cents != null ? ` · cobrado ${mxn(a.amount_cents)}` : ""}</td></tr>
            <tr><td>Cliente</td><td><Link href={`/panel/clientes/${a.customer_id}`}>{a.customer_name}</Link><div className="small num">{telefono(a.phone)}</div></td></tr>
            <tr><td>Origen</td><td>{ORIGEN[a.source]}{a.chose_any ? " · Primero disponible" : ""}</td></tr>
            {a.confirmed_via && <tr><td>Confirmó</td><td>{{ link: "desde su enlace", chat: "por chat", staff: "en mostrador" }[a.confirmed_via as string]}</td></tr>}
          </tbody></table>
        </div>

        {active && (
          <section id="responder" className="card">
            <h2>Registrar respuesta</h2>
            <p className="small muted" style={{ marginTop: -4 }}>Si el cliente contestó directo en el chat, registra lo que dijo. Después podrás abrir WhatsApp con la contestación predefinida.</p>
            <div className="btns">
              {a.status === "booked" && <form action={recordResponseAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="response" value="confirm" /><input type="hidden" name="back" value={here} /><button className="btn dark">Confirmó</button></form>}
              <form action={recordResponseAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="response" value="change" /><input type="hidden" name="back" value={here} /><button className="btn line">Pidió cambio</button></form>
              <form action={recordResponseAction} className="card" style={{ margin: 0, background: "var(--carbon-2)" }}>
                <input type="hidden" name="id" value={id} /><input type="hidden" name="response" value="cancel" /><input type="hidden" name="back" value={here} />
                <label className="check" style={{ margin: "0 0 10px" }}><input type="checkbox" name="sure" value="1" required /><span>Confirmo que el cliente pidió cancelar</span></label>
                <button className="btn danger">Canceló</button>
              </form>
            </div>
          </section>
        )}
        {active && (
          <div className="card">
            <h3>Acciones de la barbería</h3>
            <div className="btns">
              {a.status === "booked" && <form action={confirmAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={here} /><button className="btn line">Confirmada en mostrador</button></form>}
              <Link className="btn line" href={`/panel/cita/${id}/cambiar`}>Cambiar horario</Link>
            </div>
          </div>
        )}
        <h3 style={{ marginTop: 18 }}>Historial</h3>
        <ul className="small" style={{ paddingLeft: 18 }}>
          {d.events.map((e, i) => <li key={i}>{new Date(e.at).toLocaleString("es-MX", { timeZone: b.timezone, dateStyle: "short", timeStyle: "short" })} · {EV[e.kind] ?? e.kind} ({ACT[e.actor]}){e.data?.minutes ? ` +${e.data.minutes} min` : ""}{e.data?.via ? ` · ${e.data.via === "link" ? "enlace" : e.data.via === "chat" ? "chat" : "mostrador"}` : ""}</li>)}
          {d.msgs.map((m, i) => <li key={`m${i}`}>{new Date(m.reported_at).toLocaleString("es-MX", { timeZone: b.timezone, dateStyle: "short", timeStyle: "short" })} · Mensaje enviado (reportado): {m.template_key}</li>)}
        </ul>
      </main>
    </div>
  );
}
