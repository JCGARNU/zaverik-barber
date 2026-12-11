import { listBarbers, listServices } from "@/core/catalog";
import PanelHeader from "@/components/panel-header";
import { Toast } from "@/components/ui";
import { withBusiness } from "@/lib/db";
import { mxn } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { saveServiceAction } from "../team-actions";

export const dynamic = "force-dynamic";

type S = { id?: string; name?: string; description?: string | null; price_cents?: number; duration_min?: number; active?: boolean; barber_ids?: string[] };

function ServiceForm({ s, barbers }: { s: S; barbers: { id: string; name: string }[] }) {
  const k = s.id ?? "new";
  return (
    <form action={saveServiceAction}>
      {s.id && <input type="hidden" name="id" value={s.id} />}
      <label htmlFor={`n${k}`}>Nombre</label><input id={`n${k}`} name="name" defaultValue={s.name ?? ""} required />
      <label htmlFor={`d${k}`}>Descripción</label><input id={`d${k}`} name="description" defaultValue={s.description ?? ""} />
      <div className="row">
        <div className="grow"><label htmlFor={`p${k}`}>Precio (MXN)</label><input id={`p${k}`} name="price" inputMode="decimal" defaultValue={s.price_cents != null ? s.price_cents / 100 : ""} required /></div>
        <div className="grow"><label htmlFor={`t${k}`}>Duración (min)</label><input id={`t${k}`} name="duration" type="number" min={5} max={480} step={5} defaultValue={s.duration_min ?? 30} required /></div>
      </div>
      <label>Barberos habilitados</label>
      <div className="chips">{barbers.map((x) => <label key={x.id} className="chip noimg" style={{ margin: 0 }}><input type="checkbox" name="barbers" value={x.id} defaultChecked={s.barber_ids?.includes(x.id) ?? true} style={{ width: 20, height: 20, minHeight: 0, accentColor: "var(--brick)" }} />{x.name}</label>)}</div>
      <label className="check"><input type="checkbox" name="active" defaultChecked={s.active ?? true} /><span>Activo</span></label>
      <button className="btn">{s.id ? "Guardar cambios" : "Agregar servicio"}</button>
    </form>
  );
}

export default async function Servicios({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { business: b } = await requireStaff(["owner", "manager"]);
  const sp = await searchParams;
  const d = await withBusiness(b.id, async (tx) => ({ services: await listServices(tx, { all: true }), barbers: await listBarbers(tx) }));
  return (
    <div>
      <PanelHeader title="Servicios" sub="Cada servicio calcula sus horarios con su propia duración." />
      <main className="wrap">
        <Toast ok={sp.ok} error={sp.e} />
        {d.services.map((s) => (
          <details key={s.id} className="card">
            <summary className="row between" style={{ cursor: "pointer", listStyle: "none" }}>
              <div className="grow"><b>{s.name}</b>{!s.active && <span className="badge plain" style={{ marginLeft: 6 }}>Inactivo</span>}<div className="small muted">{s.duration_min} min · {s.barber_ids.length} barbero(s)</div></div>
              <b className="num">{mxn(s.price_cents)}</b>
            </summary>
            <ServiceForm s={s} barbers={d.barbers} />
          </details>
        ))}
        <div className="card"><h2>Nuevo servicio</h2><ServiceForm s={{}} barbers={d.barbers} /></div>
      </main>
    </div>
  );
}
