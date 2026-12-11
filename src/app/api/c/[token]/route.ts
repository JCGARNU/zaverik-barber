import { NextResponse } from "next/server";
import { cancel, confirm, requestChange, reschedule } from "@/core/booking";
import { DomainError } from "@/core/errors";
import { errorResponse } from "@/lib/http";
import { withToken } from "@/lib/links";

/** Acciones del cliente sobre SU cita. Cada una requiere un toque explícito; abrir el enlace no cambia nada. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const body = await req.json();
    const res = await withToken(token, "manage", async (tx, b, t) => {
      const id = t.appointment_id!;
      switch (body.action) {
        case "confirm": await confirm(tx, b, id, "link"); return { ok: "¡Listo! Tu cita quedó confirmada." };
        case "change_request": await requestChange(tx, b, id, "customer"); return { ok: "" };
        case "cancel":
          if (body.sure !== true) throw new DomainError("invalid_input", "Confirma la cancelación.");
          await cancel(tx, b, id, "customer"); return { ok: "Tu cita quedó cancelada." };
        case "reschedule": {
          const r = await reschedule(tx, b, id, { date: String(body.date), start: Number(body.start), barberId: body.barberId ? String(body.barberId) : null, actor: "customer" });
          return { ok: "¡Listo! Cambiamos tu cita.", ...r };
        }
        default: throw new DomainError("invalid_input", "Acción no válida.");
      }
    });
    if (!res) return NextResponse.json({ error: { message: "Este enlace venció o no es válido." } }, { status: 410 });
    return NextResponse.json(res);
  } catch (e) { return errorResponse(e); }
}
