import { AMBIENTE } from "@/lib/ambiente";
import Link from "next/link";
import { notFound } from "next/navigation";
import { nextSlots, nowFor } from "@/core/availability";
import { coverUrl, getHours, logoUrl } from "@/core/business";
import { listBarbers, listServices } from "@/core/catalog";
import { Icon, Portrait } from "@/components/ui";
import { withBusiness } from "@/lib/db";
import { cuando, DIAS, duracion, hora, mxn } from "@/lib/format";
import { businessFromSlug } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const b = await businessFromSlug((await params).slug);
  return { title: b ? `${b.name} · Reservar cita` : "Barbería" };
}

export default async function Portada({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const b = await businessFromSlug(slug);
  if (!b) notFound();
  const clock = nowFor(b);
  const { services, barbers, hours, next } = await withBusiness(b.id, async (tx) => {
    const services = await listServices(tx);
    const barbers = await listBarbers(tx);
    const shortest = Math.min(...services.map((s) => s.duration_min), 30);
    return { services, barbers, hours: await getHours(tx), next: await nextSlots(tx, b, { duration: shortest, barberIds: barbers.map((x) => x.id), clock }) };
  });
  const cover = coverUrl(b);
  const logo = logoUrl(b);
  const todayHours = hours.filter((h) => h.weekday === new Date(`${clock.date}T12:00:00Z`).getUTCDay());
  const openNow = todayHours.some((h) => clock.minutes >= h.open_min && clock.minutes < h.close_min);
  const reservar = `/b/${b.slug}/reservar`;

  return (
    <div>
      <section className="hero">
        {cover && <img className="bg" src={cover} alt={`Interior de ${b.name}`} fetchPriority="high" />}
        <div className="topbar">
          <div className="wrap">
            {logo ? <img src={logo} alt={b.name} style={{ height: 40, width: 40, borderRadius: 8, objectFit: "cover" }} /> : <span className="sign">{b.name.split(" ")[0]}</span>}
            <span className="badge plain" style={{ background: openNow ? "#1f7a4d" : "rgba(0,0,0,0.55)", color: "#fff" }}>{openNow ? "Abierto ahora" : "Cerrado ahora"}</span>
          </div>
        </div>
        <div className="wrap">
          <div className="where"><Icon name="pin" size={16} /> {b.colonia}{b.city ? ` · ${b.city}` : ""}</div>
          <h1>{b.name}</h1>
          {b.tagline && <p style={{ margin: "0 0 14px", opacity: 0.92 }}>{b.tagline}</p>}
          <Link href={reservar} className="btn" style={{ fontSize: "1.15rem" }}>Reservar cita</Link>
          <nav className="quick" aria-label="Accesos">
            <a href="#servicios"><Icon name="scissors" />Servicios y precios</a>
            <a href="#barberos"><Icon name="team" />Barberos</a>
            <a href="#ubicacion"><Icon name="clock" />Horario y ubicación</a>
          </nav>
        </div>
      </section>

      <main className="wrap">
        <section className="section" id="servicios">
          <h2>Servicios <span className="small muted" style={{ fontFamily: "var(--text)", textTransform: "none", letterSpacing: 0 }}>precios en MXN</span></h2>
          {services.map((s) => (
            <Link key={s.id} href={`${reservar}?servicio=${s.id}`} className="svc" style={{ color: "inherit", textDecoration: "none" }}>
              <div className="grow">
                <div style={{ fontWeight: 700, fontSize: "1.08rem" }}>{s.name}</div>
                <div className="small muted">{duracion(s.duration_min)}{s.description ? ` · ${s.description}` : ""}</div>
              </div>
              <div className="p num">{mxn(s.price_cents)}</div>
            </Link>
          ))}
        </section>

        <section className="section" aria-label="El ambiente">
          <h2>El ambiente</h2>
          <div className="gallery">
            {AMBIENTE.map((f) => <img key={f.src} src={f.src} alt={f.alt} loading="lazy" />)}
          </div>
        </section>

        <section className="section" id="barberos">
          <h2>Barberos</h2>
          <div className="crew">
            {barbers.map((x) => {
              const n = next.get(x.id);
              return (
                <Link key={x.id} href={`${reservar}?barbero=${x.id}`} style={{ color: "inherit", textDecoration: "none" }}>
                  <figure>
                    <Portrait src={x.photo} name={x.name} />
                    <figcaption>
                      <div className="ellipsis">{x.name}</div>
                      <div className="small muted" style={{ fontWeight: 500 }}>{n ? <>Próximo espacio · <b className="num" style={{ color: "var(--free)" }}>{cuando(n.date, n.start, clock.date)}</b></> : "Sin espacios próximos"}</div>
                    </figcaption>
                  </figure>
                </Link>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="foot" id="ubicacion">
        <div className="wrap">
          <h2 style={{ color: "var(--ivory)" }}>Horario</h2>
          <table className="plain" style={{ color: "var(--ivory)" }}>
            <tbody>
              {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                const hs = hours.filter((h) => h.weekday === d);
                return <tr key={d}><td style={{ textTransform: "capitalize", borderColor: "#333" }}>{DIAS[d]}</td>
                  <td className="num" style={{ textAlign: "right", borderColor: "#333" }}>{hs.length ? hs.map((h) => `${hora(h.open_min)} – ${hora(h.close_min)}`).join(", ") : "Cerrado"}</td></tr>;
              })}
            </tbody>
          </table>
          <h2 style={{ color: "var(--ivory)", marginTop: 22 }}>Ubicación</h2>
          <p style={{ margin: 0 }}>{b.address}</p>
          <p style={{ marginTop: 0, opacity: 0.8 }}>{b.colonia}, {b.city}</p>
          {b.maps_url && <a className="btn line light sm" href={b.maps_url} target="_blank" rel="noopener">Abrir en mapas</a>}
          <p className="tiny" style={{ opacity: 0.5, marginTop: 26 }}>APP Barber by Zaverik</p>
        </div>
      </footer>
      <div className="sticky-cta"><Link href={reservar} className="btn">Reservar cita</Link></div>
    </div>
  );
}
