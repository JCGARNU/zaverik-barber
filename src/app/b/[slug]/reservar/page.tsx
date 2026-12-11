import { notFound } from "next/navigation";
import BookingWizard, { type WizardInit } from "@/components/booking-wizard";
import { readToken } from "@/core/tokens";
import { withBusiness } from "@/lib/db";
import { businessFromSlug } from "@/lib/session";

export const dynamic = "force-dynamic";
export const metadata = { title: "Reservar cita" };

export default async function Reservar({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ servicio?: string; barbero?: string; inv?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const b = await businessFromSlug(slug);
  if (!b) notFound();
  const init: WizardInit = { serviceId: sp.servicio ?? null, barberId: sp.barbero ?? null };
  // Invitación de regreso: precarga servicio, barbero y datos del cliente; la reserva queda atribuida.
  if (sp.inv) {
    const pre = await withBusiness(b.id, async (tx) => {
      const t = await readToken(tx, sp.inv!, "invite");
      if (!t) return null;
      const { rows: [c] } = await tx.query("SELECT name, phone, invite_opt_in FROM customers WHERE id = $1", [t.customer_id]);
      return { serviceId: t.service_id, barberId: t.barber_id, name: c?.name ?? "", phone: c?.phone ?? "", inviteOptIn: c?.invite_opt_in ?? true };
    });
    if (pre) Object.assign(init, pre, { inv: sp.inv });
  }
  return <BookingWizard slug={b.slug} businessName={b.name} branch={[b.address, b.colonia].filter(Boolean).join(", ")} init={init} />;
}
