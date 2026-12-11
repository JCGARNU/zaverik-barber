import Link from "next/link";
import { notFound } from "next/navigation";
import { nowFor } from "@/core/availability";
import { customerDetail } from "@/core/customers";
import PanelHeader from "@/components/panel-header";
import { StatusBadge, Toast } from "@/components/ui";
import { withBusiness } from "@/lib/db";
import { fechaCorta, hora, mxn, ORIGEN, telefono } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { updateCustomerAction } from "../../team-actions";

export const dynamic = "force-dynamic";

export default async function Cliente({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { business: b } = await requireStaff(["owner", "manager"]);
  const { id } = await params;
  const sp = await searchParams;
  const clock = nowFor(b);
  const d = await withBusiness(b.id, async (tx) => {
    const det = await customerDetail(tx, id, clock);
    if (!det) return null;
    const { rows: svc } = await tx.query("SELECT id, name FROM services");
    return { ...det, svc: Object.fromEntries(svc.map((s) => [s.id, s.name])) };
  });
  if (!d) notFound();
  const { customer: c, visits } = d;
  const upcoming = visits.filter((v) => ["booked", "confirmed"].includes(v.status) && v.date >= clock.date).reverse();
  const done = visits.filter((v) => v.status === "completed");
  return (
    <div>
      <PanelHeader title={c.name} sub={telefono(c.phone)} back="/panel/clientes" backLabel="Clientes" />
      <main className="wrap">
        <Toast ok={sp.ok} error={sp.e} />
        <div className="kpis" style={{ marginBottom: 12 }}>
          <div className="kpi"><div className="v num">{done.length}</div><div className="l">visitas completadas</div></div>
          <div className="kpi"><div className="v num">{mxn(done.reduce((s, v) => s + (v.amount_cents ?? 0), 0))}</div><div className="l">importe registrado</div></div>
        </div>
        <div className="card">
          <h3>Próxima cita</h3>
          {upcoming.length ? upcoming.map((v) => <Link key={v.id} href={`/panel/cita/${v.id}`} className="list-item"><div className="grow"><b>{fechaCorta(v.date)}, {hora(v.start_min)}</b><div className="small">{v.service} con {v.barber}</div></div><StatusBadge status={v.status} /></Link>)
            : <p className="small muted">No tiene cita futura. <Link href={`/panel/nueva-cita?nombre=${encodeURIComponent(c.name)}&tel=${c.phone ?? ""}`}>Agendar</Link></p>}
        </div>
        <div className="card">
          <h3>Frecuencia de regreso</h3>
          {d.returns.length === 0 && <p className="small muted">Sin visitas completadas todavía.</p>}
          {d.returns.map((r) => (
            <div key={r.serviceId} className="small" style={{ padding: "6px 0", borderBottom: "1px solid var(--line)" }}>
              <b>{d.svc[r.serviceId]}</b> · {r.visits} visita(s) · {r.interval ? <>cada <b>{r.interval} días</b> ({r.basis === "mediana" ? "mediana de sus visitas" : "frecuencia acordada"}) · le toca el <b>{fechaCorta(r.due!)}</b></> : "falta historial (3 visitas) o frecuencia acordada"}
              {r.hasFuture && <span className="badge st-confirmed" style={{ marginLeft: 6 }}>ya tiene cita</span>}
            </div>
          ))}
          <form action={updateCustomerAction}>
            <input type="hidden" name="id" value={c.id} />
            <label className="check"><input type="checkbox" name="optin" defaultChecked={c.invite_opt_in} /><span>Acepta invitaciones para su próxima visita</span></label>
            <label htmlFor="f">Frecuencia acordada (días)</label>
            <input id="f" name="freq" type="number" min={3} max={180} defaultValue={c.agreed_frequency_days ?? ""} placeholder="Se usa con menos de 3 visitas" />
            <label htmlFor="no">Notas</label><input id="no" name="notes" defaultValue={c.notes ?? ""} placeholder="Ej. degradado bajo, número 2" />
            <div style={{ height: 12 }} />
            <button className="btn line">Guardar</button>
          </form>
        </div>
        <h3>Historial</h3>
        <table className="plain">
          <thead><tr><th>Fecha</th><th>Servicio</th><th>Barbero</th><th style={{ textAlign: "right" }}>Importe</th></tr></thead>
          <tbody>
            {visits.map((v) => (
              <tr key={v.id}>
                <td className="num">{fechaCorta(v.date)}<div className="tiny muted">{ORIGEN[v.source]}</div></td>
                <td>{v.service}<div><StatusBadge status={v.status} /></div></td>
                <td>{v.barber.split(" ")[0]}</td>
                <td className="num" style={{ textAlign: "right" }}>{v.amount_cents != null ? mxn(v.amount_cents) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </main>
    </div>
  );
}
