import { NextResponse } from "next/server";
import { book } from "@/core/booking";
import { DomainError } from "@/core/errors";
import { readToken } from "@/core/tokens";
import { withBusiness } from "@/lib/db";
import { errorResponse } from "@/lib/http";
import { businessFromSlug, getSession } from "@/lib/session";

/** Reserva pública (sin cuenta) o del mostrador (con sesión del panel y staff=true). */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const b = await businessFromSlug((await params).slug);
    if (!b) return NextResponse.json({ error: { message: "Barbería no encontrada" } }, { status: 404 });
    const body = await req.json();
    const s = await getSession();
    const staff = body.staff === true && s?.businessId === b.id && s.role !== "barber";
    const date = String(body.date ?? "");
    const start = Number(body.start);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isInteger(start)) throw new DomainError("invalid_input", "Elige fecha y hora.");
    if (!staff && !body.phone) throw new DomainError("invalid_input", "Escribe tu celular para enviarte tu comprobante.");
    const res = await withBusiness(b.id, async (tx) => {
      let invitePendingId: string | null = null;
      if (typeof body.inv === "string" && body.inv) {
        const t = await readToken(tx, body.inv, "invite");
        if (t) invitePendingId = t.message_id;
      }
      return book(tx, b, {
        serviceId: String(body.serviceId), barberId: body.barberId ? String(body.barberId) : null, date, start,
        customer: { name: String(body.name ?? ""), phone: body.phone ? String(body.phone) : null, inviteOptIn: !!body.inviteOptIn },
        source: staff ? (body.source === "phone" ? "phone" : "counter") : invitePendingId ? "invite" : "web",
        idempotencyKey: typeof body.idempotencyKey === "string" ? body.idempotencyKey.slice(0, 80) : null,
        invitePendingId, staff, status: staff && body.confirmed ? "confirmed" : "booked",
      });
    });
    return NextResponse.json({ token: res.token, id: res.id });
  } catch (e) { return errorResponse(e); }
}
