"use client";

import { CajaCuadro, Encabezado, useAjusteG12, type EstadoPlantilla, type ParteCuadro } from "./plantilla";
import type { ClaveG12, FilaG12 } from "@/lib/api/rutas";

/*
 * "Por CD" (2026-12-11): lo del CD Aldeas (Iskay), el de gran volumen, con lo
 * ya guardado (no pide nada a Ripley). En dos columnas: el BT Lima por
 * sucursal y el DD Courrier BT; el DD provincia BT y el Site to store GV (SG),
 * Lima y luego Provincia. Lo de PQT (CD Villa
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

/**
 * En dos columnas que acaban a la par (2026-12-12): con el DD Courrier BT (26
 * filas) los tres DD juntos hacían una columna mucho más larga y la otra
 * estiraba sus filas. A la izquierda el BT Lima y el courier; a la derecha el
 * DD provincia BT y la Site to store GV. Las filas no se engrosan.
 */
const COLUMNAS: [Cuadro[], Cuadro[]] = [
  [
    { titulo: "BT LIMA - DD", clave: "dd_lima", parte: BT_LIMA },
    { titulo: "DD COURRIER BT", clave: "dd_courier_bt" },
  ],
  [
    { titulo: "DD PROVINCIA BT", clave: "dd_troncal", parte: DD_BT },
    { titulo: "SITE TO STORE GV (SG) - LIMA", clave: "sg_lima" },
    { titulo: "SITE TO STORE GV (SG) - PROVINCIA", clave: "sg_provincia" },
  ],
];

export function PorCd({ e }: { e: EstadoPlantilla }) {
  const { marco, plantilla } = useAjusteG12([e.r, e.cargando], 2, false);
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
                <div className="g12-grupo" key={c.parte?.marca ?? c.clave}>
                  <h3 className="g12-titulo">{c.titulo}</h3>
                  <CajaCuadro clave={c.clave} e={e} parte={c.parte} />
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
