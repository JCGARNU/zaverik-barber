import { nowFor } from "@/core/availability";
import { listBarbers, listServices } from "@/core/catalog";
import PanelHeader from "@/components/panel-header";
import { Toast } from "@/components/ui";
import { withBusiness } from "@/lib/db";
import { addDays, DIAS_CORTOS, fechaCorta, hhmm, hora, telefono } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { addWaitlistAction, closeWaitlistAction } from "../actions";

export const dynamic = "force-dynamic";

export default async function Avisame({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { business: b } = await requireStaff(["owner", "manager"]);
  const sp = await searchParams;
  const today = nowFor(b).date;
  const d = await withBusiness(b.id, async (tx) => ({
    services: await listServices(tx), barbers: await listBarbers(tx),
    list: (await tx.query(
      `SELECT w.*, c.name, c.phone, s.name AS service, br.name AS barber,
              (SELECT count(*)::int FROM offers o WHERE o.waitlist_id = w.id) AS offers
       FROM waitlist w JOIN customers c ON c.id = w.customer_id JOIN services s ON s.id = w.service_id LEFT JOIN barbers br ON br.id = w.preferred_barber_id
       WHERE w.status = 'active' AND w.date_to >= $1 ORDER BY w.created_at`, [today])).rows,
  }));
  return (
    <div>
      <PanelHeader title="Avísame" sub="Si se libera un horario compatible, aparece en Pendientes para ofrecérselo." />
      <main className="wrap wide">
        <Toast ok={sp.ok} error={sp.e} />
        {d.list.length === 0 && <div className="card muted">Nadie en lista de espera.</div>}
        {d.list.map((w) => (
          <div key={w.id} className="card">
            <div className="row between" style={{ alignItems: "flex-start" }}>
              <div className="grow">
                <div style={{ fontWeight: 800, overflowWrap: "anywhere" }}>{w.name}</div>
                <div className="small num">{telefono(w.phone)}</div>
                <div className="small">{w.service} · {w.barber ? `con ${w.barber}` : "cualquier barbero"}</div>
                <div className="small muted">{w.weekdays.length === 7 ? "Cualquier día" : w.weekdays.map((x: number) => DIAS_CORTOS[x]).join(", ")} · <span className="num">{hora(w.from_min)} – {hora(w.to_min)}</span> · del {fechaCorta(w.date_from)} al {fechaCorta(w.date_to)}</div>
                {w.offers > 0 && <span className="badge st-confirmed">{w.offers} oferta(s)</span>}
              </div>
              <form action={closeWaitlistAction}><input type="hidden" name="id" value={w.id} /><button className="btn xs ghost">Quitar</button></form>
            </div>
          </div>
        ))}
        <form action={addWaitlistAction} className="card">
          <h2>Avísame si se libera un horario</h2>
          <p className="small muted" style={{ marginTop: -4 }}>Para quien acepta que le escriban si aparece un espacio compatible. Ofrecer no aparta: el cliente lo confirma desde su enlace.</p>
          <label htmlFor="n">Nombre</label><input id="n" name="name" required />
          <label htmlFor="p">Celular (WhatsApp)</label><input id="p" name="phone" required inputMode="tel" placeholder="10 dígitos" />
          <label htmlFor="s">Servicio</label>
          <select id="s" name="service">{d.services.map((s) => <option key={s.id} value={s.id}>{s.name} · {s.duration_min} min</option>)}</select>
          <label htmlFor="b">Barbero preferido</label>
          <select id="b" name="barber"><option value="">Cualquiera</option>{d.barbers.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
          <label>Días que le sirven</label>
          <div className="chips">{[1, 2, 3, 4, 5, 6, 0].map((x) => <label key={x} className="chip noimg" style={{ margin: 0 }}><input type="checkbox" name="days" value={x} defaultChecked style={{ width: 20, minHeight: 0, height: 20, accentColor: "var(--brick)" }} /> {DIAS_CORTOS[x]}</label>)}</div>
          <div className="row">
            <div className="grow"><label htmlFor="f">Desde</label><input id="f" name="from" type="time" defaultValue="10:00" step={900} /></div>
            <div className="grow"><label htmlFor="t">Hasta</label><input id="t" name="to" type="time" defaultValue="20:00" step={900} /></div>
          </div>
          <div className="row">
            <div className="grow"><label htmlFor="df">Fechas: del</label><input id="df" name="date_from" type="date" defaultValue={today} /></div>
            <div className="grow"><label htmlFor="dt">al</label><input id="dt" name="date_to" type="date" defaultValue={addDays(today, 7)} /></div>
          </div>
          <div style={{ height: 14 }} />
          <button className="btn">Agregar a Avísame</button>
          <input type="hidden" name="_" value={hhmm(0)} />
        </form>
      </main>
    </div>
  );
}
