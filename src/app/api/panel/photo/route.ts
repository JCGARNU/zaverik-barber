import { NextResponse } from "next/server";
import { DomainError } from "@/core/errors";
import { saveMedia } from "@/core/team";
import { withBusiness } from "@/lib/db";
import { errorResponse } from "@/lib/http";
import { getSession } from "@/lib/session";

/**
 * Sube una foto ya recortada y optimizada en el celular (retrato 3:4, portada 16:9 o logo 1:1)
 * junto con el original reducido y el recorte elegido, para poder volver a encuadrarla.
 */
export async function POST(req: Request) {
  try {
    const s = await getSession();
    if (!s || s.role === "barber") return NextResponse.json({ error: { message: "Sin sesión" } }, { status: 401 });
    const form = await req.formData();
    const target = String(form.get("target") ?? "");
    const out = form.get("image") as File | null;
    const src = form.get("source") as File | null;
    if (!out) throw new DomainError("invalid_input", "Falta la imagen.");
    const dims = (k: string) => String(form.get(k) ?? "0x0").split("x").map(Number);
    const crop = form.get("crop") ? JSON.parse(String(form.get("crop"))) : null;
    const id = await withBusiness(s.businessId, async (tx) => {
      const [w, h] = dims("size");
      const outId = await saveMedia(tx, s.businessId, Buffer.from(await out.arrayBuffer()), out.type, w, h);
      let srcId: string | null = null;
      if (src) { const [sw, sh] = dims("sourceSize"); srcId = await saveMedia(tx, s.businessId, Buffer.from(await src.arrayBuffer()), src.type, sw, sh); }
      if (target.startsWith("barber:")) {
        const bid = target.slice(7);
        const r = await tx.query("UPDATE barbers SET photo_media_id = $2, photo_source_id = coalesce($3, photo_source_id), photo_crop = $4 WHERE id = $1", [bid, outId, srcId, crop]);
        if (!r.rowCount) throw new DomainError("not_found", "Barbero no encontrado.");
      } else if (target === "cover") {
        await tx.query("UPDATE businesses SET cover_media_id = $2 WHERE id = $1", [s.businessId, outId]);
      } else if (target === "logo") {
        await tx.query("UPDATE businesses SET logo_media_id = $2 WHERE id = $1", [s.businessId, outId]);
      } else throw new DomainError("invalid_input", "Destino inválido.");
      return outId;
    });
    return NextResponse.json({ id, url: `/m/${id}` });
  } catch (e) { return errorResponse(e); }
}
