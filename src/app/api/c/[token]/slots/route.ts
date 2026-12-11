import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/http";
import { withToken } from "@/lib/links";
import { slotsFor } from "@/lib/public-api";

export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const u = new URL(req.url);
    const res = await withToken(token, "manage", async (tx, b, t) => {
      const { rows: [a] } = await tx.query("SELECT service_id FROM appointments WHERE id = $1", [t.appointment_id]);
      return slotsFor(tx, b, { serviceId: a.service_id, barber: u.searchParams.get("barber") ?? "any", date: u.searchParams.get("date"), excludeAppointmentId: t.appointment_id! });
    });
    if (!res) return NextResponse.json({ error: { message: "Este enlace venció o no es válido." } }, { status: 410 });
    return NextResponse.json(res);
  } catch (e) { return errorResponse(e); }
}
