"use client";

import { useSyncExternalStore } from "react";
import { leerSesion, suscribirSesion } from "@/lib/api/sesion";

/**
 * La sesión actual. En el servidor no hay sesión (no hay localStorage), así que
 * `lista` dice si ya se leyó la del navegador: antes de eso no se decide nada
 * (ni redirigir a "Entrar" ni pintar el panel).
 */
export function useSesion() {
  const sesion = useSyncExternalStore(suscribirSesion, leerSesion, () => null);
  const lista = useSyncExternalStore(
    suscribirSesion,
    () => true,
    () => false,
  );
  return { sesion, lista };
}
