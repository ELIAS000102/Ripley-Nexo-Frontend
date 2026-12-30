import { useSyncExternalStore } from "react";
import { apariencia as apiApariencia } from "@/lib/api/rutas";

/*
 * La apariencia de Nexo, la misma para todos: la normal o una de temporada.
 * La elige un desarrollador en Ajustes → Apariencia para todos y la guarda el
 * backend: activar o quitar una no pide cambiar el código. Con «fecha», cada
 * una de temporada sale sola en sus días.
 *
 * Se guarda también en este navegador para pintar bien desde el principio, y se
 * pone al día al abrir Nexo (componentes/temporada.tsx) y en vivo (en-vivo.tsx).
 *
 * Para añadir otra: su entrada en APARIENCIAS, su valor en el backend
 * (src/apariencia/dto), sus detalles con crearTemporada (lib/temporada.ts) y su
 * sitio en componentes/temporada.tsx.
 */

export type Apariencia = "normal" | "navidad" | "anio-nuevo";
/** Lo elegido para todos: una apariencia fija o la que toque por fecha */
export type EleccionApariencia = "fecha" | Apariencia;

export const APARIENCIAS: { valor: EleccionApariencia; texto: string }[] = [
  { valor: "fecha", texto: "Por fecha" },
  { valor: "normal", texto: "Normal" },
  { valor: "navidad", texto: "Navidad" },
  { valor: "anio-nuevo", texto: "Año Nuevo" },
];

export const NOMBRE_APARIENCIA: Record<Apariencia, string> = { normal: "normal", navidad: "navideña", "anio-nuevo": "de Año Nuevo" };

/** El rol se asigna a mano en la base; el backend es quien decide de verdad */
export const esDesarrollador = (rol: string | null | undefined) => ["desarrollador", "developer"].includes((rol ?? "").trim().toLowerCase());

const CLAVE = "ripley-track:apariencia";
const oyentes = new Set<() => void>();
/** Sin almacenamiento (modo privado), dura lo que la página */
let enMemoria: EleccionApariencia = "fecha";

const comoEleccion = (v: unknown): EleccionApariencia => APARIENCIAS.find((a) => a.valor === v)?.valor ?? "fecha";

export function eleccionApariencia(): EleccionApariencia {
  try {
    const guardada = localStorage.getItem(CLAVE);
    return guardada ? comoEleccion(guardada) : enMemoria;
  } catch {
    return enMemoria;
  }
}

/**
 * La que toca por fecha: la navideña, del 1 de diciembre al 6 de enero (Reyes),
 * y dentro de ella la de Año Nuevo, del 30 de diciembre al 3 de enero.
 */
function porFecha(d = new Date()): Apariencia {
  const mes = d.getMonth();
  const dia = d.getDate();
  if ((mes === 11 && dia >= 30) || (mes === 0 && dia <= 3)) return "anio-nuevo";
  return mes === 11 || (mes === 0 && dia <= 6) ? "navidad" : "normal";
}

/** La que se ve ahora */
export function aparienciaActual(): Apariencia {
  const elegida = eleccionApariencia();
  return elegida === "fecha" ? porFecha() : elegida;
}

/** Lo que dice el backend, al abrir o en vivo */
export function recibirApariencia(dato: { apariencia?: unknown } | null | undefined) {
  const nueva = comoEleccion(dato?.apariencia);
  if (nueva === eleccionApariencia()) return;
  enMemoria = nueva;
  try {
    localStorage.setItem(CLAVE, nueva);
  } catch {
    /* queda en memoria */
  }
  oyentes.forEach((o) => o());
}

/** Vuelve a preguntarla; si no se puede, se queda la última que se supo */
export async function releerApariencia() {
  const dato = await apiApariencia.leer().catch(() => null);
  if (dato) recibirApariencia(dato);
}

/** Avisa cuando cambia, aquí o en otra pestaña */
export function suscribirApariencia(oyente: () => void) {
  const deOtraPestana = (e: StorageEvent) => e.key === CLAVE && oyente();
  oyentes.add(oyente);
  addEventListener("storage", deOtraPestana);
  return () => {
    oyentes.delete(oyente);
    removeEventListener("storage", deOtraPestana);
  };
}

export const useEleccionApariencia = () => useSyncExternalStore(suscribirApariencia, eleccionApariencia, () => "fecha" as const);
export const useAparienciaActual = () => useSyncExternalStore(suscribirApariencia, aparienciaActual, () => "normal" as const);
