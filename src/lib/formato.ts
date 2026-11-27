/** Números, textos y fechas como se leen en el panel (es-PE) */

export const nf = (n: number) => n.toLocaleString("es-PE");
export const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
export const DIAS_CORTOS = ["L", "M", "X", "J", "V", "S", "D"];

/** Fecha local → "2026-11-26" */
export const aIso = (f: Date) => `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
/** "2026-11-26" → fecha local a las 00:00 */
export const deIso = (t: string) => {
  const [a, m, d] = t.slice(0, 10).split("-").map(Number);
  return new Date(a, m - 1, d);
};
/** "2026-11-26" → "26-11-2026" (las agendas de Ripley) */
export const aFechaAgenda = (iso: string) => iso.slice(0, 10).split("-").reverse().join("-");
/** "26-11-2026" → "2026-11-26" */
export const deFechaAgenda = (t: string) => t.split("-").reverse().join("-");

export const hoy = () => {
  const f = new Date();
  f.setHours(0, 0, 0, 0);
  return f;
};
export const masDias = (f: Date, n: number) => {
  const x = new Date(f);
  x.setDate(x.getDate() + n);
  return x;
};

/** "Jue 26 nov 2026" */
export const fechaLarga = (f: Date) =>
  mayuscula(f.toLocaleDateString("es-PE", { weekday: "short", day: "numeric", month: "short", year: "numeric" }).replace(/\./g, ""));
/** "jue 26" */
export const fechaCorta = (f: Date) => f.toLocaleDateString("es-PE", { weekday: "short", day: "numeric" }).replace(".", "");
/** "Jueves 26 de noviembre" */
export const fechaDia = (f: Date) => mayuscula(f.toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long" }));

export function semanaIso(f: Date) {
  const d = new Date(Date.UTC(f.getFullYear(), f.getMonth(), f.getDate()));
  const dia = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dia);
  const inicio = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - inicio.getTime()) / 86400000 + 1) / 7);
}

/** "26/11/2026 08:31" */
export const fechaHora = (d: Date) =>
  `${d.toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" })} ${d.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false })}`;
export const hora = (d: Date) => d.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false });

/** "12 s", "4 min 12 s" */
export const duracion = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
};

/** El uso de un día: lleno desde el 100 %, alto desde el 80 % */
export const nivelUso = (pct: number) => (pct >= 100 ? "lleno" : pct >= 80 ? "alto" : "");

/** Un texto para comparar sin tildes ni mayúsculas */
export const limpiar = (t: string) => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
