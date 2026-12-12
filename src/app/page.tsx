import Link from "next/link";
import { HOME_HERO } from "@/lib/ambiente";

export default function Home() {
  return (
    <main className="home-hero">
      <img src={HOME_HERO} alt="Barbero tatuado afeitando con navaja" fetchPriority="high" />
      <div className="wrap" style={{ paddingBottom: 40 }}>
        <div className="eyebrow">Zaverik</div>
        <h1 style={{ fontSize: "clamp(2.8rem, 13vw, 4.4rem)" }}>APP Barber</h1>
        <p style={{ opacity: 0.9 }}>Reservas, fila de mostrador y pendientes para barberías.</p>
        <div className="btns">
          <Link className="btn" href="/b/bowery">Ver barbería de demostración</Link>
          <Link className="btn line light" href="/panel">Entrar al panel</Link>
        </div>
      </div>
    </main>
  );
}
