import Link from "next/link";
import { dayModels, loadRange, nowFor } from "@/core/availability";
import { listBarbers, listServices } from "@/core/catalog";
import { countOpen } from "@/core/pending";
import { queueView } from "@/core/queue";
import { freeIntervals, merge } from "@/core/schedule";
import PanelHeader from "@/components/panel-header";
import Refresher from "@/components/refresher";
import { Avatar, Icon, StatusBadge, Time, Toast } from "@/components/ui";
import { withBusiness } from "@/lib/db";
import { capital, duracion, fechaLarga, hora } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { delayAction, finishAction, noShowAction, startAction } from "../actions";

export const dynamic = "force-dynamic";

type Row = { id: string; barber_id: string; start_min: number; end_min: number; delay_min: number; status: string; price_cents: number;
  customer: string; phone: string | null; service: string; source: string; confirmed_via: string | null; customer_id: string };

export default async function Hoy({ searchParams }: { searchParams: Promise<{ b?: string; ok?: string; e?: string }> }) {
  const { session, business: b } = await requireStaff(["owner", "manager", "barber"]);
  const sp = await searchParams;
  const clock = nowFor(b);
  const isBarber = session.role === "barber";
  const d = await withBusiness(b.id, async (tx) => {
    const barbers = await listBarbers(tx);
    const services = await listServices(tx);
    const { rows } = await tx.query(
      `SELECT a.id, a.barber_id, a.start_min, a.end_min, a.delay_min, a.status, a.price_cents, a.source, a.confirmed_via, a.customer_id,
              c.name AS customer, c.phone, s.name AS service
       FROM appointments a JOIN customers c ON c.id = a.customer_id JOIN services s ON s.id = a.service_id
       WHERE a.date = $1 ORDER BY a.start_min`, [clock.date]);
    const days = dayModels(await loadRange(tx, clock.date, clock.date), clock.date, clock);
    const { rows: br } = await tx.query("SELECT barber_id, start_min, end_min FROM barber_shifts WHERE kind = 'break' AND weekday = extract(dow FROM $1::date)", [clock.date]);
    return { barbers, services, appts: rows as Row[], days, breaks: br, pending: isBarber ? 0 : await countOpen(tx), queue: (await queueView(tx, b, clock)).waiting };
  });
  const selected = isBarber ? session.barberId : sp.b && sp.b !== "all" ? sp.b : null;
  const minDur = Math.min(...d.services.map((s) => s.duration_min), 30);
  const here = `/panel/hoy${selected && !isBarber ? `?b=${selected}` : ""}`;

  /** Ahora, siguiente y próximo espacio libre de un barbero. */
  const status = (id: string) => {
    const mine = d.appts.filter((a) => a.barber_id === id);
    const live = mine.find((a) => a.status === "in_service") ?? null;
    const next = mine.find((a) => ["booked", "confirmed"].includes(a.status) && a.start_min + 15 >= clock.minutes && a.id !== live?.id) ?? null;
    const day = d.days.find((x) => x.barberId === id);
    const free = day ? merge(freeIntervals(day)).map(([s, e]) => [Math.max(s, clock.minutes), e] as [number, number]).find(([s, e]) => e - s >= minDur) ?? null : null;
    return { live, next, free, working: !!day && day.work.length > 0 };
  };

  return (
    <div>
      <PanelHeader title={selected ? d.barbers.find((x) => x.id === selected)?.name ?? "Hoy" : "Hoy"} sub={`${capital(fechaLarga(clock.date))} · ahora ${hora(clock.minutes)}`}
        back={isBarber ? "/panel/hoy" : "/panel"} backLabel={isBarber ? "Mi jornada" : "Menú"} />
      <main className="wrap wide">
        <Toast ok={sp.ok} error={sp.e} />
        {!isBarber && (
          <div className="quickbar">
            <Link href={`/panel/nueva-cita${selected ? `?barbero=${selected}` : ""}`} className="primary"><Icon name="plus" />Nueva cita</Link>
            <Link href="/panel/fila"><Icon name="queue" />Agregar a la fila{d.queue.length > 0 && <span className="count">{d.queue.length}</span>}</Link>
            <Link href="/panel/pendientes"><Icon name="inbox" />Pendientes{d.pending > 0 && <span className="count">{d.pending}</span>}</Link>
          </div>
        )}
        {!isBarber && (
          <nav className="chips" aria-label="Barbero" style={{ marginBottom: 14 }}>
            <Link href="/panel/hoy" className={`chip noimg ${!selected ? "on" : ""}`}>Todos</Link>
            {d.barbers.map((x) => (
              <Link key={x.id} href={`/panel/hoy?b=${x.id}`} className={`chip ${selected === x.id ? "on" : ""}`}><Avatar src={x.photo} name={x.name} />{x.name.split(" ")[0]}</Link>
            ))}
          </nav>
        )}

        {!selected && (
          <div className="stack">
            {d.barbers.map((x) => {
              const st = status(x.id);
              return (
                <Link key={x.id} href={`/panel/hoy?b=${x.id}`} className="card" style={{ display: "block", color: "inherit", textDecoration: "none" }}>
                  <div className="row"><Avatar src={x.photo} name={x.name} size="lg" /><div className="grow"><h3 style={{ margin: 0 }}>{x.name}</h3>
                    <div className="small muted">{d.appts.filter((a) => a.barber_id === x.id && a.status !== "cancelled").length} citas hoy</div></div><Icon name="next" /></div>
                  <div style={{ marginTop: 10 }} className="stack">
                    {st.live ? <div><span className="flag now">● En curso</span> <b>{st.live.customer}</b> · {st.live.service} · termina <Time min={st.live.end_min + st.live.delay_min} /></div>
                      : <div className="small muted">Sin servicio en curso</div>}
                    {st.next && <div><span className="flag next">Siguiente</span> <Time min={st.next.start_min} /> · <b>{st.next.customer}</b> · {st.next.service}</div>}
                    {st.free ? <div className="small" style={{ color: "var(--free)", fontWeight: 700 }}>Libre <Time min={st.free[0]} /> – <Time min={st.free[1]} /></div>
                      : <div className="small muted">{st.working ? "Sin espacios libres hoy" : "No trabaja hoy"}</div>}
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        {selected && (() => {
          const st = status(selected);
          const day = d.days.find((x) => x.barberId === selected);
          const mine = d.appts.filter((a) => a.barber_id === selected);
          type Item = { at: number; kind: "appt"; a: Row } | { at: number; kind: "free"; s: number; e: number } | { at: number; kind: "break"; s: number; e: number };
          const items: Item[] = [
            ...mine.map((a) => ({ at: a.start_min, kind: "appt" as const, a })),
            ...(day ? merge(freeIntervals(day)).filter(([s, e]) => e > clock.minutes && e - Math.max(s, clock.minutes) >= minDur).map(([s, e]) => ({ at: Math.max(s, clock.minutes), kind: "free" as const, s: Math.max(s, clock.minutes), e })) : []),
            ...d.breaks.filter((x) => x.barber_id === selected).map((x) => ({ at: x.start_min, kind: "break" as const, s: x.start_min, e: x.end_min })),
          ].sort((x, y) => x.at - y.at || (x.kind === "appt" ? -1 : 1));
          if (!day || day.work.length === 0) return <div className="card">No trabaja hoy.</div>;
          return (
            <ul className="agenda">
              {items.map((it, i) => (
                <li key={i} className="slot">
                  <div className="time num">{hora(it.at).split(" ")[0]}<small>{hora(it.at).split(" ").slice(1).join(" ")}</small></div>
                  {it.kind === "break" ? <div className="break-slot">Descanso hasta {hora(it.e)}</div>
                    : it.kind === "free" ? (
                      <Link className="free-slot" href={isBarber ? "#" : `/panel/nueva-cita?barbero=${selected}`}>
                        <span>Libre · {duracion(it.e - it.s)}</span><span className="small">hasta {hora(it.e)}{isBarber ? "" : " · agendar"}</span>
                      </Link>
                    ) : (
                      <div className={`appt ${it.a.status}`}>
                        <div className="row between" style={{ alignItems: "flex-start" }}>
                          <div className="grow">
                            {st.live?.id === it.a.id && <div className="flag now">● En curso</div>}
                            {st.next?.id === it.a.id && <div className="flag next">Siguiente</div>}
                            <div className="who">{it.a.customer}</div>
                            <div className="what">{it.a.service} · <span className="num">{hora(it.a.start_min)} – {hora(it.a.end_min + it.a.delay_min)}</span>{it.a.delay_min ? ` (+${it.a.delay_min} min)` : ""}</div>
                          </div>
                          <StatusBadge status={it.a.status} />
                        </div>
                        {["booked", "confirmed", "in_service"].includes(it.a.status) && (
                          <div className="acts">
                            {it.a.status !== "in_service" && <form action={startAction}><input type="hidden" name="id" value={it.a.id} /><input type="hidden" name="back" value={here} /><button className="btn xs dark">Iniciar</button></form>}
                            {it.a.status === "in_service" && (
                              <form action={finishAction} className="row" style={{ gap: 6 }}>
                                <input type="hidden" name="id" value={it.a.id} /><input type="hidden" name="back" value={here} />
                                <label className="sr" htmlFor={`amt-${it.a.id}`}>Importe cobrado</label>
                                <input id={`amt-${it.a.id}`} name="amount" defaultValue={it.a.price_cents / 100} inputMode="decimal" style={{ width: 90, minHeight: 36, padding: "6px 8px" }} aria-label="Importe cobrado en pesos" />
                                <button className="btn xs">Terminar</button>
                              </form>
                            )}
                            <form action={delayAction}><input type="hidden" name="id" value={it.a.id} /><input type="hidden" name="min" value="10" /><input type="hidden" name="back" value={here} /><button className="btn xs line">+10 min</button></form>
                            {it.a.status !== "in_service" && it.a.start_min <= clock.minutes + 15 && <form action={noShowAction}><input type="hidden" name="id" value={it.a.id} /><input type="hidden" name="back" value={here} /><button className="btn xs ghost">No vino</button></form>}
                            {!isBarber && <Link className="btn xs ghost" href={`/panel/cita/${it.a.id}`}>Detalle</Link>}
                          </div>
                        )}
                        {it.a.status === "completed" && !isBarber && <div className="small muted" style={{ marginTop: 4 }}><Link href={`/panel/cita/${it.a.id}`}>Ver detalle</Link></div>}
                      </div>
                    )}
                </li>
              ))}
            </ul>
          );
        })()}
        <div className="center" style={{ marginTop: 14 }}><Refresher /></div>
      </main>
    </div>
  );
}
