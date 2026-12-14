import type { FilaG12, ReporteG12 } from "@/lib/api/rutas";

/*
 * El consumo del Oracle de cada fecha contra el cupo de esa fecha (2026-12-14).
 * El BT Lima, y a veces la paquetería, no solo consumen la fecha que da la
 * simulación: también días más adelante, que llegan a su cupo o lo pasan sin
 * que se vea en la plantilla. Aquí se cruzan; el monitoreo (sonido y aviso)
 * sigue mirando solo la fecha de la simulación.
 */

/**
 * Los grupos de "Consumos del Oracle" (2026-12-14), en este orden: la paquetería
 * de los centralizados, la periferia (las dos zonas), el Big Ticket Lima (sus
 * sucursales), el Same Day y el EX (90 min). Cada uno junta las filas del DD Lima
 * cuyo nombre encaja y compara lo que suman sus sub-flujos con su cupo de cada
 * fecha. Una fila que no encaja va en un grupo suyo, después; un sub-flujo sin
 * fila, en "Sin fila del G12", sin cupo.
 */
export const GRUPOS_CONSUMO: { nombre: string; patron: RegExp }[] = [
  { nombre: "PQT", patron: /centralizado/i },
  { nombre: "PQT Periferia", patron: /periferia/i },
  { nombre: "BT Lima", patron: /big\s*ticket/i },
  { nombre: "Same Day", patron: /same\s*day|^sd_/i },
  { nombre: "EX", patron: /90\s*min|ex_tiendas/i },
];
/**
 * Los grupos de una fila del DD Lima: "Big Ticket Lima" → BT Lima, "SAME DAY" →
 * Same Day, "90 MIN" → EX. La de total de la paquetería ("Paquetería Lima
 * Total") suma los centralizados y la periferia: sus dos grupos. Ninguno si no
 * encaja (una cabecera, el TOTAL del cuadro).
 */
export function gruposConsumoDe(nombre: string): string[] {
  const g = GRUPOS_CONSUMO.find((x) => x.patron.test(nombre));
  if (g) return [g.nombre];
  return /paqueter[ií]a/i.test(nombre) ? ["PQT", "PQT Periferia"] : [];
}

/** Ir a "Consumos del Oracle" desde la plantilla (clic derecho): qué grupos desplegar. `n` cambia en cada ida */
export interface FocoConsumos {
  grupos: string[];
  n: number;
}

/** Desde este % una fecha se marca: «llegando a su capacidad» */
export const UMBRAL_ALTO = 90;

export type NivelCupo = "normal" | "alto" | "lleno";

export interface DiaCupo {
  fecha: string;
  unidades: number;
  /** null: la fila no trae el cupo de ese día (reporte de antes del 2026-12-14) */
  cupo: number | null;
  porcentaje: number | null;
  nivel: NivelCupo;
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
/** "16-dic" */
export const fechaCorta = (iso: string) => `${iso.slice(8, 10)}-${MESES[Number(iso.slice(5, 7)) - 1]}`;

export const normaSubFlujo = (t: string) => String(t ?? "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();

export function nivelDe(unidades: number, cupo: number | null): { porcentaje: number | null; nivel: NivelCupo } {
  if (cupo === null) return { porcentaje: null, nivel: "normal" };
  if (cupo <= 0) return { porcentaje: null, nivel: unidades > 0 ? "lleno" : "normal" };
  const porcentaje = Math.round((unidades / cupo) * 100);
  return { porcentaje, nivel: porcentaje >= 100 ? "lleno" : porcentaje >= UMBRAL_ALTO ? "alto" : "normal" };
}

/** Las unidades por fecha de unos SUB_FLUJO (sin mayúsculas ni espacios de más) */
export function unidadesPorFecha(r: ReporteG12, subFlujos: string[]): Map<string, number> {
  const suyos = new Set(subFlujos.map(normaSubFlujo));
  const porFecha = new Map<string, number>();
  for (const c of r.consumos ?? []) {
    if (!suyos.has(normaSubFlujo(c.subFlujo))) continue;
    porFecha.set(c.fecha, (porFecha.get(c.fecha) ?? 0) + Number(c.unidades || 0));
  }
  return porFecha;
}

/** Cada día del cupo de una fila de cupo a mano, con su consumo. Vacío si no es de cupo a mano o no hay Oracle */
export function diasDeFila(r: ReporteG12, f: FilaG12): DiaCupo[] {
  if (!f.cuposPorFecha || f.esTotal || !r.oracle) return [];
  const porFecha = unidadesPorFecha(r, f.subFlujosOracle ?? []);
  return Object.entries(f.cuposPorFecha)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([fecha, cupo]) => {
      const unidades = porFecha.get(fecha) ?? 0;
      return { fecha, unidades, cupo, ...nivelDe(unidades, cupo) };
    });
}

/** Las fechas después de la de la fila (o desde hoy, si no tiene) que llegan a su cupo o lo pasan */
export function fechasEnRiesgo(r: ReporteG12, filas: FilaG12[]): Array<DiaCupo & { fila: string }> {
  return filas.flatMap((f) =>
    diasDeFila(r, f)
      .filter((d) => (!f.fecha || d.fecha > f.fecha) && d.nivel !== "normal")
      .map((d) => ({ ...d, fila: f.nombre })),
  );
}

/** El texto del indicador: una línea por fecha */
export function textoRiesgo(dias: Array<DiaCupo & { fila: string }>, conFila: boolean): string {
  const lineas = dias.map(
    (d) =>
      `${conFila ? `${d.fila} · ` : ""}${fechaCorta(d.fecha)}: ${d.unidades.toLocaleString("es-PE")} de ${(d.cupo ?? 0).toLocaleString("es-PE")}${d.porcentaje === null ? " (sin cupo)" : ` (${d.porcentaje} %)`}`,
  );
  return ["Otras fechas que ya se están llenando:", ...lineas, "Más en Datos → Consumos del Oracle."].join("\n");
}

export const nivelMayor = (dias: DiaCupo[]): NivelCupo => (dias.some((d) => d.nivel === "lleno") ? "lleno" : dias.length ? "alto" : "normal");
