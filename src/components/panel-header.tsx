import Link from "next/link";
import { Icon } from "./ui";

/** Cabecera de las pantallas internas: regresar al menú y título grande. */
export default function PanelHeader({ title, sub, back = "/panel", backLabel = "Menú", children }: {
  title: string; sub?: string; back?: string; backLabel?: string; children?: React.ReactNode;
}) {
  return (
    <header className="ptop noprint">
      <div className="wrap wide">
        <Link href={back} className="back"><Icon name="back" />{backLabel}</Link>
        <h1>{title}</h1>
        {sub && <div className="small" style={{ opacity: 0.85 }}>{sub}</div>}
        {children}
      </div>
    </header>
  );
}
