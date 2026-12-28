"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { API_URL } from "@/lib/api/cliente";
import { MENU } from "@/lib/menu";
import { ajustarEfectosAutomaticos } from "@/lib/efectos";

/*
 * Railway duerme un servicio que pasa un rato sin tráfico, y el primero que lo
 * usa después espera a que despierte (el clic «no hace nada»). Mientras haya una
 * pestaña abierta, esto lo evita:
 * - cada 4 minutos toca el frontend y el backend para que no se duerman;
 * - al volver a la pestaña (o recuperar la red) los despierta enseguida y
 *   vuelve a precargar los apartados del menú, así el clic responde al instante.
 * Al backend basta con llegarle, en /salud (pública): no importa lo que conteste (no-cors).
 *
 * Volver a la pestaña dispara «focus» y «visibilitychange» a la vez, y pasa a
 * menudo: se despierta y se precarga como mucho una vez por minuto, para no
 * cargar de trabajo a los equipos lentos.
 */
const CADA_MS = 4 * 60_000;
const COMO_MUCHO_CADA_MS = 60_000;

function tocar() {
  fetch("/", { method: "HEAD", cache: "no-store" }).catch(() => null);
  fetch(`${API_URL}/salud`, { mode: "no-cors", cache: "no-store" }).catch(() => null);
}

export function MantenerDespierto() {
  const router = useRouter();
  useEffect(() => {
    const precargar = () => MENU.flatMap((g) => g.items).forEach((i) => router.prefetch(i.ruta));
    let ultima = Date.now();
    const alVolver = () => {
      if (document.visibilityState !== "visible" || Date.now() - ultima < COMO_MUCHO_CADA_MS) return;
      ultima = Date.now();
      tocar();
      precargar();
    };
    tocar();
    // Los efectos visuales que aguanta este equipo, cuando el navegador queda libre
    const libre = typeof requestIdleCallback === "function" ? requestIdleCallback(ajustarEfectosAutomaticos, { timeout: 3000 }) : setTimeout(ajustarEfectosAutomaticos, 1500);
    const t = setInterval(tocar, CADA_MS);
    document.addEventListener("visibilitychange", alVolver);
    addEventListener("online", alVolver);
    addEventListener("focus", alVolver);
    return () => {
      if (typeof cancelIdleCallback === "function") cancelIdleCallback(libre as number);
      else clearTimeout(libre);
      clearInterval(t);
      document.removeEventListener("visibilitychange", alVolver);
      removeEventListener("online", alVolver);
      removeEventListener("focus", alVolver);
    };
  }, [router]);
  return null;
}
