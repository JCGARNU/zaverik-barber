import { iniciales } from "@/lib/format";

const PATHS: Record<string, React.ReactNode> = {
  back: <path d="M15 18l-6-6 6-6" />,
  next: <path d="M9 18l6-6-6-6" />,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  queue: <><circle cx="8" cy="8" r="3" /><circle cx="16" cy="8" r="3" /><path d="M2 20c0-3 3-5 6-5s6 2 6 5M14 15c3 0 8 1 8 5" /></>,
  inbox: <><path d="M22 12h-6l-2 3h-4l-2-3H2" /><path d="M5 5h14l3 7v7H2v-7z" /></>,
  bell: <><path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.7 21a2 2 0 01-3.4 0" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4 4-6 8-6s8 2 8 6" /></>,
  team: <><circle cx="9" cy="8" r="3.5" /><path d="M2 21c0-3.5 3-6 7-6s7 2.5 7 6" /><path d="M16 4a3.5 3.5 0 010 7M18 15c2.5.6 4 2.8 4 6" /></>,
  scissors: <><circle cx="6" cy="6" r="3" /><circle cx="6" cy="18" r="3" /><path d="M20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12" /></>,
  chart: <><path d="M3 3v18h18" /><path d="M7 15l4-4 3 3 5-6" /></>,
  chat: <path d="M21 12a8 8 0 01-11.6 7.1L3 21l1.9-6.4A8 8 0 1121 12z" />,
  qr: <><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><path d="M14 14h3v3h-3zM18 18h3v3h-3z" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  pin: <><path d="M12 22s7-6.2 7-12a7 7 0 10-14 0c0 5.8 7 12 7 12z" /><circle cx="12" cy="10" r="2.5" /></>,
  check: <path d="M20 6L9 17l-5-5" />,
  x: <path d="M18 6L6 18M6 6l12 12" />,
  bolt: <path d="M13 2L3 14h8l-1 8 10-12h-8z" />,
  camera: <><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" /><circle cx="12" cy="13" r="4" /></>,
  image: <><rect x="3" y="3" width="18" height="18" rx="2" /><circle cx="8.5" cy="8.5" r="1.5" /><path d="M21 15l-5-5L5 21" /></>,
  wa: <path d="M20.5 3.5A11 11 0 003.1 17.1L2 22l5-1.1A11 11 0 1020.5 3.5zM12 20a8 8 0 01-4.1-1.1l-.3-.2-3 .7.7-2.9-.2-.3A8 8 0 1112 20zm4.4-6c-.2-.1-1.4-.7-1.6-.8s-.4-.1-.5.1-.6.8-.8.9-.3.2-.5.1a6.5 6.5 0 01-3.2-2.8c-.2-.4.2-.4.7-1.2.1-.1 0-.3 0-.4l-.7-1.7c-.2-.4-.4-.4-.5-.4h-.5a.9.9 0 00-.6.3 2.7 2.7 0 00-.9 2 4.7 4.7 0 001 2.5 10.7 10.7 0 004.1 3.6c1.5.6 2.1.7 2.9.6a2.4 2.4 0 001.6-1.1 2 2 0 00.1-1.1c0-.1-.2-.2-.4-.3z" />,
  logout: <><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" /><path d="M16 17l5-5-5-5M21 12H9" /></>,
};

export function Icon({ name, size = 20, fill }: { name: string; size?: number; fill?: boolean }) {
  const isFill = fill ?? name === "wa";
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill={isFill ? "currentColor" : "none"}
      stroke={isFill ? "none" : "currentColor"} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      {PATHS[name] ?? null}
    </svg>
  );
}

/** Retrato vertical 3:4 con iniciales si falta la foto. */
export function Portrait({ src, name, priority }: { src: string | null; name: string; priority?: boolean }) {
  return (
    <div className="portrait">
      <span className="ini" aria-hidden="true">{iniciales(name)}</span>
      {src && <img src={src} alt={`Foto de ${name}`} loading={priority ? "eager" : "lazy"} style={{ position: "relative" }} />}
    </div>
  );
}

export function Avatar({ src, name, size }: { src: string | null; name: string; size?: "lg" }) {
  return (
    <span className={`avatar ${size ?? ""}`}>
      <span aria-hidden="true">{iniciales(name)}</span>
      {src && <img src={src} alt="" />}
    </span>
  );
}

const ST: Record<string, [string, string]> = {
  booked: ["Reservada", "st-booked"], confirmed: ["Confirmada", "st-confirmed"], in_service: ["En servicio", "st-live"],
  completed: ["Completada", "st-done"], cancelled: ["Cancelada", "st-cancelled"], no_show: ["No vino", "st-noshow"],
};
export function StatusBadge({ status }: { status: string }) {
  const [label, cls] = ST[status] ?? [status, ""];
  return <span className={`badge ${cls}`}>{label}</span>;
}

/** Hora con números tabulares: "12:30 p. m." */
export function Time({ min, big }: { min: number; big?: boolean }) {
  const h = Math.floor(min / 60) % 24, m = min % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const suf = h < 12 ? "a. m." : "p. m.";
  if (big) return <span className="big-time num">{h12}:{String(m).padStart(2, "0")}<small>{suf}</small></span>;
  return <span className="num">{h12}:{String(m).padStart(2, "0")} {suf}</span>;
}

export function Toast({ ok, error }: { ok?: string; error?: string }) {
  if (!ok && !error) return null;
  return <div role="status" className={`toast ${error ? "bad" : ""}`}>{error ?? ok}</div>;
}
