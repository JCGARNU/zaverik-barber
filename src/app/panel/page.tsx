import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { nowFor } from "@/core/availability";
import { countOpen, refreshPending } from "@/core/pending";
import { queueView } from "@/core/queue";
import { MenuGrid } from "@/components/menu";
import { Icon } from "@/components/ui";
import { SESSION_COOKIE } from "@/lib/auth";
import { withBusiness } from "@/lib/db";
import { capital, fechaLarga, mxn } from "@/lib/format";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

async function logout() {
  "use server";
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/panel/login");
}

export default async function Menu() {
  const { session, business: b } = await requireStaff(["owner", "manager"]);
  const clock = nowFor(b);
  const d = await withBusiness(b.id, async (tx) => {
    await refreshPending(tx, b, clock);
    const { rows: [x] } = await tx.query(
      `SELECT (SELECT count(*)::int FROM appointments WHERE date = $1 AND status IN ('booked','confirmed','in_service')) AS pending_today,
              (SELECT count(*)::int FROM appointments WHERE date = $1 AND status = 'in_service') AS live,
              (SELECT count(*)::int FROM appointments WHERE date = $1 AND status = 'completed') AS done,
              (SELECT coalesce(sum(amount_cents),0)::int FROM appointments WHERE date = $1 AND status = 'completed') AS income,
              (SELECT count(*)::int FROM waitlist WHERE status = 'active' AND date_to >= $1) AS waitlist,
              (SELECT count(*)::int FROM barbers WHERE active) AS barbers,
              (SELECT count(*)::int FROM services WHERE active) AS services,
              (SELECT count(*)::int FROM customers) AS customers`, [clock.date]);
    return { ...x, pending: await countOpen(tx), queue: (await queueView(tx, b, clock)).waiting.length };
  });
  return (
    <div>
      <header className="ptop">
        <div className="wrap wide">
          <div className="row between">
            <div>
              <div className="small" style={{ opacity: 0.75 }}>{b.name} · {capital(fechaLarga(clock.date))}</div>
              <h1>Hola, {session.name.split(" ")[0]}</h1>
            </div>
            <form action={logout}><button className="btn xs" style={{ background: "transparent", border: "1px solid #555" }}><Icon name="logout" size={16} />Salir</button></form>
          </div>
        </div>
      </header>
      <main className="wrap wide">
        <MenuGrid items={[
          { href: "/panel/hoy", label: "Hoy", icon: "calendar", tone: "dark", value: d.pending_today, hint: `${d.live} en servicio · ${d.done} terminadas` },
          { href: "/panel/nueva-cita", label: "Nueva cita", icon: "plus", tone: "brand", hint: "mostrador o teléfono" },
          { href: "/panel/fila", label: "Fila", icon: "queue", value: d.queue, hint: d.queue ? "esperando en el local" : "agregar a quien llega" },
          { href: "/panel/pendientes", label: "Pendientes", icon: "inbox", tone: d.pending ? "alert-t" : "plain", value: d.pending, hint: d.pending ? "mensajes por preparar" : "todo al día" },
          { href: "/panel/avisame", label: "Avísame", icon: "bell", value: d.waitlist, hint: "lista de espera" },
          { href: "/panel/clientes", label: "Clientes", icon: "user", value: d.customers, hint: "historial y regreso" },
          { href: "/panel/equipo", label: "Equipo", icon: "team", value: d.barbers, hint: "fotos, horarios, ausencias" },
          { href: "/panel/servicios", label: "Servicios", icon: "scissors", value: d.services, hint: "precios y duración" },
          { href: "/panel/tablero", label: "Tablero", icon: "chart", value: mxn(d.income), hint: "cobrado hoy · semana" },
          { href: "/panel/mensajes", label: "Mensajes", icon: "chat", hint: "plantillas de WhatsApp" },
          { href: "/panel/qr", label: "QR", icon: "qr", hint: "para reservar solos" },
          { href: "/panel/negocio", label: "Mi barbería", icon: "gear", hint: "nombre, fotos, horario" },
        ]} />
        <p className="small muted center" style={{ marginTop: 18 }}>Página de reservas: <a href={`/b/${b.slug}`}>/b/{b.slug}</a></p>
      </main>
    </div>
  );
}
