"use client";

import { CajaCuadro, Encabezado, useAjusteG12, type EstadoPlantilla, type ParteCuadro } from "./plantilla";
import type { ClaveG12, FilaG12 } from "@/lib/api/rutas";

/*
 * "Por CD" (2026-12-11): lo del CD Aldeas (Iskay), el de gran volumen, con lo
 * ya guardado (no pide nada a Ripley). En dos columnas: a la izquierda el
 * despacho a domicilio (BT Lima por sucursal, DD provincia BT y DD Courrier BT), a la
 * derecha el Site to store GV (SG), Lima y luego Provincia. Lo de PQT (CD Villa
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
 * detalle en su fecha. La capacidad es la del BT entero, así que la sucursal
 * enseña "—" y su % es lo que se lleva de esa capacidad; el TOTAL es la fila
 * Big Ticket Lima de la plantilla. Sin carga del Oracle, la fila tal cual.
 */
const NOMBRES_SUCURSAL: Record<string, string> = { "14": "BT Lima", "18": "VEV Lima" };
const etiquetaSucursal = (subFlujo: string) => {
  const codigo = subFlujo.match(/(\d{4})\s*$/)?.[1];
  // El "Big Ticket Lima" de un Excel de carga con la consulta de antes del 2026-12-11: todo junto
  if (!codigo) return "Sin sucursal (Excel viejo)";
  return `${codigo} · ${NOMBRES_SUCURSAL[codigo.slice(0, 2)] ?? "Big Ticket"}`;
};
function porSucursal(f: FilaG12): FilaG12[] | null {
  if (!f.desgloseOracle?.length || f.esTotal) return null;
  const capacidad = f.capacidad ?? 0;
  return f.desgloseOracle.map((d) => ({
    ...f,
    nombre: etiquetaSucursal(d.subFlujo),
    unidades: d.unidades,
    capacidad: null,
    porcentaje: capacidad > 0 ? Math.round((d.unidades / capacidad) * 100) : null,
    detalle: { ...f.detalle, avisos: [`La capacidad es la de ${f.nombre} entero: está en el TOTAL.`, ...f.detalle.avisos] },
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

/** En dos columnas, como la imagen del usuario: despacho a domicilio a la izquierda, site to store a la derecha */
const COLUMNAS: [Cuadro[], Cuadro[]] = [
  [
    { titulo: "BT LIMA - DD", clave: "dd_lima", parte: BT_LIMA },
    { titulo: "DD PROVINCIA BT", clave: "dd_troncal", parte: DD_BT },
    { titulo: "DD COURRIER BT", clave: "dd_courier_bt" },
  ],
  [
    { titulo: "SITE TO STORE GV (SG) - LIMA", clave: "sg_lima" },
    { titulo: "SITE TO STORE GV (SG) - PROVINCIA", clave: "sg_provincia" },
  ],
];

export function PorCd({ e }: { e: EstadoPlantilla }) {
  const { marco, plantilla } = useAjusteG12([e.r, e.cargando], 2);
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
