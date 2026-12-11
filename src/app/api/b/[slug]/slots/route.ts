import { NextResponse } from "next/server";
import { withBusiness } from "@/lib/db";
import { errorResponse } from "@/lib/http";
import { slotsFor } from "@/lib/public-api";
import { businessFromSlug, getSession } from "@/lib/session";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const b = await businessFromSlug((await params).slug);
    if (!b) return NextResponse.json({ error: { message: "Barbería no encontrada" } }, { status: 404 });
    const u = new URL(req.url);
    const s = await getSession();
    const staff = u.searchParams.get("staff") === "1" && s?.businessId === b.id;
    return NextResponse.json(await withBusiness(b.id, (tx) => slotsFor(tx, b, {
      serviceId: u.searchParams.get("service") ?? "", barber: u.searchParams.get("barber") ?? "any", date: u.searchParams.get("date"), staff,
    })));
  } catch (e) { return errorResponse(e); }
}
