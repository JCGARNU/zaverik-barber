"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

/** Recarga los datos del panel cada pocos segundos para ver la agenda y la fila al día. */
export default function Refresher({ seconds = 20 }: { seconds?: number }) {
  const router = useRouter();
  const [at, setAt] = useState<string>("");
  useEffect(() => {
    const tick = () => { router.refresh(); setAt(new Date().toLocaleTimeString("es-MX", { hour: "numeric", minute: "2-digit", second: "2-digit" })); };
    const id = setInterval(() => { if (document.visibilityState === "visible") tick(); }, seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return <span className="small muted">Se actualiza solo{at ? ` · ${at}` : ""}</span>;
}
