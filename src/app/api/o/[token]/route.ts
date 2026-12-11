import { NextResponse } from "next/server";
import { acceptOffer } from "@/core/waitlist";
import { errorResponse } from "@/lib/http";
import { withToken } from "@/lib/links";
import { manageToken } from "@/core/booking";

/** Apartar un espacio liberado: se vuelve a validar la disponibilidad. */
export async function POST(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const res = await withToken(token, "offer", async (tx, b, t) => {
      const r = await acceptOffer(tx, b, t.offer_id!);
      if (!r.id) return { error: r };
      return { manage: await manageToken(tx, b, r.id) };
    });
    if (!res) return NextResponse.json({ error: { message: "Esta oferta venció." } }, { status: 410 });
    if ("error" in res) return NextResponse.json({ error: { message: "Ese espacio ya se ocupó. Puedes reservar otro horario." } }, { status: 409 });
    return NextResponse.json(res);
  } catch (e) { return errorResponse(e); }
}
