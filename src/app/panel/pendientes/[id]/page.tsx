import Link from "next/link";
import { notFound } from "next/navigation";
import { nowFor } from "@/core/availability";
import { KIND_LABEL, prepareMessage } from "@/core/pending";
import { TEMPLATE_LABEL } from "@/core/templates";
import PanelHeader from "@/components/panel-header";
import WaFlow from "@/components/wa-flow";
import { withBusiness } from "@/lib/db";
import { capital, diaRelativo, hora, telefono } from "@/lib/format";
import { baseUrl, requireStaff } from "@/lib/session";
import { markSentAction, snoozeAction } from "../../actions";

export const dynamic = "force-dynamic";

export default async function Pendiente({ params }: { params: Promise<{ id: string }> }) {
  const { business: b } = await requireStaff(["owner", "manager"]);
  const { id } = await params;
  const base = await baseUrl();
  const m = await withBusiness(b.id, (tx) => prepareMessage(tx, b, id, base).catch(() => null));
  if (!m) notFound();
  const p = m.card;
  const today = nowFor(b).date;
  return (
    <div>
      <PanelHeader title={KIND_LABEL[p.kind]} back="/panel/pendientes" backLabel="Pendientes" />
      <main className="wrap">
        <div className="card">
          <div style={{ fontWeight: 800, fontSize: "1.15rem" }}>{p.customer_name}</div>
          <div className="small num">{telefono(p.phone)}</div>
          {p.date && <div className="small">{p.service_name} con {p.barber_name} · {capital(diaRelativo(p.date, today))}, {hora(p.start_min!)}</div>}
          {!p.date && p.service_name && <div className="small">{p.service_name}{p.barber_name ? ` con ${p.barber_name}` : ""}</div>}
          <div className="small muted">Plantilla: {TEMPLATE_LABEL[m.templateKey]}</div>
        </div>
        <WaFlow phone={m.phone} text={m.text} templateKey={m.templateKey} hidden={{ id: p.id, back: "/panel/pendientes" }} action={markSentAction} leaveHref="/panel/pendientes?ok=Sigue+pendiente" />
        <hr className="rule" />
        <div className="row wrapr" style={{ gap: 6 }}>
          {p.appointment_id && <Link className="btn sm line" href={`/panel/cita/${p.appointment_id}#responder`}>Registrar respuesta</Link>}
          <form action={snoozeAction}><input type="hidden" name="id" value={p.id} /><input type="hidden" name="hours" value="24" /><button className="btn sm ghost">Posponer a mañana</button></form>
        </div>
      </main>
    </div>
  );
}
