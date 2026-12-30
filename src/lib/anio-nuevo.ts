import { crearTemporada } from "@/lib/temporada";

/*
 * Los detalles de Año Nuevo: el gorro de fiesta en la N, los fuegos y las
 * burbujas del fondo, los banderines de la barra, las copas junto al título, la
 * cuenta atrás de cada país y la celebración a su medianoche.
 * Todo cuelga de `html[data-anio-nuevo="si"]` (estilos/anio-nuevo.css).
 */
const anioNuevo = crearTemporada({ apariencia: "anio-nuevo", clave: "ripley-track:anio-nuevo", atributo: "data-anio-nuevo" });

export const anioNuevoActivo = anioNuevo.activa;
/** ¿Lo apagó esta persona en sus Ajustes? */
export const anioNuevoApagado = anioNuevo.apagadaAMano;
export const aplicarAnioNuevo = anioNuevo.aplicar;
export const elegirAnioNuevo = anioNuevo.elegir;
export const useAnioNuevo = anioNuevo.useActiva;

/** El año que se celebra: el que llega o, ya en la primera mitad, el que empezó */
export function anioCelebrado(d = new Date()): number {
  return d.getFullYear() + (d.getMonth() >= 6 ? 1 : 0);
}

/** Los dos países, en el orden en que reciben el año */
export const PAISES_FIESTA = [
  { pais: "CL", zona: "America/Santiago" },
  { pais: "PE", zona: "America/Lima" },
] as const;

/** El instante en que empieza ese año en esa zona horaria */
export function medianoche(anio: number, zona: string): number {
  const enUtc = Date.UTC(anio, 0, 1);
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: zona, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" })
      .formatToParts(enUtc)
      .map((x) => [x.type, Number(x.value)]),
  );
  // Lo que marca allí el reloj a esa hora UTC dice cuánto va por detrás
  return enUtc + (enUtc - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second));
}

/* ───────── La celebración: se pide desde cualquier parte y la pinta componentes/anio-nuevo.tsx ───────── */

/** `guardada`: es el saludo personal, que queda en las notificaciones */
export type Celebracion = { anio: number; titulo: string; texto: string; guardada?: boolean };
const alCelebrar = new Set<(c: Celebracion) => void>();

export const celebrar = (c: Celebracion) => alCelebrar.forEach((o) => o(c));
export function suscribirCelebracion(oyente: (c: Celebracion) => void) {
  alCelebrar.add(oyente);
  return () => void alCelebrar.delete(oyente);
}
