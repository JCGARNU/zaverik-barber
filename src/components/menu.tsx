import Link from "next/link";
import { Icon } from "./ui";

export type MenuItem = { href: string; label: string; icon: string; value?: string | number; hint?: string; tone?: "brand" | "dark" | "alert-t" | "plain" };

/** Menú de inicio en mosaicos grandes, fácil de tocar con el pulgar (mismo patrón que la app de agua). */
export function MenuGrid({ items }: { items: MenuItem[] }) {
  return (
    <nav className="menu-grid" aria-label="Menú">
      {items.map((it) => (
        <Link key={it.href + it.label} href={it.href} className={`tile ${it.tone ?? "plain"}`}>
          <span className="tile-ic"><Icon name={it.icon} size={22} /></span>
          <span className="tile-label">{it.label}</span>
          {it.value !== undefined && <span className="tile-value num">{it.value}</span>}
          {it.hint && <span className="tile-hint">{it.hint}</span>}
        </Link>
      ))}
    </nav>
  );
}
