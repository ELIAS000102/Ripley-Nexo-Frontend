"use client";

import { createContext, useCallback, useContext, useSyncExternalStore } from "react";
import type { Pais } from "@/lib/api/sesion";

/**
 * El país con el que se trabaja (PE o CL). Es global: se elige una vez arriba
 * y todas las pantallas consultan ese país. Se recuerda entre recargas.
 */

const CLAVE = "ripley-track:pais";
const oyentes = new Set<() => void>();

function leer(): Pais {
  try {
    return localStorage.getItem(CLAVE) === "CL" ? "CL" : "PE";
  } catch {
    return "PE";
  }
}

function suscribir(oyente: () => void) {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}

const PaisContext = createContext<{ pais: Pais; setPais: (p: Pais) => void } | null>(null);

export function PaisProvider({ children }: { children: React.ReactNode }) {
  const pais = useSyncExternalStore(suscribir, leer, () => "PE" as Pais);
  const setPais = useCallback((p: Pais) => {
    try {
      localStorage.setItem(CLAVE, p);
    } catch {
      /* modo privado */
    }
    oyentes.forEach((o) => o());
  }, []);

  return <PaisContext.Provider value={{ pais, setPais }}>{children}</PaisContext.Provider>;
}

export function usePais() {
  const ctx = useContext(PaisContext);
  if (!ctx) throw new Error("usePais debe usarse dentro de <PaisProvider>");
  return ctx;
}

export const NOMBRE_PAIS: Record<Pais, string> = { PE: "Perú", CL: "Chile" };
