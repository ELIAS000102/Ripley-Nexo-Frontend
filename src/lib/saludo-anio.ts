import { useSyncExternalStore } from "react";
import type { Usuario } from "@/lib/api/sesion";
import type { Celebracion } from "@/lib/anio-nuevo";

/*
 * El saludo de Año Nuevo de cada persona. Desde las 00:00 del 1 de enero (la
 * hora de su equipo) la celebración le sale una sola vez: a la medianoche si
 * tiene Nexo abierto, o la primera vez que vuelva en enero. Después queda en
 * sus notificaciones para verla de nuevo.
 *
 * No depende de la apariencia elegida: quien vuelve cuando ya se puso la normal
 * también lo recibe. Lo visto se recuerda por persona, en este navegador.
 */

/** La primera vez que existió: antes no hay nada que guardar */
const PRIMER_ANIO = 2027;

/** `salio`: ya se le mostró sola. `leido`: ya la vio en sus notificaciones (o al salir) */
type Registro = { anio: number; salio: boolean; leido: boolean };
export type EstadoSaludo = "no" | "sin-leer" | "leido";

const clave = (id: string) => `ripley-track:saludo-anio:${id}`;
const oyentes = new Set<() => void>();
/** Sin almacenamiento (modo privado), dura lo que la página */
const enMemoria = new Map<string, Registro>();

const esteAnio = () => new Date().getFullYear();
const esEnero = () => new Date().getMonth() === 0;

function leer(id: string): Registro {
  const vacio = { anio: esteAnio(), salio: false, leido: false };
  try {
    const guardado = JSON.parse(localStorage.getItem(clave(id)) ?? "null") as Registro | null;
    if (guardado?.anio === vacio.anio) return guardado;
  } catch {
    /* se mira en memoria */
  }
  const recordado = enMemoria.get(id);
  return recordado?.anio === vacio.anio ? recordado : vacio;
}

function anotar(id: string, cambio: Partial<Registro>) {
  const nuevo = { ...leer(id), ...cambio };
  enMemoria.set(id, nuevo);
  try {
    localStorage.setItem(clave(id), JSON.stringify(nuevo));
  } catch {
    /* queda en memoria */
  }
  avisarSaludo();
}

/** Que la campana y la página lo vuelvan a mirar (también al pasar la medianoche) */
export const avisarSaludo = () => oyentes.forEach((o) => o());

/** ¿Falta celebrarlo con esta persona? */
export const faltaSaludar = (id: string) => esteAnio() >= PRIMER_ANIO && esEnero() && !leer(id).salio;
export const marcarSaludado = (id: string) => anotar(id, { salio: true, leido: true });
export function marcarSaludoLeido(id: string | undefined) {
  if (id && estadoSaludo(id) === "sin-leer") anotar(id, { leido: true });
}

function estadoSaludo(id: string | undefined): EstadoSaludo {
  if (!id || esteAnio() < PRIMER_ANIO) return "no";
  const { salio, leido } = leer(id);
  // En enero lo tiene todo el mundo; después, solo quien lo recibió
  if (!esEnero() && !salio && !leido) return "no";
  return leido ? "leido" : "sin-leer";
}

/** Si la persona tiene el saludo de este año en sus notificaciones */
export function useSaludoAnio(id: string | undefined): EstadoSaludo {
  return useSyncExternalStore(
    (oyente) => {
      oyentes.add(oyente);
      addEventListener("storage", oyente);
      return () => {
        oyentes.delete(oyente);
        removeEventListener("storage", oyente);
      };
    },
    () => estadoSaludo(id),
    () => "no",
  );
}

/** En la campana solo durante enero; en la página se queda todo el año */
export const saludoEnCampana = () => esEnero();
export const fechaSaludo = () => `${esteAnio()}-01-01`;

/** El mensaje, con su nombre si lo tiene puesto */
export function saludoPara(usuario: Usuario): Celebracion {
  const nombre = usuario.nombre?.trim();
  const anio = esteAnio();
  return {
    anio,
    titulo: nombre ? `¡Feliz ${anio}, ${nombre}!` : `¡Feliz ${anio}!`,
    texto: "Que este año te traiga salud, buenas noticias y agendas sin sobresaltos. Gracias por ser parte de Nexo.",
  };
}
