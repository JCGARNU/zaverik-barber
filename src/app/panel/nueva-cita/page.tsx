import BookingWizard from "@/components/booking-wizard";
import { requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function NuevaCita({ searchParams }: { searchParams: Promise<{ barbero?: string; servicio?: string; nombre?: string; tel?: string }> }) {
  const { business: b } = await requireStaff(["owner", "manager"]);
  const sp = await searchParams;
  return <BookingWizard slug={b.slug} businessName={b.name} branch={[b.address, b.colonia].filter(Boolean).join(", ")} mode="staff"
    init={{ barberId: sp.barbero ?? null, serviceId: sp.servicio ?? null, name: sp.nombre, phone: sp.tel }} />;
}
