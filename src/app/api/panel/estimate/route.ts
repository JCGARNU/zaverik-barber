import { NextResponse } from "next/server";
import { estimateForNew } from "@/core/queue";
import { withBusiness } from "@/lib/db";
import { errorResponse } from "@/lib/http";
import { getSession } from "@/lib/session";
import { getBusinessById } from "@/core/business";

/** Espera estimada para alguien que llega sin cita (por barbero habilitado). */
export async function GET(req: Request) {
  try {
    const s = await getSession();
    if (!s || s.role === "barber") return NextResponse.json({ error: { message: "Sin sesión" } }, { status: 401 });
    const u = new URL(req.url);
    const res = await withBusiness(s.businessId, async (tx) => {
      const b = (await getBusinessById(tx, s.businessId))!;
      return estimateForNew(tx, b, u.searchParams.get("service") ?? "", u.searchParams.get("barber") || null);
    });
    return NextResponse.json(res);
  } catch (e) { return errorResponse(e); }
}
