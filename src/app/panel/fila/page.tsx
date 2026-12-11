import Link from "next/link";
import { listBarbers, listServices } from "@/core/catalog";
import { queueView } from "@/core/queue";
import PanelHeader from "@/components/panel-header";
import Refresher from "@/components/refresher";
import { Toast } from "@/components/ui";
import { withBusiness } from "@/lib/db";
import { hora } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { addWalkinAction, leaveQueueAction, startWalkinAction } from "../actions";
import AddWalkin from "./estimate";

export const dynamic = "force-dynamic";

export default async function Fila({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { business: b } = await requireStaff(["owner", "manager"]);
  const sp = await searchParams;
  const d = await withBusiness(b.id, async (tx) => ({ q: await queueView(tx, b), services: await listServices(tx), barbers: await listBarbers(tx) }));
  const names = Object.fromEntries(d.barbers.map((x) => [x.id, x.name]));
  return (
    <div>
      <PanelHeader title="Fila" sub={`En fila: ${d.q.waiting.length} · ahora ${hora(d.q.clock.minutes)}`} />
      <main className="wrap wide">
        <Toast ok={sp.ok} error={sp.e} />
        <div className="row wrapr" style={{ marginBottom: 10 }}>
          <span className="badge st-live">En fila</span><span className="small muted">ya espera en el local</span>
          <Link href="/panel/avisame" className="small" style={{ marginLeft: "auto" }}>¿Prefiere que le avisen? → Avísame</Link>
        </div>
        {d.q.waiting.length === 0 && <div className="card muted">Nadie esperando.</div>}
        {d.q.waiting.map((w, i) => (
          <div key={w.id} className="card">
            <div className="row between" style={{ alignItems: "flex-start" }}>
              <div className="grow">
                <div className="small muted">#{i + 1} · llegó {new Date(w.created_at).toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", timeZone: b.timezone })}</div>
                <div style={{ fontWeight: 800, fontSize: "1.1rem", overflowWrap: "anywhere" }}>{w.name}</div>
                <div className="small">{w.service_name} · {w.duration_min} min · {w.preferred_barber_id ? `prefiere a ${names[w.preferred_barber_id]?.split(" ")[0]}` : "cualquier barbero"}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                {w.start != null ? <><div className="display num" style={{ fontSize: "1.8rem", margin: 0 }}>{hora(w.start)}</div>
                  <div className="small">{w.waitMin! <= 0 ? "ya puede pasar" : `~${w.waitMin} min`} · {names[w.barberId!]?.split(" ")[0]}</div></>
                  : <div className="small" style={{ color: "var(--brick)", fontWeight: 700 }}>Hoy ya no cabe</div>}
              </div>
            </div>
            <div className="acts row wrapr" style={{ marginTop: 10, gap: 6 }}>
              {d.barbers.filter((x) => d.services.find((s) => s.id === w.service_id)?.barber_ids.includes(x.id)).map((x) => (
                <form key={x.id} action={startWalkinAction}><input type="hidden" name="id" value={w.id} /><input type="hidden" name="barber" value={x.id} />
                  <button className={`btn xs ${w.barberId === x.id ? "" : "line"}`}>Pasa con {x.name.split(" ")[0]}</button></form>
              ))}
              <form action={leaveQueueAction}><input type="hidden" name="id" value={w.id} /><button className="btn xs ghost">Se fue</button></form>
            </div>
          </div>
        ))}
        <AddWalkin services={d.services} barbers={d.barbers.map((x) => ({ id: x.id, name: x.name }))} action={addWalkinAction} />
        <div className="center"><Refresher /></div>
      </main>
    </div>
  );
}
