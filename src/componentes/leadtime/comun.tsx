import type { DiaLt, EtapaLt, TiendaLt } from "@/lib/api/rutas";

/* Lo que comparten las piezas del apartado de lead time */

export const DIAS: DiaLt[] = ["L", "M", "W", "J", "V", "S", "D"];
export const NOMBRE_DIA: Record<DiaLt, string> = { L: "Lunes", M: "Martes", W: "Miércoles", J: "Jueves", V: "Viernes", S: "Sábado", D: "Domingo" };
export const CORTO_DIA: Record<DiaLt, string> = { L: "Lun", M: "Mar", W: "Mié", J: "Jue", V: "Vie", S: "Sáb", D: "Dom" };

/** Cómo llama cada país a la base: Regular en Perú, Valle en Chile */
export const baseDe = (pais: string) => (pais === "PE" ? "Regular" : "Valle");
export const esBase = (nombre?: string | null) => nombre === "Valle" || nombre === "Regular";

/* ───────── Las etapas de una matriz ───────── */

/** Cómo se llama cada etapa: su nombre y lo que pasa ese día */
export const ETAPA: Record<EtapaLt, { nombre: string; verbo: string }> = {
  venta: { nombre: "Venta", verbo: "Vende" },
  picking: { nombre: "Picking", verbo: "Picking" },
  transferencia: { nombre: "Transferencia", verbo: "Transfiere" },
  recepcion: { nombre: "Recepción", verbo: "Recepciona" },
  despacho: { nombre: "Despacho", verbo: "Despacha" },
  otro: { nombre: "Otro", verbo: "Otro" },
};
export const TIPOS_ETAPA = Object.keys(ETAPA) as EtapaLt[];

/** La de siempre: transferencia (el día de venta), un bloque que no cuenta y recepción */
export const ESTRUCTURA_ANTIGUA: EtapaLt[] = ["transferencia", "otro", "recepcion"];
export const esAntigua = (e: EtapaLt[]) => e.join() === ESTRUCTURA_ANTIGUA.join();

/** Las que se eligen de un clic; cualquier otra se arma a medida */
export const ESTRUCTURAS: { clave: string; etapas: EtapaLt[] | null; titulo: string; detalle: string }[] = [
  { clave: "antigua", etapas: null, titulo: "La de siempre", detalle: "Transferencia (día de venta), intermedio que no cuenta y recepción." },
  { clave: "ptr", etapas: ["picking", "transferencia", "recepcion"], titulo: "Picking – Transferencia – Recepción", detalle: "Como la matriz ST de Chile." },
  { clave: "ptrd", etapas: ["picking", "transferencia", "recepcion", "despacho"], titulo: "Picking – Transferencia – Recepción – Despacho", detalle: "El despacho sale de su bloque, no del desfase." },
  { clave: "vpd", etapas: ["venta", "picking", "despacho"], titulo: "Venta – Picking – Despacho", detalle: "Sin transferencia: el reporte ST no la cruza." },
];

/** «Picking → Transferencia → Recepción», o la de siempre */
export const textoEstructura = (e?: EtapaLt[] | null) => (e?.length ? e.map((x) => ETAPA[x].nombre).join(" → ") : "Transferencia → intermedio → recepción");

/** Los bloques de una tienda, uno por etapa: los tres de siempre o sus `celdas` */
export const bloquesDe = (t: TiendaLt) => t.celdas ?? [t.transferencia, t.intermedio, t.recepcion];

/**
 * La clase de color de un bloque. La de siempre conserva los suyos (naranja,
 * gris y verde, como su plantilla); las demás, el de cada etapa, como en el
 * Excel.
 */
const CLASE_ANTIGUA: Partial<Record<EtapaLt, string>> = { transferencia: "lt-t", otro: "lt-i", recepcion: "lt-r" };
export const claseEtapa = (etapa: EtapaLt, antigua: boolean) => (antigua ? (CLASE_ANTIGUA[etapa] ?? "lt-i") : `lt-e lt-e-${etapa}`);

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
