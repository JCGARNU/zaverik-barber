import { getTemplates, TEMPLATE_KEYS, TEMPLATE_LABEL, VARIABLES } from "@/core/templates";
import PanelHeader from "@/components/panel-header";
import { Toast } from "@/components/ui";
import { withBusiness } from "@/lib/db";
import { requireStaff } from "@/lib/session";
import { resetTemplateAction, saveTemplateAction } from "../team-actions";

export const dynamic = "force-dynamic";

export default async function Mensajes({ searchParams }: { searchParams: Promise<{ ok?: string; e?: string }> }) {
  const { business: b } = await requireStaff(["owner", "manager"]);
  const sp = await searchParams;
  const t = await withBusiness(b.id, (tx) => getTemplates(tx));
  return (
    <div>
      <PanelHeader title="Mensajes" sub="Plantillas que se envían desde tu propio WhatsApp. Siempre verás el texto final antes de abrirlo." />
      <main className="wrap">
        <Toast ok={sp.ok} error={sp.e} />
        <p className="small muted">Variables: {VARIABLES.join(" ")}</p>
        {TEMPLATE_KEYS.map((k) => (
          <form key={k} action={saveTemplateAction} className="card">
            <h3>{TEMPLATE_LABEL[k]}</h3>
            <input type="hidden" name="key" value={k} />
            <textarea name="body" defaultValue={t[k]} rows={5} aria-label={TEMPLATE_LABEL[k]} />
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn sm">Guardar</button>
              <button className="btn sm ghost" formAction={resetTemplateAction}>Restablecer</button>
            </div>
          </form>
        ))}
      </main>
    </div>
  );
}
