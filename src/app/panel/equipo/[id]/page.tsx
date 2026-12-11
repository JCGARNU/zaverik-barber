import { notFound } from "next/navigation";
import { nowFor } from "@/core/availability";
import { getBarber, listServices } from "@/core/catalog";
import PanelHeader from "@/components/panel-header";
import PhotoEditor from "@/components/photo-editor";
import { Toast } from "@/components/ui";
import { withBusiness } from "@/lib/db";
import { DIAS, fechaCorta, hhmm, hora } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { absenceAction, deleteAbsenceAction, removePhotoAction, scheduleAction, updateBarberAction } from "../../team-actions";

export const dynamic = "force-dynamic";

export default async function Barbero({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { business: b } = await requireStaff(["owner", "manager"]);
  const { id } = await params;
  const sp = await searchParams;
  const today = nowFor(b).date;
  const d = await withBusiness(b.id, async (tx) => {
    const x = await getBarber(tx, id);
    if (!x) return null;
    const { rows: shifts } = await tx.query("SELECT weekday, start_min, end_min, kind FROM barber_shifts WHERE barber_id = $1", [id]);
    const { rows: absences } = await tx.query("SELECT id, date_from, date_to, start_min, end_min, reason FROM barber_absences WHERE barber_id = $1 AND date_to >= $2 ORDER BY date_from", [id, today]);
    return { x, shifts, absences, services: await listServices(tx, { all: true }) };
  });
  if (!d) notFound();
  const { x } = d;
  const here = `/panel/equipo/${id}`;
  const day = (w: number) => ({ work: d.shifts.find((s) => s.weekday === w && s.kind === "work"), brk: d.shifts.find((s) => s.weekday === w && s.kind === "break") });
  return (
    <div>
      <PanelHeader title={x.name} back="/panel/equipo" backLabel="Equipo" />
      <main className="wrap">
        <Toast ok={sp.ok} error={sp.e} />
        <section className="card">
          <h2>Foto de perfil</h2>
          <p className="small muted" style={{ marginTop: -4 }}>Retrato vertical con el rostro reconocible. Aparece en la selección de barbero, el resumen y el comprobante.</p>
          <PhotoEditor target={`barber:${x.id}`} name={x.name} current={x.photo} source={x.photo_source_id ? `/m/${x.photo_source_id}` : null} crop={x.photo_crop as never} removeAction={removePhotoAction} />
        </section>

        <form action={updateBarberAction} className="card">
          <h2>Datos y servicios</h2>
          <input type="hidden" name="id" value={x.id} />
          <label htmlFor="n">Nombre visible</label><input id="n" name="name" defaultValue={x.name} required />
          <label htmlFor="bio">Presentación corta</label><input id="bio" name="bio" defaultValue={x.bio ?? ""} maxLength={120} />
          <label>Servicios que realiza</label>
          {d.services.map((s) => <label key={s.id} className="check" style={{ margin: "6px 0" }}><input type="checkbox" name="services" value={s.id} defaultChecked={x.service_ids.includes(s.id)} /><span>{s.name} <span className="muted small">· {s.duration_min} min</span></span></label>)}
          <label className="check"><input type="checkbox" name="active" defaultChecked={x.active} /><span>Activo (visible para reservar)</span></label>
          <button className="btn">Guardar</button>
        </form>

        <form action={scheduleAction} className="card">
          <h2>Horario de trabajo</h2>
          <input type="hidden" name="id" value={x.id} />
          {[1, 2, 3, 4, 5, 6, 0].map((w) => {
            const { work, brk } = day(w);
            return (
              <fieldset key={w} style={{ border: 0, borderBottom: "1px solid var(--line)", padding: "8px 0", margin: 0 }}>
                <label className="row" style={{ margin: 0, textTransform: "capitalize" }}><input type="checkbox" name={`on${w}`} defaultChecked={!!work} style={{ width: 22, minHeight: 0, height: 22, accentColor: "var(--brick)" }} />{DIAS[w]}</label>
                <div className="row" style={{ gap: 6 }}>
                  <input aria-label={`Entrada ${DIAS[w]}`} name={`s${w}`} type="time" step={900} defaultValue={work ? hhmm(work.start_min) : "10:00"} />
                  <input aria-label={`Salida ${DIAS[w]}`} name={`e${w}`} type="time" step={900} defaultValue={work ? hhmm(work.end_min) : "19:00"} />
                </div>
                <div className="row small" style={{ gap: 6, marginTop: 4 }}>
                  <span className="muted" style={{ width: 70 }}>Descanso</span>
                  <input aria-label={`Inicio de descanso ${DIAS[w]}`} name={`bs${w}`} type="time" step={900} defaultValue={brk ? hhmm(brk.start_min) : ""} />
                  <input aria-label={`Fin de descanso ${DIAS[w]}`} name={`be${w}`} type="time" step={900} defaultValue={brk ? hhmm(brk.end_min) : ""} />
                </div>
              </fieldset>
            );
          })}
          <div style={{ height: 12 }} />
          <button className="btn">Guardar horario</button>
        </form>

        <section className="card">
          <h2>Ausencias</h2>
          {d.absences.length === 0 && <p className="small muted">Sin ausencias próximas.</p>}
          {d.absences.map((a) => (
            <div key={a.id} className="row between" style={{ borderBottom: "1px solid var(--line)", padding: "6px 0" }}>
              <div className="small"><b>{fechaCorta(a.date_from)}{a.date_to !== a.date_from ? ` – ${fechaCorta(a.date_to)}` : ""}</b> · {a.start_min != null ? `${hora(a.start_min)} – ${hora(a.end_min)}` : "Todo el día"}{a.reason ? ` · ${a.reason}` : ""}</div>
              <form action={deleteAbsenceAction}><input type="hidden" name="absence" value={a.id} /><input type="hidden" name="back" value={here} /><button className="btn xs ghost">Quitar</button></form>
            </div>
          ))}
          <form action={absenceAction}>
            <input type="hidden" name="id" value={x.id} />
            <div className="row"><div className="grow"><label htmlFor="af">Desde</label><input id="af" name="from" type="date" defaultValue={today} required /></div>
              <div className="grow"><label htmlFor="at">Hasta</label><input id="at" name="to" type="date" defaultValue={today} /></div></div>
            <div className="row"><div className="grow"><label htmlFor="as">Hora inicio <span className="muted">(vacío = día completo)</span></label><input id="as" name="start" type="time" step={900} /></div>
              <div className="grow"><label htmlFor="ae">Hora fin</label><input id="ae" name="end" type="time" step={900} /></div></div>
            <label htmlFor="ar">Motivo</label><input id="ar" name="reason" placeholder="Opcional" />
            <div style={{ height: 12 }} />
            <button className="btn line">Registrar ausencia</button>
          </form>
        </section>
      </main>
    </div>
  );
}
