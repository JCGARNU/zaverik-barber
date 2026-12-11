"use client";
import { useCallback, useState } from "react";
import { type Slot, SlotPicker, horaTxt } from "@/components/slot-picker";

export default function StaffReschedule({ slug, id, serviceId, barberId, barbers, action }: {
  slug: string; id: string; serviceId: string; barberId: string; barbers: { id: string; name: string; photo: string | null }[]; action: (f: FormData) => Promise<void>;
}) {
  const [who, setWho] = useState(barberId);
  const [slot, setSlot] = useState<Slot | null>(null);
  const names = Object.fromEntries(barbers.map((b) => [b.id, b.name]));
  const url = useCallback((date: string | null) => `/api/b/${slug}/slots?service=${serviceId}&barber=${who}&staff=1${date ? `&date=${date}` : ""}`, [slug, serviceId, who]);
  return (
    <div>
      <div className="chips" style={{ marginBottom: 10 }}>
        {barbers.map((b) => <button key={b.id} type="button" className={`chip ${who === b.id ? "on" : ""}`} onClick={() => { setWho(b.id); setSlot(null); }}>
          <span className="avatar">{b.name[0]}{b.photo && <img src={b.photo} alt="" />}</span>{b.name.split(" ")[0]}</button>)}
      </div>
      <SlotPicker url={url} barberNames={names} selected={slot} onPick={setSlot} />
      {slot && (
        <form action={action} className="card" style={{ marginTop: 12 }}>
          <input type="hidden" name="id" value={id} /><input type="hidden" name="date" value={slot.date} /><input type="hidden" name="start" value={slot.start} />
          <input type="hidden" name="barber" value={slot.barberId} /><input type="hidden" name="back" value={`/panel/cita/${id}`} />
          <div style={{ fontWeight: 800 }} className="num">{slot.date} · {horaTxt(slot.start)} con {names[slot.barberId]}</div>
          <div style={{ height: 10 }} />
          <button className="btn">Guardar nuevo horario</button>
        </form>
      )}
    </div>
  );
}
