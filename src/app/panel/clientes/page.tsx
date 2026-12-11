import Link from "next/link";
import { searchCustomers } from "@/core/customers";
import PanelHeader from "@/components/panel-header";
import { withBusiness } from "@/lib/db";
import { fechaCorta, telefono } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Clientes({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { business: b } = await requireStaff(["owner", "manager"]);
  const q = (await searchParams).q ?? "";
  const list = await withBusiness(b.id, (tx) => searchCustomers(tx, q));
  return (
    <div>
      <PanelHeader title="Clientes" sub="Cuándo vino, quién lo atendió y si tiene otra cita." />
      <main className="wrap">
        <form role="search" className="row" style={{ marginBottom: 12 }}>
          <input name="q" defaultValue={q} placeholder="Nombre o celular" aria-label="Buscar cliente" />
          <button className="btn sm dark">Buscar</button>
        </form>
        {list.map((c) => (
          <Link key={c.id} href={`/panel/clientes/${c.id}`} className="list-item">
            <div className="grow">
              <div style={{ fontWeight: 800, overflowWrap: "anywhere" }}>{c.name}</div>
              <div className="small muted num">{telefono(c.phone)}</div>
              <div className="small">{c.visits} visita(s){c.last_visit ? ` · última ${fechaCorta(c.last_visit)}` : ""}</div>
            </div>
            <div style={{ textAlign: "right" }} className="small">
              {c.next_date ? <span className="badge st-confirmed">Cita {fechaCorta(c.next_date)}</span> : <span className="muted">Sin cita</span>}
              {!c.invite_opt_in && <div className="tiny muted" style={{ marginTop: 4 }}>Sin invitaciones</div>}
            </div>
          </Link>
        ))}
      </main>
    </div>
  );
}
