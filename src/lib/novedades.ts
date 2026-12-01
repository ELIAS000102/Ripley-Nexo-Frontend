"use client";

import { useSyncExternalStore } from "react";

/*
 * Las novedades de Nexo: lo que se va mejorando, para que todos se enteren.
 *
 * Es la única fuente de la versión del panel: la de arriba es la actual, la
 * que enseñan Ajustes y la página de Notificaciones. Al publicar una mejora se
 * añade una entrada arriba con una versión nueva:
 * - mayor (2.0.0): un cambio grande en la forma de trabajar;
 * - menor (1.4.0): un apartado o una función nueva;
 * - parche (1.3.1): arreglos y retoques.
 * Cada persona ve la campana encendida hasta que mira la novedad.
 */

export type TipoCambio = "nuevo" | "mejora" | "arreglo";
export interface Novedad {
  version: string;
  /** YYYY-MM-DD */
  fecha: string;
  titulo: string;
  resumen?: string;
  cambios: { tipo: TipoCambio; texto: string }[];
}

export const NOVEDADES: Novedad[] = [
  {
    version: "1.3.0",
    fecha: "2026-12-01",
    titulo: "Notificaciones y avisos del monitoreo en todo Nexo",
    resumen: "Las alertas de capacidad del G12 te encuentran estés donde estés, y la campana tiene su propia página.",
    cambios: [
      { tipo: "nuevo", texto: "Página de Notificaciones: tus avisos completos y las novedades de cada versión. Se abre desde la campana con «Ver todo» o pulsando un aviso." },
      { tipo: "nuevo", texto: "Las alertas de DD Lima se ven en cualquier apartado: un aviso fijo en la barra de arriba y una marca en «G12» del menú, con «Enterado» para dejar de insistir." },
      { tipo: "nuevo", texto: "Si estás en otra pestaña o en otro programa, la pestaña de Nexo cambia de título e icono y sale un aviso de Windows con «Ver G12» y «Enterado»." },
      { tipo: "nuevo", texto: "Ajustes › Avisos del monitoreo: avisos de Windows, sonido y cada cuánto recordar una alerta. También enseña la versión de Nexo." },
      { tipo: "mejora", texto: "El Excel de carga consulta el G12 cada 15 minutos aunque no haya alerta, y cada 2 mientras vigila. Los totales (PQT Lima total) ya no alertan." },
      { tipo: "mejora", texto: "El chat con Nora queda solo para conversar: los avisos salen de su lista." },
    ],
  },
  {
    version: "1.2.0",
    fecha: "2026-11-30",
    titulo: "Simulación, Lead time y Atajos",
    cambios: [
      { tipo: "nuevo", texto: "Simulación: cuándo llegaría un pedido, con las fechas agrupadas por tipo de servicio y el recorrido del paquete hasta el destino." },
      { tipo: "nuevo", texto: "Lead time: los grupos del país con sus matrices y mallas, y el lead time de todo el grupo para una fecha de venta." },
      { tipo: "nuevo", texto: "Atajos: consultas guardadas (como «BT LIMA» con sus OPL y zonas) que se ejecutan en un clic." },
    ],
  },
  {
    version: "1.1.0",
    fecha: "2026-11-30",
    titulo: "Monitoreo de capacidad del G12",
    cambios: [
      { tipo: "nuevo", texto: "El G12 vigila la capacidad de Despacho a domicilio Lima: avisa al 90 % y pide los datos al Excel de carga cada 2 minutos." },
      { tipo: "mejora", texto: "«Copiar como imagen» sale cuadrado y con las fuentes de Nexo en los reportes de CDs, G12 y solicitudes." },
    ],
  },
  {
    version: "1.0.0",
    fecha: "2026-11-27",
    titulo: "Primera versión de Nexo",
    cambios: [
      { tipo: "nuevo", texto: "Capacidades de picking, despacho, recepción y transferencia por tienda." },
      { tipo: "nuevo", texto: "Reportes de centros de distribución y G12." },
      { tipo: "nuevo", texto: "Configuración de servicios por OPL, activación masiva y transferencias." },
      { tipo: "nuevo", texto: "Chat con Nora, que consulta y, con tu permiso, cambia capacidades." },
    ],
  },
];

export const VERSION = NOVEDADES[0].version;

/* ───────── Hasta qué versión las ha visto esta persona (en este navegador) ───────── */

const VISTA = "ripley-track:novedades-vista";
const CAMBIO = "ripley-track:novedades-cambio";

function suscribir(fn: () => void) {
  addEventListener("storage", fn);
  addEventListener(CAMBIO, fn);
  return () => {
    removeEventListener("storage", fn);
    removeEventListener(CAMBIO, fn);
  };
}
const leerVista = () => (typeof localStorage === "undefined" ? null : localStorage.getItem(VISTA));

/** "1.10.0" > "1.9.2" */
export function versionMayor(a: string, b: string) {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/**
 * Las novedades que esta persona aún no ha visto. Quien nunca miró ninguna
 * solo tiene pendiente la última: no se le enciende la campana con el historial.
 */
export function useNovedadesSinVer(): Novedad[] {
  const vista = useSyncExternalStore(suscribir, leerVista, () => VERSION);
  if (!vista) return NOVEDADES.slice(0, 1);
  return NOVEDADES.filter((n) => versionMayor(n.version, vista));
}

export function marcarNovedadesVistas() {
  if (leerVista() === VERSION) return;
  localStorage.setItem(VISTA, VERSION);
  dispatchEvent(new Event(CAMBIO));
}

const formatoFecha = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/** "1 de diciembre de 2026" */
export const fechaNovedad = (iso: string) => formatoFecha.format(new Date(`${iso}T00:00:00Z`));
