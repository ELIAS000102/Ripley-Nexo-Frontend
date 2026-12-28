"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { MENU } from "@/lib/menu";
import { ajustarEfectosAutomaticos } from "@/lib/efectos";

/*
 * Al volver a la pestaña (o recuperar la red) vuelve a precargar los apartados
 * del menú, así el clic responde al instante. «focus» y «visibilitychange»
 * llegan a la vez y pasa a menudo: se precarga como mucho una vez por minuto.
 *
 * Y al arrancar decide los efectos visuales que aguanta este equipo.
 *
 * Ya no toca al backend cada 4 minutos: en Railway no se duerme (Serverless
 * está apagado) y cada pestaña abierta sumaba peticiones sin utilidad.
 */
const COMO_MUCHO_CADA_MS = 60_000;

export function PrepararPanel() {
  const router = useRouter();
  useEffect(() => {
    let ultima = Date.now();
    const alVolver = () => {
      if (document.visibilityState !== "visible" || Date.now() - ultima < COMO_MUCHO_CADA_MS) return;
      ultima = Date.now();
      MENU.flatMap((g) => g.items).forEach((i) => router.prefetch(i.ruta));
    };
    // Los efectos visuales, cuando el navegador queda libre
    const libre = typeof requestIdleCallback === "function" ? requestIdleCallback(ajustarEfectosAutomaticos, { timeout: 3000 }) : setTimeout(ajustarEfectosAutomaticos, 1500);
    document.addEventListener("visibilitychange", alVolver);
    addEventListener("online", alVolver);
    addEventListener("focus", alVolver);
    return () => {
      if (typeof cancelIdleCallback === "function") cancelIdleCallback(libre as number);
      else clearTimeout(libre);
      document.removeEventListener("visibilitychange", alVolver);
      removeEventListener("online", alVolver);
      removeEventListener("focus", alVolver);
    };
  }, [router]);
  return null;
}
