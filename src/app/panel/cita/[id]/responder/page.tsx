import { notFound } from "next/navigation";
import { messageVars, RESPONSE_TEMPLATE, type Response } from "@/core/pending";
import { getTemplates, render, TEMPLATE_LABEL } from "@/core/templates";
import PanelHeader from "@/components/panel-header";
import WaFlow from "@/components/wa-flow";
import { withBusiness } from "@/lib/db";
import { baseUrl, requireStaff } from "@/lib/session";
import { logReplyAction } from "../../../actions";

export const dynamic = "force-dynamic";
const DONE: Record<Response, string> = { confirm: "Registrado: confirmó por chat.", change: "Registrado: pidió cambio. Su cita sigue apartada.", cancel: "Registrado: canceló. El horario quedó libre." };

export default async function Responder({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ r?: string }> }) {
  const { business: b } = await requireStaff(["owner", "manager"]);
  const { id } = await params;
  const r = ((await searchParams).r ?? "confirm") as Response;
  if (!RESPONSE_TEMPLATE[r]) notFound();
  const base = await baseUrl();
  const m = await withBusiness(b.id, async (tx) => {
    const { rows: [a] } = await tx.query("SELECT customer_id FROM appointments WHERE id = $1", [id]);
    if (!a) return null;
    const { vars, phone } = await messageVars(tx, b, { customerId: a.customer_id, appointmentId: id }, base);
    const key = RESPONSE_TEMPLATE[r];
    return { key, text: render((await getTemplates(tx))[key], vars), phone, customerId: a.customer_id as string };
  });
  if (!m) notFound();
  return (
    <div>
      <PanelHeader title="Contestar por WhatsApp" back={`/panel/cita/${id}`} backLabel="Cita" />
      <main className="wrap">
        <div className="alert ok">{DONE[r]}</div>
        <p className="small muted">Plantilla: {TEMPLATE_LABEL[m.key]}</p>
        <WaFlow phone={m.phone} text={m.text} templateKey={m.key} hidden={{ customer: m.customerId, appointment: id, back: `/panel/cita/${id}` }}
          action={logReplyAction} leaveHref={`/panel/cita/${id}`} />
      </main>
    </div>
  );
}
