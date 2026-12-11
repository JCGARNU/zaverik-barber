import Link from "next/link";
import { nowFor } from "@/core/availability";
import { weekStart, weeklyDashboard } from "@/core/dashboard";
import PanelHeader from "@/components/panel-header";
import { withBusiness } from "@/lib/db";
import { addDays, fechaCorta, mxn } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Tablero({ searchParams }: { searchParams: Promise<{ w?: string }> }) {
  const { business: b } = await requireStaff(["owner", "manager"]);
  const sp = await searchParams;
  const today = nowFor(b).date;
  const monday = weekStart(sp.w && /^\d{4}-\d{2}-\d{2}$/.test(sp.w) ? sp.w : today);
  const d = await withBusiness(b.id, (tx) => weeklyDashboard(tx, monday, b.timezone));
  const K = ({ v, l }: { v: string | number; l: string }) => <div className="kpi"><div className="v num">{v}</div><div className="l">{l}</div></div>;
  return (
    <div>
      <PanelHeader title="Tablero" sub={`Semana del ${fechaCorta(d.monday)} al ${fechaCorta(d.sunday)}`} />
      <main className="wrap wide">
        <nav className="tabs">
          <Link href={`/panel/tablero?w=${addDays(monday, -7)}`}>‹ Semana anterior</Link>
          <Link href="/panel/tablero" className={monday === weekStart(today) ? "on" : ""}>Esta semana</Link>
          <Link href={`/panel/tablero?w=${addDays(monday, 7)}`}>Siguiente ›</Link>
        </nav>
        <h2>Agenda</h2>
        <div className="kpis">
          <K v={d.reservadas} l="citas reservadas" />
          <K v={d.completadas} l="visitas completadas" />
          <K v={mxn(d.ingreso)} l="importe registrado" />
          <K v={d.canceladas} l="cancelaciones" />
          <K v={d.ausencias} l="ausencias (no vino)" />
          <K v={d.reocupados} l="espacios liberados que se ocuparon de nuevo" />
        </div>
        <h2 style={{ marginTop: 22 }}>Invitaciones de regreso</h2>
        <p className="small muted" style={{ marginTop: -4 }}>Cada visita se cuenta una sola vez. Los envíos son los reportados por el encargado.</p>
        <div className="kpis">
          <K v={d.invitaciones.envios} l="envíos reportados" />
          <K v={d.invitaciones.reservas} l="reservas atribuibles" />
          <K v={d.invitaciones.visitas} l="visitas completadas" />
          <K v={mxn(d.invitaciones.ingreso)} l="ingreso asociado" />
        </div>
        <h2 style={{ marginTop: 22 }}>Por barbero</h2>
        <table className="plain"><tbody>
          {d.byBarber.map((x: { name: string; completadas: number; ingreso: number }) => <tr key={x.name}><td>{x.name}</td><td className="num">{x.completadas} visitas</td><td className="num" style={{ textAlign: "right" }}>{mxn(x.ingreso)}</td></tr>)}
        </tbody></table>
        <p className="small muted">Sin cita (fila): {d.sin_cita}</p>
      </main>
    </div>
  );
}
