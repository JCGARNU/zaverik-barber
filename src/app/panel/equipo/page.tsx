import Link from "next/link";
import { listBarbers } from "@/core/catalog";
import PanelHeader from "@/components/panel-header";
import { Icon, Portrait, Toast } from "@/components/ui";
import { withBusiness } from "@/lib/db";
import { requireStaff } from "@/lib/session";
import { createBarberAction } from "../team-actions";

export const dynamic = "force-dynamic";

export default async function Equipo({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { business: b } = await requireStaff(["owner", "manager"]);
  const sp = await searchParams;
  const barbers = await withBusiness(b.id, (tx) => listBarbers(tx, { all: true }));
  return (
    <div>
      <PanelHeader title="Equipo" sub="Foto, servicios, horario, descansos y ausencias." />
      <main className="wrap wide">
        <Toast ok={sp.ok} error={sp.e} />
        <div className="crew" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
          {barbers.map((x) => (
            <Link key={x.id} href={`/panel/equipo/${x.id}`} style={{ color: "inherit", textDecoration: "none", opacity: x.active ? 1 : 0.5 }}>
              <Portrait src={x.photo} name={x.name} />
              <div style={{ fontWeight: 800, marginTop: 6, overflowWrap: "anywhere" }}>{x.name}</div>
              <div className="small muted">{x.active ? `${x.service_ids.length} servicios` : "Inactivo"} · Editar <Icon name="next" size={14} /></div>
            </Link>
          ))}
        </div>
        <form action={createBarberAction} className="card" style={{ marginTop: 18 }}>
          <h2>Agregar barbero</h2>
          <label htmlFor="n">Nombre visible</label>
          <input id="n" name="name" required placeholder="Ej. Luis Ramírez" />
          <div style={{ height: 12 }} />
          <button className="btn">Agregar</button>
        </form>
      </main>
    </div>
  );
}
