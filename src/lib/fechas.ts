/**
 * El backend usa varios formatos de fecha según la ruta (docs/apis-backend.md):
 * DD-MM-YYYY en las agendas, YYYY-MM-DD en el reporte de CDs, DD/MM/YYYY en la
 * simulación e ISO completo al guardar un día de picking. Aquí se convierte
 * desde el YYYY-MM-DD de un <input type="date">.
 */

/** Hoy en la zona del navegador, como YYYY-MM-DD */
export function hoyIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "2026-09-14" → "14-09-2026" (agendas) */
export function aFechaAgenda(iso: string) {
  const [a, m, d] = iso.split("-");
  return `${d}-${m}-${a}`;
}

/** "2026-09-14" → "14/09/2026" (simulación) */
export function aFechaSimulacion(iso: string) {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

/** Solo YYYY-MM-DD de un ISO completo: Ripley devuelve los días a las 00:00Z */
export function soloFecha(isoCompleto: string) {
  return isoCompleto.slice(0, 10);
}

const formatoDia = new Intl.DateTimeFormat("es-PE", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
const formatoSemana = new Intl.DateTimeFormat("es-PE", { weekday: "short", timeZone: "UTC" });
const formatoLargo = new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** "lun 14 sept" */
export const diaCorto = (isoCompleto: string) => formatoDia.format(new Date(isoCompleto));
/** "lun" */
export const diaSemana = (isoCompleto: string) => formatoSemana.format(new Date(isoCompleto)).replace(".", "");
/** "lunes, 14 de septiembre de 2026" */
export const diaLargo = (isoCompleto: string) => formatoLargo.format(new Date(isoCompleto));
/** Número del día del mes */
export const numeroDia = (isoCompleto: string) => new Date(isoCompleto).getUTCDate();

const formatoHace = new Intl.RelativeTimeFormat("es", { numeric: "auto" });

/** "hace 5 minutos", "ayer" */
export function hace(iso: string) {
  const segundos = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  const tramos: [Intl.RelativeTimeFormatUnit, number][] = [
    ["year", 31536000],
    ["month", 2592000],
    ["day", 86400],
    ["hour", 3600],
    ["minute", 60],
  ];
  for (const [unidad, s] of tramos) {
    if (Math.abs(segundos) >= s) return formatoHace.format(Math.round(segundos / s), unidad);
  }
  return "ahora mismo";
}

export const cifra = (n: number) => n.toLocaleString("es-PE");
