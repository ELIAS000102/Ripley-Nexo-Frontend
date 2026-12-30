import { useSyncExternalStore } from "react";
import { aparienciaActual, suscribirApariencia, type Apariencia } from "@/lib/apariencia";

/*
 * Los detalles de una apariencia de temporada en este navegador. Salen cuando
 * la apariencia de Nexo es esa (lib/apariencia.ts) y cada persona los puede
 * apagar en Ajustes → Apariencia. Todos sus estilos cuelgan de un atributo de
 * <html> (`data-<atributo>="si"`): sin él no queda nada.
 */
export function crearTemporada({ apariencia, clave, atributo }: { apariencia: Apariencia; clave: string; atributo: string }) {
  const oyentes = new Set<() => void>();

  const apagadaAMano = () => {
    try {
      return localStorage.getItem(clave) === "no";
    } catch {
      return false;
    }
  };

  /** ¿Se ven sus detalles ahora? */
  const activa = () => typeof window !== "undefined" && aparienciaActual() === apariencia && !apagadaAMano();

  /** Pone o quita en <html> la marca de la que cuelgan los estilos */
  const aplicar = () => {
    if (activa()) document.documentElement.setAttribute(atributo, "si");
    else document.documentElement.removeAttribute(atributo);
  };

  /** Encender o apagar los detalles en este navegador */
  const elegir = (encendida: boolean) => {
    try {
      if (encendida) localStorage.removeItem(clave);
      else localStorage.setItem(clave, "no");
    } catch {
      /* sin almacenamiento: dura lo que dure la página */
    }
    aplicar();
    oyentes.forEach((o) => o());
  };

  const suscribir = (oyente: () => void) => {
    const deOtraPestana = (e: StorageEvent) => {
      if (e.key !== clave) return;
      aplicar();
      oyente();
    };
    oyentes.add(oyente);
    addEventListener("storage", deOtraPestana);
    const soltarApariencia = suscribirApariencia(oyente);
    return () => {
      oyentes.delete(oyente);
      soltarApariencia();
      removeEventListener("storage", deOtraPestana);
    };
  };

  const useActiva = () => useSyncExternalStore(suscribir, activa, () => false);

  return { activa, apagadaAMano, aplicar, elegir, useActiva };
}
