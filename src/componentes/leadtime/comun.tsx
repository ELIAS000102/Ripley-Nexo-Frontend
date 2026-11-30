import type { DiaLt } from "@/lib/api/rutas";

/* Lo que comparten las piezas del apartado de lead time */

export const DIAS: DiaLt[] = ["L", "M", "W", "J", "V", "S", "D"];
export const NOMBRE_DIA: Record<DiaLt, string> = { L: "Lunes", M: "Martes", W: "Miércoles", J: "Jueves", V: "Viernes", S: "Sábado", D: "Domingo" };
export const CORTO_DIA: Record<DiaLt, string> = { L: "Lun", M: "Mar", W: "Mié", J: "Jue", V: "Vie", S: "Sáb", D: "Dom" };

/** Cómo llama cada país a la base: Regular en Perú, Valle en Chile */
export const baseDe = (pais: string) => (pais === "PE" ? "Regular" : "Valle");
export const esBase = (nombre?: string | null) => nombre === "Valle" || nombre === "Regular";

/** Corto, medio o largo, para el color del lead time */
export const tono = (n: number) => (n <= 2 ? "corto" : n <= 4 ? "medio" : "largo");
export const dias = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;

const SEM = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
/** "2026-11-30" → "lun 30 nov" (la fecha tal cual, sin pasarla a la hora local) */
export function fechaLt(iso?: string | null) {
  if (!iso) return "—";
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
  const f = new Date(a, m - 1, d);
  return `${SEM[f.getDay()]} ${d} ${MES[m - 1]}`;
}

/** El lead time en una pastilla del color de su largo */
export function Lt({ n }: { n: number }) {
  return <span className={`lt-chip-dias ${tono(n)}`}>{dias(n)}</span>;
}
