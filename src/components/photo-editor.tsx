"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

type Crop = { cx: number; cy: number; zoom: number };
const ini = (n: string) => n.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");

async function loadImage(src: Blob | string): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof src !== "string") {
    try { return await createImageBitmap(src, { imageOrientation: "from-image" }); } catch { /* Safari antiguo */ }
    src = URL.createObjectURL(src);
  }
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode();
  return img;
}
const dimsOf = (im: ImageBitmap | HTMLImageElement) => ({ w: "naturalWidth" in im ? im.naturalWidth : im.width, h: "naturalHeight" in im ? im.naturalHeight : im.height });

function toBlob(c: HTMLCanvasElement, q: number): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob((b) => {
    if (b && b.type === "image/webp") return res(b);
    c.toBlob((j) => (j ? res(j) : rej(new Error("No se pudo procesar la imagen"))), "image/jpeg", q);
  }, "image/webp", q));
}

/** Dibuja la imagen en el lienzo con el recorte (centro normalizado + zoom) cubriendo todo el marco. */
function draw(ctx: CanvasRenderingContext2D, im: ImageBitmap | HTMLImageElement, W: number, H: number, c: Crop) {
  const { w, h } = dimsOf(im);
  const s = Math.max(W / w, H / h) * c.zoom;
  const dw = w * s, dh = h * s;
  ctx.fillStyle = "#111"; ctx.fillRect(0, 0, W, H);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(im, W / 2 - c.cx * dw, H / 2 - c.cy * dh, dw, dh);
}
function clamp(c: Crop, im: ImageBitmap | HTMLImageElement, W: number, H: number): Crop {
  const { w, h } = dimsOf(im);
  const s = Math.max(W / w, H / h) * c.zoom;
  const hx = W / 2 / (w * s), hy = H / 2 / (h * s);
  return { zoom: c.zoom, cx: Math.min(1 - hx, Math.max(hx, c.cx)), cy: Math.min(1 - hy, Math.max(hy, c.cy)) };
}

/**
 * Tomar o subir una foto desde el celular, ajustar el encuadre (arrastrar y zoom), ver la vista previa y guardarla.
 * La imagen se optimiza en el teléfono (WebP) y se conserva el recorte elegido para volver a encuadrar.
 */
export default function PhotoEditor({ target, name, current, source, crop, ratio = [3, 4], out = [600, 800], removeAction, label = "Foto de perfil" }: {
  target: string; name: string; current: string | null; source: string | null; crop: Crop | null;
  ratio?: [number, number]; out?: [number, number]; removeAction?: (f: FormData) => Promise<void>; label?: string;
}) {
  const router = useRouter();
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [img, setImg] = useState<ImageBitmap | HTMLImageElement | null>(null);
  const [file, setFile] = useState<Blob | null>(null);
  const [c, setC] = useState<Crop>({ cx: 0.5, cy: 0.5, zoom: 1 });
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; zoom: number } | null>(null);
  const VW = 360, VH = Math.round((VW * ratio[1]) / ratio[0]);

  useEffect(() => {
    if (!img || !canvas.current) return;
    const ctx = canvas.current.getContext("2d")!;
    draw(ctx, img, VW, VH, c);
  }, [img, c, VW, VH]);

  async function pick(f: File | undefined) {
    if (!f) return;
    setMsg(null); setPreview(null);
    try {
      const im = await loadImage(f);
      setImg(im); setFile(f); setC({ cx: 0.5, cy: 0.35, zoom: 1 });
      setC((x) => clamp(x, im, VW, VH));
    } catch { setMsg({ error: "No pudimos abrir esa imagen. Prueba con otra." }); }
  }
  async function recrop() {
    if (!source) return;
    try { const im = await loadImage(source); setImg(im); setFile(null); setC(clamp(crop ?? { cx: 0.5, cy: 0.5, zoom: 1 }, im, VW, VH)); }
    catch { setMsg({ error: "No pudimos abrir la foto original." }); }
  }
  function render(W: number, H: number) {
    const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
    draw(cv.getContext("2d")!, img!, W, H, c);
    return cv;
  }
  async function save() {
    if (!img) return;
    setBusy(true); setMsg(null);
    try {
      const fd = new FormData();
      const outBlob = await toBlob(render(out[0], out[1]), 0.82);
      fd.set("image", outBlob, "foto.webp"); fd.set("size", `${out[0]}x${out[1]}`);
      fd.set("crop", JSON.stringify(c)); fd.set("target", target);
      if (file) {
        // Original reducido (lado mayor 1600 px) para poder volver a encuadrar sin subir pesos de más.
        const { w, h } = dimsOf(img); const k = Math.min(1, 1600 / Math.max(w, h));
        const cv = document.createElement("canvas"); cv.width = Math.round(w * k); cv.height = Math.round(h * k);
        cv.getContext("2d")!.drawImage(img, 0, 0, cv.width, cv.height);
        fd.set("source", await toBlob(cv, 0.8), "original.webp"); fd.set("sourceSize", `${cv.width}x${cv.height}`);
      }
      const r = await fetch("/api/panel/photo", { method: "POST", body: fd });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error?.message ?? "No se pudo guardar la foto.");
      setImg(null); setPreview(null); setMsg({ ok: "Foto guardada" });
      router.refresh();
    } catch (e) { setMsg({ error: (e as Error).message }); }
    setBusy(false);
  }

  const onDown = (e: React.PointerEvent) => { (e.target as Element).setPointerCapture(e.pointerId); pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  const onUp = (e: React.PointerEvent) => { pointers.current.delete(e.pointerId); pinch.current = null; };
  const onMove = (e: React.PointerEvent) => {
    if (!img || !pointers.current.has(e.pointerId)) return;
    const prev = pointers.current.get(e.pointerId)!;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const k = VW / rect.width;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (!pinch.current) pinch.current = { d, zoom: c.zoom };
      setC((x) => clamp({ ...x, zoom: Math.min(4, Math.max(1, (pinch.current!.zoom * d) / pinch.current!.d)) }, img, VW, VH));
      return;
    }
    const { w, h } = dimsOf(img);
    const s = Math.max(VW / w, VH / h) * c.zoom;
    setC((x) => clamp({ ...x, cx: x.cx - ((e.clientX - prev.x) * k) / (w * s), cy: x.cy - ((e.clientY - prev.y) * k) / (h * s) }, img, VW, VH));
  };

  return (
    <div>
      {msg?.ok && <div className="alert ok" role="status">{msg.ok}</div>}
      {msg?.error && <div className="alert bad" role="alert">{msg.error}</div>}
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => pick(e.target.files?.[0])} data-testid="photo-camera" />
      <input ref={gal} type="file" accept="image/*" hidden onChange={(e) => pick(e.target.files?.[0])} data-testid="photo-gallery" />
      {!img && (
        <div className="row" style={{ alignItems: "flex-start", gap: 14 }}>
          <div style={{ width: ratio[0] > ratio[1] ? 200 : 120, flex: "0 0 auto" }}>
            <div className="portrait" style={{ aspectRatio: `${ratio[0]} / ${ratio[1]}` }}>
              <span className="ini" aria-hidden="true">{ini(name)}</span>
              {current && <img src={current} alt={`${label} de ${name}`} style={{ position: "relative" }} />}
            </div>
          </div>
          <div className="grow btns">
            <button type="button" className="btn sm dark" onClick={() => cam.current?.click()}>📷 Tomar foto</button>
            <button type="button" className="btn sm line" onClick={() => gal.current?.click()}>{current ? "Reemplazar desde galería" : "Subir de galería"}</button>
            {source && <button type="button" className="btn sm ghost" onClick={recrop}>Ajustar encuadre</button>}
            {current && removeAction && <form action={removeAction}><input type="hidden" name="target" value={target} /><button className="btn sm ghost" style={{ color: "var(--muted)" }}>Quitar foto</button></form>}
            {!current && <div className="hint">Sin foto se muestran las iniciales.</div>}
          </div>
        </div>
      )}
      {img && !preview && (
        <div>
          <div className="cropper" style={{ ["--ratio" as string]: `${ratio[0]} / ${ratio[1]}` }} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            onWheel={(e) => setC((x) => clamp({ ...x, zoom: Math.min(4, Math.max(1, x.zoom - e.deltaY / 500)) }, img, VW, VH))}>
            <canvas ref={canvas} width={VW} height={VH} aria-label="Arrastra para encuadrar" data-testid="crop-canvas" />
            <div className="grid" />
          </div>
          <p className="small muted center">Arrastra para encuadrar; pellizca o usa la barra para acercar. Deja el rostro reconocible.</p>
          <label htmlFor="zoom">Acercar</label>
          <input id="zoom" type="range" min={1} max={4} step={0.01} value={c.zoom} onChange={(e) => setC((x) => clamp({ ...x, zoom: Number(e.target.value) }, img, VW, VH))} />
          <div className="btns two" style={{ marginTop: 12 }}>
            <button type="button" className="btn line" onClick={() => { setImg(null); setFile(null); }}>Cancelar</button>
            <button type="button" className="btn dark" onClick={() => setPreview(render(out[0], out[1]).toDataURL("image/jpeg", 0.8))}>Vista previa</button>
          </div>
        </div>
      )}
      {img && preview && (
        <div>
          <div className="small muted">Así la verán tus clientes</div>
          <div className="row" style={{ alignItems: "flex-end", gap: 14, margin: "8px 0 14px" }}>
            <div style={{ width: ratio[0] > ratio[1] ? 240 : 150 }}>
              <div className="portrait" style={{ aspectRatio: `${ratio[0]} / ${ratio[1]}` }}><img src={preview} alt="Vista previa" /></div>
              {ratio[0] <= ratio[1] && <div style={{ fontWeight: 800, marginTop: 6 }}>{name}</div>}
            </div>
            {ratio[0] <= ratio[1] && <span className="avatar lg"><img src={preview} alt="" /></span>}
          </div>
          <div className="btns two">
            <button type="button" className="btn line" onClick={() => setPreview(null)}>Ajustar</button>
            <button type="button" className="btn" disabled={busy} onClick={save} data-testid="photo-save">{busy ? "Guardando…" : "Guardar foto"}</button>
          </div>
        </div>
      )}
    </div>
  );
}
