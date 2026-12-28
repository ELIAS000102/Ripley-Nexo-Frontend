/**
 * La fecha de hoy, la de la simulación (DD/MM/YYYY) y «hace 5 minutos». Las
 * demás conversiones (agendas, textos largos) están en lib/formato.ts.
 */

/** Hoy en la zona del navegador, como YYYY-MM-DD */
export function hoyIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** "2026-09-14" → "14/09/2026" (simulación) */
export function aFechaSimulacion(iso: string) {
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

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
