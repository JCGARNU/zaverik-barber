import { NextResponse } from "next/server";
import { withBusiness } from "@/lib/db";
import { errorResponse } from "@/lib/http";
import { catalogFor } from "@/lib/public-api";
import { businessFromSlug, getSession } from "@/lib/session";

export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const b = await businessFromSlug((await params).slug);
    if (!b) return NextResponse.json({ error: { message: "Barbería no encontrada" } }, { status: 404 });
    const u = new URL(req.url);
    const s = await getSession();
    const staff = u.searchParams.get("staff") === "1" && s?.businessId === b.id;
    return NextResponse.json(await withBusiness(b.id, (tx) => catalogFor(tx, b, u.searchParams.get("service"), staff)));
  } catch (e) { return errorResponse(e); }
}
