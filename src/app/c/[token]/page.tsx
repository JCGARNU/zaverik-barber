import Link from "next/link";
import { nowFor } from "@/core/availability";
import { listBarbers } from "@/core/catalog";
import { StatusBadge } from "@/components/ui";
import { appointmentView, withToken } from "@/lib/links";
import { capital, diaRelativo, duracion, hora, iniciales, mxn } from "@/lib/format";
import ManageActions from "./actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Tu cita", robots: { index: false } };

export default async function MiCita({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ nueva?: string; cambiar?: string }> }) {
  const { token } = await params;
  const sp = await searchParams;
  const data = await withToken(token, "manage", async (tx, b, t) => {
    const a = await appointmentView(tx, t.appointment_id!);
    const barbers = (await listBarbers(tx)).filter((x) => x.service_ids.includes(a.service_id)).map((x) => ({ id: x.id, name: x.name, photo: x.photo }));
    return { b, a, barbers, today: nowFor(b).date };
  });
  if (!data) {
    return <main className="wrap" style={{ paddingTop: 40 }}><h1>Enlace vencido</h1><p>Este enlace ya no es válido. Si necesitas cambiar tu cita, escríbele a la barbería.</p></main>;
  }
  const { b, a, barbers, today } = data;
  const active = ["booked", "confirmed"].includes(a.status);
  return (
    <div>
      <div className="flow-top"><div className="wrap"><Link href={`/b/${b.slug}`}>‹ {b.name}</Link></div></div>
      <main className="wrap" style={{ paddingBottom: 40 }}>
        {sp.nueva && <div className="alert ok" role="status"><b>¡Cita reservada!</b> Guarda este enlace: aquí puedes confirmar, cambiar o cancelar.</div>}
        <div className="eyebrow">Comprobante</div>
        <h1>{a.status === "cancelled" ? "Cita cancelada" : a.status === "completed" ? "Visita completada" : "Tu cita"}</h1>
        <div className="ticket">
          <div className="head">
            <span className="avatar lg">{iniciales(a.barber_name)}{a.barber_photo && <img src={a.barber_photo} alt={`Foto de ${a.barber_name}`} />}</span>
            <div className="grow">
              <div className="eyebrow" style={{ color: "#bdb6aa" }}>Te atiende</div>
              <div className="display" style={{ fontSize: "1.6rem", margin: 0 }}>{a.barber_name}</div>
            </div>
            <StatusBadge status={a.status} />
          </div>
          <div className="body">
            <div className="small muted" style={{ fontWeight: 600 }}>{capital(diaRelativo(a.date, today))}</div>
            <div className="big-time num">{hora(a.start_min).split(" ")[0]}<small>{hora(a.start_min).split(" ").slice(1).join(" ")}</small></div>
            <table className="summary" style={{ marginTop: 10 }}>
              <tbody>
                <tr><td>Servicio</td><td>{a.service_name}</td></tr>
                <tr><td>Precio</td><td className="num">{mxn(a.price_cents)}</td></tr>
                <tr><td>Duración</td><td>{duracion(a.duration_min)}</td></tr>
                <tr><td>Sucursal</td><td>{b.name}<div className="small muted" style={{ fontWeight: 500 }}>{[b.address, b.colonia].filter(Boolean).join(", ")}</div></td></tr>
                <tr><td>A nombre de</td><td style={{ overflowWrap: "anywhere" }}>{a.customer_name}</td></tr>
              </tbody>
            </table>
          </div>
        </div>
        <div style={{ height: 16 }} />
        {active ? (
          <ManageActions token={token} status={a.status} barberId={a.barber_id} barbers={barbers} openChange={!!sp.cambiar} today={today} />
        ) : (
          <Link className="btn" href={`/b/${b.slug}/reservar`}>Reservar otra cita</Link>
        )}
        {b.maps_url && <a className="btn ghost" href={b.maps_url} target="_blank" rel="noopener">Cómo llegar</a>}
      </main>
    </div>
  );
}
