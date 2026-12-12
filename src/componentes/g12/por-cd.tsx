"use client";

import { CajaCuadro, CajaResumen, Encabezado, totalDelCuadro, useAjusteG12, type EstadoPlantilla, type ParteCuadro } from "./plantilla";
import type { ClaveG12, FilaG12, ReporteG12, TotalG12 } from "@/lib/api/rutas";

/*
 * "Por CD" (2026-12-11): lo del CD Aldeas (Iskay), el de gran volumen, con lo
 * ya guardado (no pide nada a Ripley). En las cuatro columnas de la plantilla:
 * el BT Lima por sucursal y el DD provincia BT; el DD Courrier BT; el Site to
 * store GV (SG) Lima y el picking S/SG; el de Provincia y el resumen de
 * consumo. Lo de PQT (CD Villa
 * El Salvador) se quitó a pedido del usuario: ya está en la plantilla.
 *
 * Una fila es del CD Aldeas si sus simulaciones sacan el stock del 20096; si
 * todavía no tiene simulaciones (sin generar), por su nombre ("Big Ticket",
 * "BT. F.E. …").
 */

const ALDEAS = "20096";
const origenDe = (f?: FilaG12) => {
  const a = f?.detalle.simulaciones.find((s) => s.pedido?.almacen)?.pedido.almacen;
  return a ? String(a).trim() : null;
};
const deAldeas = (nombre: string, f?: FilaG12) => {
  const o = origenDe(f);
  return o ? o === ALDEAS : /big\s*ticket|^bt\b/i.test(nombre.trim());
};

/**
 * El Big Ticket Lima por sucursal (2026-12-11): la consulta del Oracle manda
 * cada una ("Big Ticket Lima 1401"…) y el backend las junta en la fila y da el
 * detalle en su fecha. El TOTAL es la fila Big Ticket Lima de la plantilla.
 * Sin carga del Oracle, la fila tal cual.
 *
 * La capacidad del BT entero se reparte (2026-12-12) entre las sucursales con
 * consumo, en proporción a lo que llevan: las que no consumen se quedan en 0.
 * Se reparte en enteros que suman la capacidad (el resto, a los decimales
 * más altos), así que su % sale parecido al del TOTAL.
 */
function repartir(total: number, pesos: number[]): number[] {
  const suma = pesos.reduce((t, p) => t + p, 0);
  if (suma <= 0 || total <= 0) return pesos.map(() => 0);
  const exactos = pesos.map((p) => (total * p) / suma);
  const partes = exactos.map(Math.floor);
  let falta = total - partes.reduce((t, p) => t + p, 0);
  for (const i of exactos.map((x, i) => i).sort((a, b) => exactos[b] - Math.floor(exactos[b]) - (exactos[a] - Math.floor(exactos[a])))) {
    if (falta <= 0) break;
    if (pesos[i] <= 0) continue;
    partes[i]++;
    falta--;
  }
  return partes;
}
const NOMBRES_SUCURSAL: Record<string, string> = { "14": "BT Lima", "18": "VEV Lima" };
const etiquetaSucursal = (subFlujo: string) => {
  const codigo = subFlujo.match(/(\d{4})\s*$/)?.[1];
  // El "Big Ticket Lima" de un Excel de carga con la consulta de antes del 2026-12-11: todo junto
  if (!codigo) return "Sin sucursal (Excel viejo)";
  return `${codigo} · ${NOMBRES_SUCURSAL[codigo.slice(0, 2)] ?? "Big Ticket"}`;
};
function porSucursal(f: FilaG12): FilaG12[] | null {
  if (!f.desgloseOracle?.length || f.esTotal) return null;
  const capacidad = Math.round(f.capacidad ?? 0);
  const conConsumo = f.desgloseOracle.filter((d) => d.unidades > 0).length;
  // Sin capacidad o sin consumo no hay qué repartir: la sucursal enseña "—"
  const sinReparto = capacidad <= 0 || !conConsumo;
  const partes = repartir(capacidad, f.desgloseOracle.map((d) => Math.max(0, d.unidades)));
  const aviso = sinReparto
    ? `La capacidad es la de ${f.nombre} entero: está en el TOTAL.`
    : `Su capacidad es su parte de las ${capacidad.toLocaleString("es-PE")} de ${f.nombre}, repartidas entre las ${conConsumo} sucursal(es) con consumo según lo que llevan.`;
  return f.desgloseOracle.map((d, i) => ({
    ...f,
    nombre: etiquetaSucursal(d.subFlujo),
    unidades: d.unidades,
    capacidad: sinReparto ? null : partes[i],
    porcentaje: sinReparto ? (capacidad > 0 ? Math.round((d.unidades / capacidad) * 100) : null) : partes[i] > 0 ? Math.round((d.unidades / partes[i]) * 100) : 0,
    detalle: { ...f.detalle, avisos: [aviso, ...f.detalle.avisos] },
  }));
}

const BT_LIMA: ParteCuadro = {
  marca: "dd_lima-aldeas",
  filtro: (n, f) => deAldeas(n, f),
  cambios: { titulo: "BT Lima", primera: "BT LIMA", total: true },
  desglosar: porSucursal,
};
const DD_BT: ParteCuadro = {
  marca: "dd_troncal-aldeas",
  filtro: (n, f) => deAldeas(n, f),
  cambios: { titulo: "DD provincia BT", primera: "DD Flota Exclusiva BT" },
};

interface Cuadro {
  titulo: string;
  clave: ClaveG12;
  parte?: ParteCuadro;
}
/** Una caja de "Por CD": un cuadro o su resumen de consumo */
type Caja = Cuadro | { titulo: string; resumen: true };

const BT_LIMA_DD: Cuadro = { titulo: "BT LIMA - DD", clave: "dd_lima", parte: BT_LIMA };
const DD_PROVINCIA_BT: Cuadro = { titulo: "DD PROVINCIA BT", clave: "dd_troncal", parte: DD_BT };
const DD_COURIER: Cuadro = { titulo: "DD COURRIER BT", clave: "dd_courier_bt" };
const SG_LIMA: Cuadro = { titulo: "SITE TO STORE GV (SG) - LIMA", clave: "sg_lima" };
const SG_PROVINCIA: Cuadro = { titulo: "SITE TO STORE GV (SG) - PROVINCIA", clave: "sg_provincia" };

/**
 * El resumen de consumo del CD Aldeas (2026-12-12), como el de la plantilla:
 * cada flujo suma los TOTALES que se ven en sus tablas. El picking S/SG no
 * entra: es el del CD para esos mismos flujos y los contaría dos veces.
 */
const FLUJOS: { nombre: string; partes: Cuadro[] }[] = [
  { nombre: "Despacho a domicilio", partes: [BT_LIMA_DD, DD_PROVINCIA_BT, DD_COURIER] },
  { nombre: "Site to store GV", partes: [SG_LIMA, SG_PROVINCIA] },
];
const sumar = (nombre: string, totales: (TotalG12 | null)[]) => {
  const con = totales.filter((t): t is TotalG12 => !!t);
  const unidades = con.some((t) => t.unidades !== null) ? con.reduce((x, t) => x + (t.unidades ?? 0), 0) : null;
  const capacidad = con.reduce((x, t) => x + t.capacidad, 0);
  return {
    nombre,
    unidades,
    capacidad,
    porcentaje: unidades === null || capacidad <= 0 ? null : Math.round((unidades / capacidad) * 100),
    // A alguna parte le faltan las unidades o no está generada: lo dice el asterisco, como en la plantilla
    incompleta: con.length < totales.length || con.some((t) => t.unidades === null),
  };
};
function resumenAldeas(r: ReporteG12): ReporteG12["resumen"] | undefined {
  if (!r.resumen) return undefined;
  const lineas = FLUJOS.map((l) => sumar(l.nombre, l.partes.map((c) => totalDelCuadro(r, c.clave, c.parte))));
  return { fecha: r.resumen.fecha, lineas, total: sumar("TOTAL", lineas) };
}

/**
 * En las cuatro columnas de la plantilla principal, del mismo ancho y tamaño;
 * con menos sitio pasan a dos, como allí. Repartidas para que acaben casi a la
 * par (2026-12-12): el DD Courrier BT (26 filas) solo, y lo corto debajo de lo
 * largo; las filas se engrosan lo poco que falte, como en la plantilla, y el
 * reporte cierra en una línea. En una fila sin fecha se lee "-", no OFF.
 */
const COLUMNAS: Caja[][] = [
  [BT_LIMA_DD, DD_PROVINCIA_BT],
  [DD_COURIER],
  [SG_LIMA, { titulo: "AGENDA DE PICKING S / SG", clave: "picking_aldeas" }],
  [SG_PROVINCIA, { titulo: "RESUMEN DE CONSUMO FLUJOS", resumen: true }],
];

export function PorCd({ e }: { e: EstadoPlantilla }) {
  const { marco, plantilla } = useAjusteG12([e.r, e.cargando], 4);
  return (
    <section className="bloque g12-hoja g12-entra">
      <div className="g12-marco" ref={marco}>
        <div className="g12-plantilla g12-por-cd" id="g12-por-cd" ref={plantilla}>
          <Encabezado e={e} que="REPORTE G12 POR CD" />
          <h2 className="g12-mitad-titulo">
            CD ALDEAS (ISKAY) <span>{ALDEAS}</span>
          </h2>
          {COLUMNAS.map((columna, k) => (
            <div className="g12-col" key={k}>
              {columna.map((c) => (
                <div className="g12-grupo" key={"resumen" in c ? "resumen" : (c.parte?.marca ?? c.clave)}>
                  <h3 className="g12-titulo">{c.titulo}</h3>
                  {"resumen" in c ? <CajaResumen e={e} resumen={resumenAldeas(e.r)} marca="resumen-aldeas" /> : <CajaCuadro clave={c.clave} e={e} parte={c.parte} sinFecha="-" />}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
