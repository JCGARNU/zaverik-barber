import Link from "next/link";
import { nowFor } from "@/core/availability";
import { withToken } from "@/lib/links";
import { capital, diaRelativo, duracion, hora, iniciales, mxn } from "@/lib/format";
import AcceptOffer from "./accept";

export const dynamic = "force-dynamic";
export const metadata = { title: "Espacio disponible", robots: { index: false } };

export default async function Oferta({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const d = await withToken(token, "offer", async (tx, b, t) => {
    const { rows: [o] } = await tx.query(
      `SELECT o.*, s.name AS service_name, s.duration_min, s.price_cents, br.name AS barber_name, coalesce('/m/' || br.photo_media_id, br.photo_url) AS photo, c.name AS customer_name
       FROM offers o JOIN services s ON s.id = o.service_id JOIN barbers br ON br.id = o.barber_id
       JOIN waitlist w ON w.id = o.waitlist_id JOIN customers c ON c.id = w.customer_id WHERE o.id = $1`, [t.offer_id]);
    return { b, o, today: nowFor(b).date };
  });
  if (!d) return <main className="wrap" style={{ paddingTop: 40 }}><h1>Oferta vencida</h1><p>Este espacio ya no está disponible.</p></main>;
  const { b, o, today } = d;
  return (
    <div>
      <div className="flow-top"><div className="wrap"><Link href={`/b/${b.slug}`}>‹ {b.name}</Link></div></div>
      <main className="wrap">
        <div className="eyebrow">Se liberó un espacio</div>
        <h1>Hola, {o.customer_name.split(" ")[0]}</h1>
        <div className="ticket">
          <div className="head">
            <span className="avatar lg">{iniciales(o.barber_name)}{o.photo && <img src={o.photo} alt={`Foto de ${o.barber_name}`} />}</span>
            <div><div className="eyebrow" style={{ color: "#bdb6aa" }}>Con</div><div className="display" style={{ fontSize: "1.6rem", margin: 0 }}>{o.barber_name}</div></div>
          </div>
          <div className="body">
            <div className="small muted" style={{ fontWeight: 600 }}>{capital(diaRelativo(o.date, today))}</div>
            <div className="big-time num">{hora(o.start_min).split(" ")[0]}<small>{hora(o.start_min).split(" ").slice(1).join(" ")}</small></div>
            <table className="summary" style={{ marginTop: 10 }}><tbody>
              <tr><td>Servicio</td><td>{o.service_name}</td></tr>
              <tr><td>Precio</td><td className="num">{mxn(o.price_cents)}</td></tr>
              <tr><td>Duración</td><td>{duracion(o.duration_min)}</td></tr>
              <tr><td>Sucursal</td><td>{b.name}</td></tr>
            </tbody></table>
          </div>
        </div>
        <div style={{ height: 14 }} />
        {o.status === "open" ? <AcceptOffer token={token} slug={b.slug} /> :
          o.status === "accepted" ? <div className="alert ok">Ya apartaste este espacio.</div> :
          <><div className="alert">Este espacio ya se ocupó.</div><Link className="btn" href={`/b/${b.slug}/reservar`}>Ver otros horarios</Link></>}
        <p className="small muted">Ofrecer el espacio no lo aparta: queda tuyo cuando tocas el botón y sigue libre.</p>
      </main>
    </div>
  );
}
