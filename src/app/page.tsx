import Link from "next/link";

export default function Home() {
  return (
    <main className="wrap" style={{ paddingTop: 48 }}>
      <div className="eyebrow">Zaverik</div>
      <h1>APP Barber</h1>
      <p className="muted">Reservas, fila de mostrador y pendientes para barberías.</p>
      <div className="btns">
        <Link className="btn" href="/b/bowery">Ver barbería de demostración</Link>
        <Link className="btn line" href="/panel">Entrar al panel</Link>
      </div>
    </main>
  );
}
