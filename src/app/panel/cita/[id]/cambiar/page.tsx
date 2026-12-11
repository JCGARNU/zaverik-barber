import { notFound } from "next/navigation";
import { listBarbers } from "@/core/catalog";
import PanelHeader from "@/components/panel-header";
import { Toast } from "@/components/ui";
import { withBusiness } from "@/lib/db";
import { requireStaff } from "@/lib/session";
import { rescheduleAction } from "../../../actions";
import StaffReschedule from "./picker";

export const dynamic = "force-dynamic";

export default async function Cambiar({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ e?: string }> }) {
  const { business: b } = await requireStaff(["owner", "manager"]);
  const { id } = await params;
  const sp = await searchParams;
  const d = await withBusiness(b.id, async (tx) => {
    const { rows: [a] } = await tx.query("SELECT a.*, c.name FROM appointments a JOIN customers c ON c.id = a.customer_id WHERE a.id = $1", [id]);
    if (!a) return null;
    const barbers = (await listBarbers(tx)).filter((x) => x.service_ids.includes(a.service_id)).map((x) => ({ id: x.id, name: x.name, photo: x.photo }));
    return { a, barbers };
  });
  if (!d) notFound();
  return (
    <div>
      <PanelHeader title="Cambiar horario" sub={d.a.name} back={`/panel/cita/${id}`} backLabel="Cita" />
      <main className="wrap">
        <Toast error={sp.e} />
        <p className="small muted">La cita original sigue apartada hasta que el nuevo horario quede guardado.</p>
        <StaffReschedule slug={b.slug} id={id} serviceId={d.a.service_id} barberId={d.a.barber_id} barbers={d.barbers} action={rescheduleAction} />
      </main>
    </div>
  );
}
