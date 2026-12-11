import QRCode from "qrcode";
import PanelHeader from "@/components/panel-header";
import { baseUrl, requireStaff } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Qr() {
  const { business: b } = await requireStaff(["owner", "manager"]);
  const url = `${await baseUrl()}/b/${b.slug}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, color: { dark: "#191919", light: "#ffffff" } });
  return (
    <div>
      <PanelHeader title="QR para reservar" />
      <main className="wrap center">
        <div className="card" style={{ padding: 28 }}>
          <div className="eyebrow">Escanea y reserva</div>
          <h1 style={{ fontSize: "2.6rem" }}>{b.name}</h1>
          <div style={{ maxWidth: 300, margin: "0 auto" }} dangerouslySetInnerHTML={{ __html: svg }} />
          <p className="num small" style={{ overflowWrap: "anywhere" }}>{url}</p>
          <p className="small muted">Sin crear cuenta · elige barbero y hora</p>
        </div>
        <div className="noprint">
          <a className="btn line" href={url} target="_blank" rel="noopener">Abrir página de reservas</a>
          <p className="small muted">Imprime esta página para pegar el QR en el espejo o la entrada.</p>
        </div>
      </main>
    </div>
  );
}
