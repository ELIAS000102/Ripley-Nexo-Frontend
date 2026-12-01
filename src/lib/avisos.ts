import type { Aviso } from "@/lib/api/rutas";

/* Cómo se enseña un aviso, igual en la campana y en la página de Notificaciones */

export type TonoAviso = "mal" | "bien" | "primario";
export const tonoAviso = (a: Pick<Aviso, "tipo">): TonoAviso => (/detenida|fall/i.test(a.tipo) ? "mal" : /completada|probada/.test(a.tipo) ? "bien" : "primario");

const ETIQUETA: Record<string, string> = {
  rutina_detenida: "Rutina detenida",
  rutina_completada: "Rutina completada",
  rutina_probada: "Rutina probada",
};
/** "rutina_detenida" → "Rutina detenida"; uno que no se conoce, con la primera en mayúscula */
export const etiquetaAviso = (a: Pick<Aviso, "tipo">) => ETIQUETA[a.tipo] ?? (a.tipo.charAt(0).toUpperCase() + a.tipo.slice(1)).replace(/_/g, " ");

/** El id del elemento de un aviso o una versión en la página, para llevar a él desde la campana */
export const anclaAviso = (id: string) => `aviso-${id}`;
export const anclaNovedad = (version: string) => `v${version}`;
