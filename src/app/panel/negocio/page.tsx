import { coverUrl, getHours, logoUrl } from "@/core/business";
import PanelHeader from "@/components/panel-header";
import PhotoEditor from "@/components/photo-editor";
import { Toast } from "@/components/ui";
import { withBusiness } from "@/lib/db";
import { DIAS, hhmm } from "@/lib/format";
import { requireStaff } from "@/lib/session";
import { removePhotoAction, saveBusinessAction } from "../team-actions";

export const dynamic = "force-dynamic";

export default async function Negocio({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { session, business: b } = await requireStaff(["owner", "manager"]);
  const sp = await searchParams;
  const hours = await withBusiness(b.id, (tx) => getHours(tx));
  const owner = session.role === "owner";
  return (
    <div>
      <PanelHeader title="Mi barbería" />
      <main className="wrap">
        <Toast ok={sp.ok} error={sp.e} />
        <section className="card">
          <h2>Foto de portada</h2>
          <p className="small muted" style={{ marginTop: -4 }}>Una imagen auténtica del local o de un barbero trabajando.</p>
          <PhotoEditor target="cover" name={b.name} current={coverUrl(b)} source={null} crop={null} ratio={[16, 9]} out={[1600, 900]} removeAction={removePhotoAction} label="Portada" />
        </section>
        <section className="card">
          <h2>Logo</h2>
          <PhotoEditor target="logo" name={b.name} current={logoUrl(b)} source={null} crop={null} ratio={[1, 1]} out={[512, 512]} removeAction={removePhotoAction} label="Logo" />
        </section>
        <form action={saveBusinessAction} className="card">
          <h2>Datos</h2>
          {!owner && <div className="alert">Solo el dueño puede cambiar estos datos.</div>}
          <fieldset disabled={!owner} style={{ border: 0, padding: 0, margin: 0 }}>
            <label htmlFor="n">Nombre comercial</label><input id="n" name="name" defaultValue={b.name} required />
            <label htmlFor="t">Frase</label><input id="t" name="tagline" defaultValue={b.tagline ?? ""} />
            <label htmlFor="a">Dirección</label><input id="a" name="address" defaultValue={b.address ?? ""} />
            <div className="row"><div className="grow"><label htmlFor="c">Colonia o sucursal</label><input id="c" name="colonia" defaultValue={b.colonia ?? ""} /></div>
              <div className="grow"><label htmlFor="ci">Ciudad</label><input id="ci" name="city" defaultValue={b.city ?? ""} /></div></div>
            <label htmlFor="m">Enlace de mapas</label><input id="m" name="maps" defaultValue={b.maps_url ?? ""} />
            <label htmlFor="w">WhatsApp de la barbería</label><input id="w" name="whatsapp" inputMode="tel" defaultValue={b.whatsapp?.slice(-10) ?? ""} placeholder="10 dígitos" />
            <label htmlFor="tz">Zona horaria</label>
            <select id="tz" name="timezone" defaultValue={b.timezone}>
              {["America/Mexico_City", "America/Monterrey", "America/Merida", "America/Cancun", "America/Chihuahua", "America/Mazatlan", "America/Hermosillo", "America/Tijuana"].map((z) => <option key={z}>{z}</option>)}
            </select>
            <div className="row">
              <div className="grow"><label htmlFor="r">Recordatorio (horas antes)</label><input id="r" name="reminder" type="number" min={1} max={72} defaultValue={b.reminder_lead_hours} /></div>
              <div className="grow"><label htmlFor="rv">Invitación (días antes)</label><input id="rv" name="return" type="number" min={0} max={14} defaultValue={b.return_lead_days} /></div>
            </div>
            <h3 style={{ marginTop: 18 }}>Horario de apertura</h3>
            {[1, 2, 3, 4, 5, 6, 0].map((d) => {
              const h = hours.find((x) => x.weekday === d);
              return (
                <div key={d} className="row" style={{ gap: 6, padding: "4px 0" }}>
                  <label className="row" style={{ margin: 0, width: 110, textTransform: "capitalize" }}><input type="checkbox" name={`on${d}`} defaultChecked={!!h} style={{ width: 22, height: 22, minHeight: 0, accentColor: "var(--brick)" }} />{DIAS[d]}</label>
                  <input aria-label={`Abre ${DIAS[d]}`} name={`o${d}`} type="time" step={900} defaultValue={h ? hhmm(h.open_min) : "10:00"} />
                  <input aria-label={`Cierra ${DIAS[d]}`} name={`c${d}`} type="time" step={900} defaultValue={h ? hhmm(h.close_min) : "20:00"} />
                </div>
              );
            })}
            <div style={{ height: 12 }} />
            <button className="btn">Guardar</button>
          </fieldset>
        </form>
      </main>
    </div>
  );
}
