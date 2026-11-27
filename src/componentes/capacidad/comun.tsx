"use client";

import type { Opcion } from "../controles";
import { aIso, deIso, hoy, nf } from "@/lib/formato";
import type { DiaCapacidad } from "@/lib/api/rutas";
import type { Dia } from "./tipos";

/** Cuántos días se piden desde la fecha elegida: dos meses, que la lista pagina */
export const DIAS_CONSULTA = 60;

/** Los días que devuelve Ripley (picking, recepción, transferencia) a los del panel */
export const aDias = (dias: DiaCapacidad[]): Dia[] =>
  dias.map((d) => ({ clave: d.day, fecha: deIso(d.day), activo: d.active, asignado: d.assigned, ocupado: d.occupied }));

/** «42 (36 activos)» */
export const cuentaDias = (dias: Dia[]) => `${dias.length} (${dias.filter((d) => d.activo).length} activos)`;

const ETIQUETA_VENCIDA = <span className="etiqueta neutra">Vencida</span>;
export const vencida = (vigenteHasta: string | null | undefined) => !!vigenteHasta && vigenteHasta < aIso(hoy());

/** Una agenda en un desplegable: el servicio en su pastilla y el nombre */
export function opcionAgenda(valor: string, servicio: string | null | undefined, nombre: string, vigenteHasta?: string | null): Opcion {
  return { valor, cod: servicio || undefined, texto: nombre, extra: vencida(vigenteHasta) ? ETIQUETA_VENCIDA : undefined };
}

/** La primera agenda que sigue vigente; si no hay, la primera */
export function primeraVigente<T>(agendas: T[], hasta: (a: T) => string | null | undefined) {
  return agendas.find((a) => !vencida(hasta(a))) ?? agendas[0];
}

export const vigencia = (desde?: string | null, hasta?: string | null) => (desde || hasta ? `${desde?.slice(0, 10) ?? "…"} a ${hasta?.slice(0, 10) ?? "…"}` : "—");
export const unidadDe = (u?: string | null) => u || "—";
export { nf };
