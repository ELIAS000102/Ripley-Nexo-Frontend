"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import type { Pais } from "@/lib/api/sesion";
import { buscarEnMenu } from "@/lib/menu";

/**
 * El país con el que se trabaja (PE o CL). Cada apartado del menú tiene el
 * suyo y lo recuerda entre recargas: se puede tener Picking en Chile y el G12
 * en Perú a la vez. La barra de arriba cambia el del apartado que se ve.
 *
 * La primera vez que se abre un apartado toma el país que se usaba antes para
 * todo (la clave global de antes), y si no hay, Perú.
 */

const PREFIJO = "ripley-track:pais";
const oyentes = new Set<() => void>();

/** La clave de un apartado: la ruta de su entrada del menú */
const claveDe = (ruta: string) => `${PREFIJO}:${buscarEnMenu(ruta)?.item.ruta ?? ruta}`;

function leer(clave: string): Pais {
  try {
    return (localStorage.getItem(clave) ?? localStorage.getItem(PREFIJO)) === "CL" ? "CL" : "PE";
  } catch {
    return "PE";
  }
}

function suscribir(oyente: () => void) {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}
const avisar = () => oyentes.forEach((o) => o());

/** Lo que se cambia en otra pestaña también se ve en esta */
export function PaisProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    const alCambiar = (e: StorageEvent) => e.key?.startsWith(PREFIJO) && avisar();
    addEventListener("storage", alCambiar);
    return () => removeEventListener("storage", alCambiar);
  }, []);
  return <>{children}</>;
}

/** El país del apartado que se está viendo, y cómo cambiarlo (solo el de ese apartado) */
export function usePais() {
  const clave = claveDe(usePathname());
  const pais = useSyncExternalStore(suscribir, () => leer(clave), () => "PE" as Pais);
  const setPais = useCallback(
    (p: Pais) => {
      try {
        localStorage.setItem(clave, p);
      } catch {
        /* modo privado */
      }
      avisar();
    },
    [clave],
  );
  return { pais, setPais };
}

/** El país de otro apartado: el menú enseña el de cada uno */
export function usePaisDe(ruta: string): Pais {
  const clave = claveDe(ruta);
  return useSyncExternalStore(suscribir, () => leer(clave), () => "PE" as Pais);
}

export const NOMBRE_PAIS: Record<Pais, string> = { PE: "Perú", CL: "Chile" };
