"use client";

import { useCallback, useSyncExternalStore } from "react";
import { CLAVE_EFECTOS, CLAVE_EFECTOS_AUTO, detectarEfectos, type Efectos, type PreferenciaEfectos } from "@/lib/efectos";

/**
 * Tema claro u oscuro. Lo fija un script en <head> antes de pintar (sin
 * destello); aquí se lee y se cambia. Se recuerda y, la primera vez, sigue al
 * sistema.
 */

export const CLAVE_TEMA = "ripley-track:tema";
export type Tema = "claro" | "oscuro";

const oyentes = new Set<() => void>();
const leer = (): Tema => (document.documentElement.dataset.tema === "oscuro" ? "oscuro" : "claro");

export function useTema() {
  const tema = useSyncExternalStore(
    (o) => {
      oyentes.add(o);
      return () => oyentes.delete(o);
    },
    leer,
    () => "claro" as Tema,
  );
  const alternar = useCallback(() => {
    const nuevo: Tema = leer() === "oscuro" ? "claro" : "oscuro";
    document.documentElement.dataset.tema = nuevo;
    try {
      localStorage.setItem(CLAVE_TEMA, nuevo);
    } catch {
      /* modo privado */
    }
    oyentes.forEach((o) => o());
  }, []);
  return { tema, alternar };
}

/** El tamaño del panel: «auto» sigue al ancho de la pantalla (estilos.css); los demás lo fijan */
export const CLAVE_TAMANO = "ripley-track:tamano";
export type Tamano = "auto" | "compacto" | "normal" | "grande";
export type PreferenciaTema = Tema | "sistema";

const oscuroDelSistema = () => matchMedia("(prefers-color-scheme: dark)").matches;
const avisar = () => oyentes.forEach((o) => o());
function leerGuardado(clave: string) {
  try {
    return localStorage.getItem(clave);
  } catch {
    return null;
  }
}
function guardar(clave: string, valor: string | null) {
  try {
    if (valor === null) localStorage.removeItem(clave);
    else localStorage.setItem(clave, valor);
  } catch {
    /* modo privado */
  }
}

/** Para Ajustes: el tema elegido (o «sistema») y el tamaño, con sus cambios */
export function usePreferencias() {
  const leerPreferencia = (): string =>
    `${leerGuardado(CLAVE_TEMA) ?? "sistema"}|${leerGuardado(CLAVE_TAMANO) ?? "auto"}|${leerGuardado(CLAVE_EFECTOS) ?? "auto"}|${document.documentElement.dataset.efectos ?? "completos"}`;
  const valor = useSyncExternalStore(
    (o) => {
      oyentes.add(o);
      // Con «como el sistema», si el sistema cambia de tema el panel lo sigue
      const m = matchMedia("(prefers-color-scheme: dark)");
      const alCambiar = () => {
        if (leerGuardado(CLAVE_TEMA)) return;
        document.documentElement.dataset.tema = m.matches ? "oscuro" : "claro";
        avisar();
      };
      m.addEventListener("change", alCambiar);
      return () => {
        oyentes.delete(o);
        m.removeEventListener("change", alCambiar);
      };
    },
    leerPreferencia,
    () => "sistema|auto|auto|completos",
  );
  const [tema, tamano, efectos, efectosActivos] = valor.split("|") as [PreferenciaTema, Tamano, PreferenciaEfectos, Efectos];

  const elegirTema = useCallback((p: PreferenciaTema) => {
    guardar(CLAVE_TEMA, p === "sistema" ? null : p);
    document.documentElement.dataset.tema = p === "sistema" ? (oscuroDelSistema() ? "oscuro" : "claro") : p;
    avisar();
  }, []);
  const elegirTamano = useCallback((t: Tamano) => {
    guardar(CLAVE_TAMANO, t === "auto" ? null : t);
    if (t === "auto") delete document.documentElement.dataset.escala;
    else document.documentElement.dataset.escala = t;
    avisar();
  }, []);
  const elegirEfectos = useCallback((e: PreferenciaEfectos) => {
    guardar(CLAVE_EFECTOS, e === "auto" ? null : e);
    let activos: Efectos = e === "auto" ? ((leerGuardado(CLAVE_EFECTOS_AUTO) as Efectos | null) ?? detectarEfectos()) : e;
    if (activos !== "ligeros" && activos !== "completos") activos = detectarEfectos();
    document.documentElement.dataset.efectos = activos;
    avisar();
  }, []);
  return { tema, tamano, efectos, efectosActivos, elegirTema, elegirTamano, elegirEfectos };
}

/*
 * El script que va en <head>: pone el tema, el tamaño y los efectos antes del
 * primer pintado. Los efectos: lo elegido en Ajustes; si no, lo que se detectó
 * en este equipo (lib/efectos.ts); la primera vez, una estimación rápida por
 * núcleos y memoria, que se afina cuando el navegador queda libre.
 */
export const SCRIPT_TEMA = `try{var d=document.documentElement;d.dataset.tema=localStorage.getItem("${CLAVE_TEMA}")||(matchMedia("(prefers-color-scheme: dark)").matches?"oscuro":"claro");var t=localStorage.getItem("${CLAVE_TAMANO}");if(t)d.dataset.escala=t;var e=localStorage.getItem("${CLAVE_EFECTOS}")||localStorage.getItem("${CLAVE_EFECTOS_AUTO}");if(e!=="ligeros"&&e!=="completos"){var n=navigator;e=(n.hardwareConcurrency||8)<=4||(n.deviceMemory||8)<=4||matchMedia("(prefers-reduced-motion: reduce)").matches?"ligeros":"completos"}d.dataset.efectos=e}catch(x){}`;
