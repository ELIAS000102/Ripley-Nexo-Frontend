import { nf } from "@/lib/formato";

/* Lo que comparten las pestañas «Solicitudes» del ST, de los CDs y del G12 */

export const NOMBRE_RESULTADO: Record<string, string> = { ok: "Correcta", sin_datos: "Sin datos", sin_fecha: "Sin fecha", omitida: "Omitida", error: "Error" };
export const TONO_RESULTADO: Record<string, string> = { ok: "bien", sin_datos: "alerta", sin_fecha: "alerta", omitida: "neutra", error: "mal" };
/** Cómo quedó una actualización: nombre y tono */
export const NOMBRE_ESTADO_ACT: Record<string, [string, string]> = {
  en_curso: ["En curso", "primaria"],
  terminada: ["Terminada", "bien"],
  cancelada: ["Cancelada", "alerta"],
  abandonada: ["Interrumpida", "mal"],
  fallida: ["Falló", "mal"],
};

/** "08:31:05" */
export const horaLarga = (iso: string) => new Date(iso).toLocaleTimeString("es-PE", { hour12: false });

/** Una cifra que filtra la tabla al pulsarla (sin `estado`, solo informa) */
export function Kpi({
  valor,
  et,
  tono = "",
  estado,
  sub,
  titulo,
  filtro,
  onFiltro,
}: {
  valor: number;
  et: string;
  tono?: string;
  estado?: string;
  sub?: string;
  titulo?: string;
  filtro: string;
  onFiltro: (f: string) => void;
}) {
  return (
    <button
      type="button"
      className={`kpi g12-kpi-filtro${estado !== undefined && filtro === estado ? " activo" : ""}`}
      style={tono ? { ["--k" as string]: `var(--${tono})` } : undefined}
      disabled={estado === undefined}
      title={titulo}
      onClick={() => estado !== undefined && onFiltro(filtro === estado ? "" : estado)}
    >
      <span>{et}</span>
      <b>{nf(valor)}</b>
      {sub && <small>{sub}</small>}
    </button>
  );
}
