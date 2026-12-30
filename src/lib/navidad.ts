import { useSyncExternalStore } from "react";
import { aparienciaActual, suscribirApariencia } from "@/lib/apariencia";

/*
 * Los detalles navideños: el gorro en la N (logo, Nora y favicon), la nieve
 * del fondo, las cargas y las barras de avance de bastón de caramelo, la
 * guirnalda de la barra de arriba y el acebo junto al título de cada apartado.
 *
 * Salen cuando la apariencia de Nexo es la navideña (lib/apariencia.ts), y cada
 * persona los puede apagar en Ajustes → Apariencia (se recuerda en este
 * navegador). Todo cuelga de `html[data-navidad="si"]`: sin ella no queda nada.
 */

const CLAVE = "ripley-track:navidad";
const oyentes = new Set<() => void>();

function apagadaAMano(): boolean {
  try {
    return localStorage.getItem(CLAVE) === "no";
  } catch {
    return false;
  }
}

/** ¿Se ven los detalles navideños ahora? */
export function navidadActiva(): boolean {
  return typeof window !== "undefined" && aparienciaActual() === "navidad" && !apagadaAMano();
}

/** Encender o apagar los detalles en este navegador */
export function elegirNavidad(activa: boolean) {
  try {
    if (activa) localStorage.removeItem(CLAVE);
    else localStorage.setItem(CLAVE, "no");
  } catch {
    /* sin almacenamiento: dura lo que dure la página */
  }
  aplicarNavidad();
  oyentes.forEach((o) => o());
}

/** Pone o quita la marca en <html> de la que cuelgan los estilos */
export function aplicarNavidad() {
  if (navidadActiva()) document.documentElement.dataset.navidad = "si";
  else delete document.documentElement.dataset.navidad;
}

export function useNavidad(): boolean {
  return useSyncExternalStore(
    (o) => {
      oyentes.add(o);
      const alGuardar = (e: StorageEvent) => {
        if (e.key === CLAVE) {
          aplicarNavidad();
          o();
        }
      };
      addEventListener("storage", alGuardar);
      const soltarApariencia = suscribirApariencia(o);
      return () => {
        oyentes.delete(o);
        soltarApariencia();
        removeEventListener("storage", alGuardar);
      };
    },
    navidadActiva,
    () => false,
  );
}
