"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { API_URL } from "@/lib/api/cliente";
import { MENU } from "@/lib/menu";

/*
 * Railway duerme un servicio que pasa un rato sin tráfico, y el primero que lo
 * usa después espera a que despierte (el clic «no hace nada»). Mientras haya una
 * pestaña abierta, esto lo evita:
 * - cada 4 minutos toca el frontend y el backend para que no se duerman;
 * - al volver a la pestaña (o recuperar la red) los despierta enseguida y
 *   vuelve a precargar los apartados del menú, así el clic responde al instante.
 * Al backend basta con llegarle: no importa lo que conteste (no-cors).
 */
const CADA_MS = 4 * 60_000;

function tocar() {
  fetch("/", { method: "HEAD", cache: "no-store" }).catch(() => null);
  fetch(API_URL, { mode: "no-cors", cache: "no-store" }).catch(() => null);
}

export function MantenerDespierto() {
  const router = useRouter();
  useEffect(() => {
    const precargar = () => MENU.flatMap((g) => g.items).forEach((i) => router.prefetch(i.ruta));
    const alVolver = () => {
      if (document.visibilityState !== "visible") return;
      tocar();
      precargar();
    };
    tocar();
    const t = setInterval(tocar, CADA_MS);
    document.addEventListener("visibilitychange", alVolver);
    addEventListener("online", alVolver);
    addEventListener("focus", alVolver);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", alVolver);
      removeEventListener("online", alVolver);
      removeEventListener("focus", alVolver);
    };
  }, [router]);
  return null;
}
