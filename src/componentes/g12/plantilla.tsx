"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icono } from "../icono";
import { Flotante, navegarConFlechas } from "../flotante";
import { BotonImagen } from "../boton-imagen";
import { TrazaEntrega } from "./traza";
import type { ClaveG12, ComponenteG12, FilaG12, ReporteG12, SimulacionG12, TotalG12 } from "@/lib/api/rutas";
import { fechaHora, nf } from "@/lib/formato";
import { pngDe } from "@/lib/imagen";
import { diasDeFila, fechaCorta, fechasEnRiesgo, gruposConsumoDe, nivelMayor, textoRiesgo, UMBRAL_ALTO } from "./consumo-fechas";

const UMBRAL_ALTO_TXT = `${UMBRAL_ALTO} %`;

/* ───────── La plantilla, columna a columna (la del Excel) ───────── */
export type Col = "lt" | "flujo" | "fecha" | "u" | "c" | "p";
export interface CuadroLayout {
  clave: ClaveG12;
  titulo: string;
  color?: string;
  arriba?: string[];
  primera: string;
  cols: Col[];
  etFecha?: string;
  total?: boolean;
  sinFecha: string;
  /** Lo que se lee en una fila apagada; sin él, "APAGADO" */
  apagado?: string;
  sinLt?: string;
}
interface GrupoLayout {
  titulo: string;
  color?: string;
  grupo?: string;
  cuadros?: CuadroLayout[];
  resumen?: boolean;
}

export const LAYOUT_G12: GrupoLayout[][] = [
  [
    {
      titulo: "DESPACHO A DOMICILIO LIMA - DD",
      color: "naranja",
      cuadros: [
        { clave: "dd_lima", titulo: "Despacho domicilio", arriba: ["Sucursal", "Primera Fecha Despacho Disponible"], primera: "DESPACHO DOMICILIO", cols: ["lt", "fecha", "u", "c", "p"], sinFecha: "OFF", sinLt: "Inactivo" },
        { clave: "sfs", titulo: "Ship from store", primera: "SHIP FROM STORE", cols: ["lt", "fecha", "u", "c", "p"], total: true, sinFecha: "OFF", sinLt: "OFF" },
        { clave: "store_to_store", titulo: "Store to store", primera: "STORE TO STORE", cols: ["fecha", "u", "c", "p"], etFecha: "F. Picking", total: true, sinFecha: "APAGADO" },
      ],
    },
  ],
  [
    {
      titulo: "PICKUP IN STORE - DESPACHO",
      color: "azul",
      grupo: "pickup",
      cuadros: [
        { clave: "pickup_lima", titulo: "Pickup in store - Lima", arriba: ["PICKUP IN STORE - LIMA"], primera: "TIENDAS", cols: ["flujo", "fecha", "u", "c", "p"], total: true, sinFecha: "OFF" },
        { clave: "pickup_provincia", titulo: "Pickup in store - Provincia", arriba: ["PICKUP IN STORE - PROVINCIA"], primera: "TIENDAS", cols: ["flujo", "fecha", "u", "c", "p"], total: true, sinFecha: "OFF" },
      ],
    },
  ],
  [
    {
      titulo: "SITE TO STORE - RECEPCIÓN",
      color: "morado",
      grupo: "sts",
      cuadros: [
        { clave: "sts_lima", titulo: "Site to store - Lima", arriba: ["SITE TO STORE - LIMA"], primera: "TIENDAS", cols: ["flujo", "fecha", "u", "c", "p"], total: true, sinFecha: "OFF" },
        { clave: "sts_provincia", titulo: "Site to store - Provincia", arriba: ["SITE TO STORE - PROVINCIA"], primera: "TIENDAS", cols: ["flujo", "fecha", "u", "c", "p"], total: true, sinFecha: "OFF" },
      ],
    },
  ],
  [
    {
      titulo: "DOMICILIO PROVINCIA TRONCAL - DD",
      color: "rojo",
      cuadros: [{ clave: "dd_troncal", titulo: "DD Flota exclusiva", arriba: ["Sucursal", "Primera Fecha Despacho Disponible"], primera: "DD Flota Exclusiva", cols: ["fecha", "u", "c", "p"], total: true, sinFecha: "OFF" }],
    },
    {
      titulo: "AGENDA DE PICKING RC / SE",
      cuadros: [
        { clave: "retiro_cercano", titulo: "Retiro cercano CD", color: "celeste", arriba: ["RETIRO CERCANO CD"], primera: "BODEGA", cols: ["fecha", "u", "c", "p"], sinFecha: "OFF" },
        { clave: "se_express", titulo: "Site to store express", color: "morado", arriba: ["SITE TO STORE EXPRESS"], primera: "TIENDA", cols: ["fecha", "u", "c", "p"], sinFecha: "OFF" },
      ],
    },
    { titulo: "RESUMEN DE CONSUMO FLUJOS", resumen: true },
  ],
];

export const ORDEN_G12 = LAYOUT_G12.flat().flatMap((g) => (g.cuadros ?? []).map((c) => c.clave));

/**
 * Los cuadros que no están en la plantilla: solo salen en "Por CD". Se
 * configuran en su apartado: "Site to store GV (SG)" y "DD Courrier BT".
 */
export const CUADROS_FUERA_DE_PLANTILLA: CuadroLayout[] = [
  { clave: "sg_lima", titulo: "Site to store GV (SG) - Lima", color: "morado", arriba: ["SITE TO STORE GV (SG) - LIMA"], primera: "TIENDAS", cols: ["flujo", "fecha", "u", "c", "p"], total: true, sinFecha: "OFF" },
  { clave: "picking_aldeas", titulo: "Picking CD Aldeas", color: "celeste", arriba: ["PICKING CD ALDEAS"], primera: "JORNADA", cols: ["fecha", "u", "c", "p"], total: true, sinFecha: "OFF" },
  { clave: "dd_courier_bt", titulo: "DD Courrier BT", color: "rojo", arriba: ["Sucursal", "Primera Fecha Despacho Disponible"], primera: "DD Courrier BT", cols: ["fecha", "u", "c", "p"], total: true, sinFecha: "OFF" },
  { clave: "sg_provincia", titulo: "Site to store GV (SG) - Provincia", color: "morado", arriba: ["SITE TO STORE GV (SG) - PROVINCIA"], primera: "TIENDAS", cols: ["flujo", "fecha", "u", "c", "p"], total: true, sinFecha: "OFF" },
];
/** Todas las tablas que genera el backend, en orden: las de la plantilla y las de "Por CD" */
export const CLAVES_G12: ClaveG12[] = [...ORDEN_G12, ...CUADROS_FUERA_DE_PLANTILLA.map((c) => c.clave)];
const NOMBRE_COL: Record<Col, string> = { lt: "Lead Time", fecha: "Fecha", flujo: "FLUJO", u: "Unidad", c: "Capacidad", p: "%" };
const ANCHO_COL: Record<Col, number> = { lt: 11, flujo: 10, fecha: 14, u: 12, c: 16, p: 10 };
const MESES = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Set", "Oct", "Nov", "Dic"];

export function cuadroG12(clave: string) {
  for (const g of LAYOUT_G12.flat()) {
    const c = g.cuadros?.find((x) => x.clave === clave);
    if (c) return { cuadro: c, color: c.color ?? g.color ?? "azul", grupo: g };
  }
  const fuera = CUADROS_FUERA_DE_PLANTILLA.find((x) => x.clave === clave);
  return fuera ? { cuadro: fuera, color: fuera.color ?? "azul", grupo: { titulo: fuera.titulo, color: fuera.color } as GrupoLayout } : null;
}
/**
 * La tabla de un cuadro. En el reporte ligero (el que pide el panel) viene
 * dentro de cada cuadro guardado y `componentes` llega vacío.
 */
export const componenteDe = (r: ReporteG12, clave: string): ComponenteG12 | undefined =>
  r.cuadros.find((c) => c.clave === clave)?.componente ?? r.componentes?.find((c) => c.clave === clave);

export const tituloG12 =(clave: string) => (clave === "solicitudes" ? "Solicitudes" : (cuadroG12(clave)?.cuadro.titulo ?? clave));

/** "2026-11-11" → "11-Nov", como el Excel */
export const fechaG12 = (iso: string | null | undefined) => {
  if (!iso) return "";
  const [, m, d] = iso.slice(0, 10).split("-");
  return `${Number(d)}-${MESES[Number(m) - 1]}`;
};

/* ───────── Celdas ───────── */
export const Barra = ({ texto, pct, clase = "" }: { texto: string; pct: number | null | undefined; clase?: string }) => (
  <td className={`g12-barra ${clase}`} style={{ ["--p" as string]: `${Math.max(0, Math.min(100, pct ?? 0))}%` }}>
    {texto}
  </td>
);
export const Numero = ({ n, porque }: { n: number | null | undefined; porque: string }) =>
  n === null || n === undefined ? (
    <span className="g12-falta" title={porque}>
      —
    </span>
  ) : (
    <>{nf(n)}</>
  );
export const Pct = ({ p }: { p: number | null | undefined }) => (p === null || p === undefined ? <td className="g12-num g12-pct">—</td> : <Barra texto={`${p}%`} pct={p} clase="g12-num g12-pct" />);

const NIVEL_TITULO: Record<string, string> = { vigilancia: "En vigilancia", critico: "Crítico", lleno: "Lleno" };
/** La marca del monitoreo en el % de un módulo con alerta abierta (no sale en las imágenes) */
const PctVigilado = ({ p, nivel }: { p: number | null | undefined; nivel: string }) => (
  <td className="g12-num g12-pct g12-barra g12-vigilado" style={{ ["--p" as string]: `${Math.max(0, Math.min(100, p ?? 0))}%` }}>
    <i className={`g12-vigia-fila ${nivel}`} title={`${NIVEL_TITULO[nivel] ?? nivel}: el monitoreo de capacidad lo está midiendo`} />
    {p === null || p === undefined ? "—" : `${p}%`}
  </td>
);

/** El nivel de cada módulo de DD Lima con una alerta abierta del monitoreo */
function nivelesVigilados(r: ReporteG12): Map<string, string> {
  return new Map((r.monitoreo?.alertas ?? []).filter((a) => !a.cerradaEn).map((a) => [a.fila, a.nivel]));
}

function CeldasFila({ cuadro, f, nivel }: { cuadro: CuadroLayout; f: FilaG12; nivel?: string }) {
  return (
    <>
      {cuadro.cols.map((col) => {
        if (col === "lt") return f.leadTime ? <td key={col}>{f.leadTime.etiqueta}</td> : <td key={col} className="g12-apagada">{f.estado === "sin_configurar" ? "—" : (cuadro.sinLt ?? "")}</td>;
        if (col === "flujo")
          return (
            <td key={col}>
              <span className="g12-flujo">{f.flujo ?? ""}</span>
            </td>
          );
        if (col === "fecha") {
          if (f.fecha) return <Barra key={col} texto={fechaG12(f.fecha)} pct={(f.leadTime?.dias ?? 0) * 10} />;
          if (f.estado === "sin_configurar") return <td key={col} className="g12-apagada" title="Esta fila no tiene ítems">—</td>;
          if (f.estado === "error")
            return (
              <td key={col} className="g12-error" title={f.detalle.avisos[0] ?? "Abre la fila para ver el error"}>
                ERROR
              </td>
            );
          return <td key={col} className="g12-apagada">{f.estado === "apagado" ? (cuadro.apagado ?? "APAGADO") : cuadro.sinFecha}</td>;
        }
        if (col === "u")
          return (
            <td key={col} className="g12-num">
              <Numero n={f.unidades} porque="Sin dato: las unidades de este cuadro salen del Oracle interno." />
            </td>
          );
        if (col === "c")
          return (
            <td key={col} className="g12-num">
              <Numero n={f.capacidad} porque={f.detalle.avisos[0] ?? "Sin capacidad: abre la fila para ver por qué"} />
            </td>
          );
        return nivel ? <PctVigilado key={col} p={f.porcentaje} nivel={nivel} /> : <Pct key={col} p={f.porcentaje} />;
      })}
    </>
  );
}

/** La esquina de una fila de DD Lima con otra fecha, después de la suya, que ya llega a su cupo (2026-12-14) */
function MarcaFechas({ r, filas, conFila = false }: { r: ReporteG12; filas: FilaG12[]; conFila?: boolean }) {
  const dias = fechasEnRiesgo(r, filas);
  if (!dias.length) return null;
  return <i className={`g12-futuro ${nivelMayor(dias)}`} title={textoRiesgo(dias, conFila)} aria-label={`${dias.length} fecha(s) más adelante llegando a su cupo`} />;
}

export function FilaTotal({ cols, etiqueta, t, marca }: { cols: Col[]; etiqueta: string; t: TotalG12; marca?: React.ReactNode }) {
  const antes = cols.filter((c) => c !== "u" && c !== "c" && c !== "p").length;
  return (
    <tr className="g12-total">
      <td colSpan={antes + 1}>
        {etiqueta}
        {marca}
      </td>
      <td className="g12-num">
        <Numero n={t.unidades} porque="Sin unidades todavía" />
      </td>
      <td className="g12-num">{nf(t.capacidad)}</td>
      <Pct p={t.porcentaje} />
    </tr>
  );
}

export const Colgroup = ({ cols }: { cols: Col[] }) => (
  <colgroup>
    <col />
    {cols.map((c, k) => (
      <col key={k} style={{ width: `${ANCHO_COL[c]}%` }} />
    ))}
  </colgroup>
);

/* ───────── Contexto de la plantilla ───────── */
export interface EstadoPlantilla {
  r: ReporteG12;
  pais: string;
  /** El cuadro que se está generando ahora */
  cargando: Set<string>;
  /** Los que acaban de llegar (destellan con su color) */
  recien: Set<string>;
  ocupado: boolean;
  onRecargar: (clave: ClaveG12) => void;
  onFila: (clave: ClaveG12, indice: number) => void;
  /** Clic derecho en el DD Lima (o el BT Lima de "Por CD"): ir a "Consumos del Oracle" con esos grupos desplegados */
  onConsumos?: (grupos: string[]) => void;
  /** El detalle de una fila está abierto: un cuadro ampliado se corre para no quedar debajo */
  conDetalle?: boolean;
  cerrarDetalle?: () => void;
}

/**
 * Un cuadro ampliado (2026-12-14): al centro, escalado para llenar la pantalla,
 * sobre un fondo de cristal (desenfocado). Con el detalle de una fila abierto
 * se queda en lo que el cajón deja libre. Esc o el fondo lo cierran (con el
 * detalle abierto, cierran primero el detalle). Se escala con transform: así
 * su tamaño natural se mide igual con la escala del panel.
 */
function ZoomCuadro({ e, onCerrar, children }: { e: EstadoPlantilla; onCerrar: () => void; children: React.ReactNode }) {
  const area = useRef<HTMLDivElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(1);
  const [visible, setVisible] = useState(false);

  useLayoutEffect(() => {
    const medir = () => {
      const a = area.current;
      const c = caja.current;
      if (!a || !c || !c.offsetWidth) return;
      const estilo = getComputedStyle(a);
      const ancho = a.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight);
      const alto = a.clientHeight - parseFloat(estilo.paddingTop) - parseFloat(estilo.paddingBottom);
      setEscala(Math.max(0.5, Math.min(ancho / c.offsetWidth, alto / c.offsetHeight, 2.4)));
    };
    medir();
    const o = new ResizeObserver(medir);
    if (area.current) o.observe(area.current);
    if (caja.current) o.observe(caja.current);
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => {
      o.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  const conDetalle = !!e.conDetalle;
  useEffect(() => {
    // Con el detalle abierto, Esc lo cierra a él (lo escucha el cajón); el cuadro se queda
    const alTeclado = (ev: KeyboardEvent) => ev.key === "Escape" && !conDetalle && onCerrar();
    addEventListener("keydown", alTeclado);
    return () => removeEventListener("keydown", alTeclado);
  }, [conDetalle, onCerrar]);

  if (typeof document === "undefined") return null;
  const alFondo = (ev: React.MouseEvent) => {
    if (ev.target !== ev.currentTarget) return;
    if (conDetalle) e.cerrarDetalle?.();
    else onCerrar();
  };
  return createPortal(
    <div className={`g12-zoom-velo${visible ? " abierto" : ""}${conDetalle ? " con-detalle" : ""}`} onClick={alFondo} role="dialog" aria-modal="false" aria-label="Cuadro ampliado">
      <div ref={area} className="g12-zoom-area" onClick={alFondo}>
        <div ref={caja} className="g12-zoom-caja" style={{ transform: `scale(${visible ? escala : escala * 0.94})` }}>
          {children}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/**
 * Una parte de un cuadro, para "Por CD": solo las filas que pasan el filtro
 * (con su total), con otro encabezado si hace falta. `marca` la distingue de
 * otra parte del mismo cuadro (DD Flota exclusiva sale en las dos mitades).
 */
export interface ParteCuadro {
  filtro: (nombre: string, f?: FilaG12) => boolean;
  marca: string;
  cambios?: Partial<Pick<CuadroLayout, "titulo" | "arriba" | "primera" | "total">>;
  /** Las filas que se enseñan en lugar de una (el BT Lima por sucursal); null: la fila tal cual. El total no cambia */
  desglosar?: (f: FilaG12) => FilaG12[] | null;
}

/** El total de unas filas: las de total no entran, que ya cuentan en sus partes */
function totalDeFilas(filas: FilaG12[]): TotalG12 {
  const simples = filas.filter((f) => !f.esTotal);
  const con = simples.filter((f) => f.unidades !== null);
  const unidades = con.length ? con.reduce((t, f) => t + f.unidades!, 0) : null;
  const capacidad = simples.reduce((t, f) => t + (f.capacidad ?? 0), 0);
  return { unidades, capacidad, porcentaje: unidades === null || capacidad <= 0 ? null : Math.round((unidades / capacidad) * 100) };
}

/** `sinFecha`: lo que se lee en una fila sin fecha o apagada en lugar de "OFF"/"APAGADO" ("Por CD": "-") */
/** El total que enseña un cuadro (o una parte suya): el de "Por CD" para su resumen. Sin generar, null */
export function totalDelCuadro(r: ReporteG12, clave: ClaveG12, parte?: ParteCuadro): TotalG12 | null {
  const comp = componenteDe(r, clave);
  if (!comp) return null;
  return parte ? totalDeFilas(comp.filas.filter((f) => parte.filtro(f.nombre, f))) : comp.total;
}

/**
 * El menú del clic derecho en el DD Lima (2026-12-14): lleva a "Consumos del
 * Oracle" con desplegado el consumo de la fila donde se hizo clic, sea cual
 * sea (PQT, periferia, BT, Same Day, EX; el total de la paquetería, sus dos);
 * fuera de una fila, la tabla entera. En "Por CD", siempre el de la parte (el
 * BT Lima). Sin `ir`, el clic derecho es el del navegador.
 */
function useMenuConsumos(ir: ((grupos: string[]) => void) | undefined, gruposDeParte: string[] | null) {
  const ancla = useRef<HTMLElement | null>(null);
  // null: cerrado
  const [grupos, setGrupos] = useState<string[] | null>(null);
  const cerrar = useCallback(() => setGrupos(null), []);
  const abrir = ir
    ? (ev: React.MouseEvent<HTMLElement>) => {
        ev.preventDefault();
        const tr = (ev.target as HTMLElement).closest("tr");
        ancla.current = tr ?? ev.currentTarget;
        const nombre = tr?.querySelector(".g12-nombre")?.getAttribute("title") ?? "";
        setGrupos(gruposDeParte ?? gruposConsumoDe(nombre));
      }
    : undefined;
  const que = grupos?.join(" y ") ?? "";
  const vista = ir ? (
    <Flotante abierto={grupos !== null} onCerrar={cerrar} ancla={ancla} clase="panel-menu" ancho={290}>
      <div role="menu" className="menu-flotante" onKeyDown={(ev) => navegarConFlechas(ev, ".item")}>
        <button
          type="button"
          role="menuitem"
          className="item"
          onClick={() => {
            const g = grupos ?? [];
            cerrar();
            ir(g);
          }}
        >
          <Icono nombre="tabla" />
          <span>
            <b>{que ? `Ver consumos de ${que}` : "Ver consumos del Oracle"}</b>
            <small>{que ? "En «Datos → Consumos del Oracle», por fecha y contra su cupo" : "En «Datos», por flujo y por fecha"}</small>
          </span>
        </button>
      </div>
    </Flotante>
  ) : null;
  return { abrir, vista };
}

export function CajaCuadro({
  clave,
  e,
  parte,
  sinFecha,
  enZoom,
  onCerrarZoom,
}: {
  clave: ClaveG12;
  e: EstadoPlantilla;
  parte?: ParteCuadro;
  sinFecha?: string;
  /** Es la copia ampliada: en la esquina, la X en lugar de ampliar */
  enZoom?: boolean;
  onCerrarZoom?: () => void;
}) {
  const [ampliado, setAmpliado] = useState(false);
  const cerrarZoom = useCallback(() => setAmpliado(false), []);
  const base = cuadroG12(clave)!;
  const color = base.color;
  const cuadro: CuadroLayout = { ...base.cuadro, ...parte?.cambios, ...(sinFecha ? { sinFecha, apagado: sinFecha } : {}) };
  const marca = parte?.marca ?? clave;
  const comp = componenteDe(e.r, clave);
  const cargando = e.cargando.has(clave);
  const ancho = cuadro.cols.length + 1;
  const actualizando = cargando ? <span className="g12-estado-tabla">Actualizando…</span> : null;
  const resaltadas = e.r.resaltadas?.[clave] ?? [];
  // DD Lima: el monitoreo de capacidad marca la tabla mientras vigila, y el % de cada módulo con alerta
  const monitor = clave === "dd_lima" ? e.r.monitoreo : null;
  const vigilados = monitor ? nivelesVigilados(e.r) : null;
  // DD Lima: la esquina de las fechas más adelante que ya se llenan; en "Por CD" (BT Lima por sucursal), en su TOTAL
  const conCupos = clave === "dd_lima";
  const gruposDeParte = parte && comp ? gruposConsumoDe(comp.filas.find((f) => !f.esTotal && parte.filtro(f.nombre, f))?.nombre ?? "") : null;
  const menuConsumos = useMenuConsumos(conCupos ? e.onConsumos : undefined, gruposDeParte);
  const vigia = monitor?.vigilando ? (
    <span className={`g12-vigia ${monitor.nivel}`} title="El monitoreo de capacidad está midiendo esta tabla: mira la banda de arriba">
      <i aria-hidden="true" />
      Vigilando
    </span>
  ) : null;
  const estado = actualizando ?? vigia;

  const arriba =
    cuadro.arriba?.length === 2 ? (
      <tr>
        <th>{cuadro.arriba[0]}</th>
        <th colSpan={ancho - 1}>
          {cuadro.arriba[1]}
          {estado}
        </th>
      </tr>
    ) : cuadro.arriba?.length === 1 ? (
      <tr>
        <th colSpan={ancho}>
          {cuadro.arriba[0]}
          {estado}
        </th>
      </tr>
    ) : null;

  let cuerpo: React.ReactNode;
  if (comp) {
    const filas = comp.filas.map((f, i) => ({ f, i })).filter(({ f }) => !parte || parte.filtro(f.nombre, f));
    cuerpo = filas.length ? (
      <>
        {filas.flatMap(({ f, i }) => (parte?.desglosar?.(f) ?? [f]).map((d, k) => ({ f: d, i, k }))).map(({ f, i, k }) => (
          <tr
            key={`${i}-${k}`}
            className={`g12-fila${f.esTotal || resaltadas.includes(f.nombre) ? " g12-es-total" : ""}`}
            tabIndex={0}
            onClick={() => e.onFila(clave, i)}
            onKeyDown={(ev) => (ev.key === "Enter" || ev.key === " ") && (ev.preventDefault(), e.onFila(clave, i))}
          >
            <td className="g12-nombre" title={f.nombre}>
              {f.nombre}
              {conCupos && !parte?.desglosar && <MarcaFechas r={e.r} filas={[f]} />}
            </td>
            <CeldasFila cuadro={cuadro} f={f} nivel={vigilados?.get(f.nombre)} />
          </tr>
        ))}
        {cuadro.total && (
          <FilaTotal
            cols={cuadro.cols}
            etiqueta="TOTAL"
            t={parte ? totalDeFilas(filas.map(({ f }) => f)) : comp.total}
            marca={conCupos && parte?.desglosar ? <MarcaFechas r={e.r} filas={filas.map(({ f }) => f)} conFila={filas.length > 1} /> : null}
          />
        )}
      </>
    ) : (
      <tr>
        <td colSpan={ancho} className="g12-apagada">
          {parte ? "Sin filas de este CD" : clave.startsWith("sg_") ? "Sin tiendas con recepción SG en Solicitudes" : "Sin filas: configúralo en el panel de prueba"}
        </td>
      </tr>
    );
  } else {
    const filas = (e.r.filas?.[clave] ?? []).filter((n) => !parte || parte.filtro(n));
    cuerpo = filas.length ? (
      filas.map((n) => (
        <tr key={n}>
          <td className="g12-nombre">{n}</td>
          {cuadro.cols.map((c, k) => (
            <td key={k} className="g12-pendiente">
              ·
            </td>
          ))}
        </tr>
      ))
    ) : (
      <tr>
        <td colSpan={ancho} className="g12-apagada">
          Sin generar
        </td>
      </tr>
    );
  }

  const nombreCuadro = parte?.cambios?.titulo ?? tituloG12(clave);
  return (
    <>
      <div
        className={`g12-caja g12-${color}${cargando ? " g12-cargando" : ""}${e.recien.has(clave) ? " g12-listo" : ""}${enZoom ? " g12-caja-zoom" : ""}`}
        data-clave={enZoom ? `${marca}-zoom` : marca}
        aria-busy={cargando}
        onContextMenu={menuConsumos.abrir}
      >
        {/* Arriba a la izquierda: ampliar el cuadro; ampliado, la X para volver */}
        <div className="g12-acciones izquierda fuera-de-imagen">
          {enZoom ? (
            <button type="button" className="g12-mini" title="Cerrar (Esc)" aria-label={`Cerrar ${nombreCuadro} ampliado`} onClick={onCerrarZoom}>
              <Icono nombre="cerrar" />
            </button>
          ) : (
            <button type="button" className="g12-mini" title="Ampliar el cuadro" aria-label={`Ampliar ${nombreCuadro}`} onClick={() => setAmpliado(true)}>
              <Icono nombre="ampliar" />
            </button>
          )}
        </div>
        <AccionesTabla clave={clave} e={e} marca={marca} titulo={parte?.cambios?.titulo} />
      <table className="g12-tabla">
        <Colgroup cols={cuadro.cols} />
        <thead>
          {arriba}
          <tr>
            <th>
              {cuadro.primera}
              {arriba ? null : estado}
            </th>
            {cuadro.cols.map((c) => (
              <th key={c}>{c === "fecha" && cuadro.etFecha ? cuadro.etFecha : NOMBRE_COL[c]}</th>
            ))}
          </tr>
        </thead>
        <tbody>{cuerpo}</tbody>
      </table>
      {menuConsumos.vista}
      </div>
      {ampliado && !enZoom && (
        <ZoomCuadro e={e} onCerrar={cerrarZoom}>
          <CajaCuadro clave={clave} e={e} parte={parte} sinFecha={sinFecha} enZoom onCerrarZoom={cerrarZoom} />
        </ZoomCuadro>
      )}
    </>
  );
}

export function AccionesTabla({ clave, e, marca, titulo }: { clave: ClaveG12 | "resumen"; e: EstadoPlantilla; marca?: string; titulo?: string }) {
  const nombre = clave === "resumen" ? "el resumen de consumo" : (titulo ?? tituloG12(clave));
  return (
    <div className="g12-acciones fuera-de-imagen">
      {clave !== "resumen" && (
        <button type="button" className="g12-mini" title="Volver a pedir solo esta tabla a Ripley" aria-label={`Actualizar ${nombre}`} disabled={e.ocupado} onClick={() => e.onRecargar(clave)}>
          <Icono nombre="recargar" />
        </button>
      )}
      <BotonImagen modo="copiar" soloIcono clase="g12-mini" titulo={`Copiar ${nombre} como imagen`} generar={() => tablaComoPng(clave, e, marca ?? clave, titulo)} aviso={`${clave === "resumen" ? "Resumen de consumo" : (titulo ?? tituloG12(clave))}: copiada como imagen`} />
    </div>
  );
}

/** El resumen de consumo: el de la plantilla o, con `resumen` y su `marca`, otro ("Por CD") */
export function CajaResumen({ e, resumen, marca = "resumen" }: { e: EstadoPlantilla; resumen?: ReporteG12["resumen"]; marca?: string }) {
  const r = resumen ?? e.r.resumen;
  const cols: Col[] = ["fecha", "u", "c", "p"];
  return (
    <div className="g12-caja g12-amarillo" data-clave={marca}>
      <AccionesTabla clave="resumen" e={e} marca={marca} />
      <table className="g12-tabla">
        <Colgroup cols={cols} />
        <thead>
          <tr>
            <th>TIENDAS</th>
            <th>Fecha</th>
            <th>Unidad</th>
            <th>Capacidad</th>
            <th>%</th>
          </tr>
        </thead>
        <tbody>
          {r?.lineas.length ? (
            <>
              {r.lineas.map((l) => (
                <tr key={l.nombre}>
                  <td className="g12-nombre">
                    {l.nombre.toUpperCase()}
                    {l.incompleta && (
                      <>
                        {" "}
                        <span className="g12-falta" title="A alguna parte le faltan las unidades (Oracle): suma su capacidad, no sus unidades">
                          *
                        </span>
                      </>
                    )}
                  </td>
                  <td>{fechaG12(r.fecha)}</td>
                  <td className="g12-num">
                    <Numero n={l.unidades} porque="Sin unidades" />
                  </td>
                  <td className="g12-num">{nf(l.capacidad)}</td>
                  <Pct p={l.porcentaje} />
                </tr>
              ))}
              <FilaTotal cols={["fecha", "u", "c", "p"]} etiqueta="TOTAL" t={r.total} />
            </>
          ) : (
            <tr>
              <td colSpan={5} className="g12-pendiente">
                Se suma al terminar las tablas
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

function CajaPie({ g, e }: { g: GrupoLayout; e: EstadoPlantilla }) {
  const t = e.r.grupos.find((x) => x.clave === g.grupo)?.total;
  if (!t) return null;
  const cols: Col[] = ["flujo", "fecha", "u", "c", "p"];
  return (
    <div className={`g12-caja g12-pie g12-${g.color}`} data-clave={`pie-${g.grupo}`}>
      <table className="g12-tabla">
        <Colgroup cols={cols} />
        <tbody>
          <FilaTotal cols={cols} etiqueta="TOTAL LIMA + PROVINCIA" t={t} />
        </tbody>
      </table>
    </div>
  );
}

/** País y hora: en la imagen que se comparte no hay otra forma de saberlo */
/**
 * Las dos líneas del reporte de consumo (2026-12-12): la plantilla es la de
 * paquetería, del CD Villa El Salvador; "GV - BT", la de gran volumen, del CD
 * Aldeas. Los dos CD son de Perú: en Chile el título va sin la línea.
 */
export type LineaG12 = "pqt" | "gv";
const LINEAS_G12: Record<LineaG12, { nombre: string; cd: string }> = {
  pqt: { nombre: "PAQUETERÍA", cd: "CD V.E.S." },
  gv: { nombre: "GRAN VOLUMEN", cd: "CD ALDEAS" },
};
const lineaDelPais = (pais: string, linea?: LineaG12) => (pais === "CL" || !linea ? null : LINEAS_G12[linea]);
/** El título en una línea, para las imágenes de una tabla */
export function tituloReporteG12(pais: string, linea?: LineaG12) {
  const l = lineaDelPais(pais, linea);
  return `REPORTE DE CONSUMO ${pais === "CL" ? "CHILE" : "PERÚ"}${l ? ` - ${l.nombre} (${l.cd})` : ""}`;
}

export function Encabezado({ e, linea }: { e: EstadoPlantilla; linea: LineaG12 }) {
  const pais = e.pais === "CL" ? "Chile" : "Perú";
  const l = lineaDelPais(e.pais, linea);
  const generados = e.r.cuadros.map((c) => new Date(c.generado)).sort((a, b) => +a - +b);
  let cuando = "Sin generar";
  if (generados.length) {
    const [primero, ultimo] = [generados[0], generados[generados.length - 1]];
    cuando = +ultimo - +primero > 5 * 60000 ? `Tablas del ${fechaHora(primero)} al ${fechaHora(ultimo)}` : `Actualizado el ${fechaHora(ultimo)}`;
  }
  return (
    <div className="g12-encabezado">
      <b className="g12-enc-titulo">
        REPORTE DE CONSUMO {pais.toUpperCase()}
        {l && (
          <>
            <i aria-hidden="true">-</i>
            <span className={`g12-enc-linea ${linea}`}>
              {l.nombre} <small>({l.cd})</small>
            </span>
          </>
        )}
      </b>
      <span>
        {cuando} (hora de {pais})
      </span>
    </div>
  );
}

/*
 * La plantilla se compone siempre igual (columnas de 470 px) y se le pone el
 * `zoom` que la hace caber; si a cuatro columnas la letra quedara muy chica,
 * pasa a dos, y en el celular, a una: los cuadros uno sobre otro, a todo el
 * ancho y sin zoom, para leerlos sin pellizcar. Una columna más corta estira
 * un poco sus filas, como en el Excel.
 */
const COL = 470, HUECO = 16, LECTURA_MINIMA = 0.58, ZOOM_MAXIMO = 1.2, MAS_ALTO_FILA = 24;

/**
 * El zoom de una plantilla de columnas de 470 px: la del G12, de cuatro
 * columnas si caben a buena letra, si no dos, y en el celular una; la de "Por
 * CD", de dos, y en el celular una. Las columnas de una misma fila de la
 * rejilla se igualan de alto.
 */
/** `igualar`: las filas de la columna más corta se engrosan hasta acabar a la par */
export function useAjusteG12(deps: unknown[], columnas: 2 | 4 = 4, igualar = true) {
  const marco = useRef<HTMLDivElement>(null);
  const plantilla = useRef<HTMLDivElement>(null);

  const engrosar = useCallback(() => {
    const p = plantilla.current;
    if (!p) return;
    p.querySelectorAll<HTMLTableRowElement>("tr.g12-gruesa").forEach((tr) => {
      tr.style.height = "";
      tr.classList.remove("g12-gruesa");
    });
    if (!igualar || p.classList.contains("g12-c2") || p.classList.contains("g12-c1")) return;
    // Por filas de la rejilla: en "Por CD" cada mitad es una fila y se iguala sola
    const filasRejilla = new Map<number, HTMLElement[]>();
    for (const c of p.querySelectorAll<HTMLElement>(":scope > .g12-col")) {
      const arriba = Math.round(c.offsetTop);
      filasRejilla.set(arriba, [...(filasRejilla.get(arriba) ?? []), c]);
    }
    for (const columnas of filasRejilla.values()) {
      const altos = columnas.map((c) => c.getBoundingClientRect().height);
      const maximo = Math.max(...altos);
      columnas.forEach((col, i) => {
        const filas = [...col.querySelectorAll<HTMLTableRowElement>(".g12-caja tbody tr")];
        if (maximo - altos[i] < 4 || !filas.length) return;
        const css = filas.map((tr) => parseFloat(getComputedStyle(tr).height));
        const escala = filas[0].getBoundingClientRect().height / css[0] || 1;
        const extra = Math.min(MAS_ALTO_FILA, (maximo - altos[i]) / escala / filas.length);
        filas.forEach((tr, k) => {
          tr.style.height = `${(css[k] + extra).toFixed(1)}px`;
          tr.classList.add("g12-gruesa");
        });
      });
    }
  }, [igualar]);

  const ajustar = useCallback(() => {
    const p = plantilla.current, m = marco.current;
    if (!p || !m?.clientWidth) return;
    const ancho = (n: number) => n * COL + (n - 1) * HUECO;
    const dos = columnas === 4 && m.clientWidth / ancho(4) < LECTURA_MINIMA;
    const una = m.clientWidth / ancho(2) < LECTURA_MINIMA;
    p.classList.toggle("g12-c2", dos && !una);
    p.classList.toggle("g12-c1", una);
    if (una) p.style.removeProperty("zoom");
    else p.style.setProperty("zoom", String(Math.min(ZOOM_MAXIMO, Math.floor((m.clientWidth / ancho(dos ? 2 : columnas)) * 1000) / 1000)));
    engrosar();
  }, [engrosar, columnas]);

  useLayoutEffect(() => {
    ajustar();
  }, [...deps, ajustar]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const o = new ResizeObserver(ajustar);
    if (marco.current) o.observe(marco.current);
    return () => o.disconnect();
  }, [ajustar]);

  return { marco, plantilla };
}

export function Plantilla({ e }: { e: EstadoPlantilla }) {
  const { marco, plantilla } = useAjusteG12([e.r, e.cargando]);

  return (
    <section className="bloque g12-hoja g12-entra">
      <div className="g12-marco" ref={marco}>
        <div className="g12-plantilla" id="g12-plantilla" ref={plantilla}>
          <Encabezado e={e} linea="pqt" />
          {LAYOUT_G12.map((columna, k) => (
            <div className="g12-col" key={k}>
              {columna.map((g) => (
                <div className="g12-grupo" key={g.titulo}>
                  <h3 className="g12-titulo">{g.titulo}</h3>
                  {g.resumen ? (
                    <CajaResumen e={e} />
                  ) : (
                    <>
                      {g.cuadros!.map((c) => (
                        <CajaCuadro key={c.clave} clave={c.clave} e={e} />
                      ))}
                      {g.grupo && <CajaPie g={g} e={e} />}
                    </>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ───────── Imágenes ───────── */
export function nombrePngG12(pais: string, que = "") {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `G12-${pais}-${que ? `${que}-` : ""}${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.png`;
}

/** Las marcas del monitoreo son del panel, no del reporte: no van en las imágenes */
function quitarMarcasMonitoreo(clon: HTMLElement) {
  clon.querySelectorAll(".g12-vigia, .g12-vigia-fila, .g12-futuro").forEach((n) => n.remove());
}

/** La plantilla entera (o la de "Por CD"), siempre a cuatro columnas y a su tamaño real (sin el zoom de la pantalla) */
export function plantillaComoPng(id = "g12-plantilla") {
  const original = document.querySelector<HTMLElement>(`#${id}`)!;
  const clon = original.cloneNode(true) as HTMLElement;
  clon.style.removeProperty("zoom");
  clon.removeAttribute("id");
  quitarMarcasMonitoreo(clon);
  if (original.classList.contains("g12-c2") || original.classList.contains("g12-c1")) clon.querySelectorAll<HTMLElement>("tr").forEach((tr) => (tr.style.height = ""));
  clon.classList.remove("g12-c2", "g12-c1");
  const copia = document.createElement("div");
  copia.append(clon);
  return pngDe(copia, { escala: 2 });
}

/** Una tabla sola, con una cabecera que dice de qué es y de cuándo */
function tablaComoPng(clave: ClaveG12 | "resumen", e: EstadoPlantilla, marca: string, titulo?: string) {
  // Solo se ve una pestaña a la vez: la marca basta para encontrar la caja
  const caja = document.querySelector<HTMLElement>(`.g12-caja[data-clave="${marca}"]`)!;
  const grupo = caja.closest(".g12-grupo")?.querySelector(".g12-titulo")?.textContent ?? "";
  const nombre = clave === "resumen" ? "Resumen de consumo flujos" : (titulo ?? tituloG12(clave));
  const generados = (clave === "resumen" ? e.r.cuadros : e.r.cuadros.filter((c) => c.clave === clave)).map((c) => new Date(c.generado)).sort((a, b) => +b - +a);
  const clon = caja.cloneNode(true) as HTMLElement;
  clon.querySelectorAll<HTMLElement>("tr").forEach((tr) => (tr.style.height = ""));
  clon.classList.remove("g12-listo");
  quitarMarcasMonitoreo(clon);
  const pais = e.pais === "CL" ? "Chile" : "Perú";
  const copia = document.createElement("div");
  copia.style.width = `${COL}px`;
  const cab = document.createElement("div");
  cab.className = "g12-encabezado g12-encabezado-tabla";
  cab.innerHTML = `<b></b><span></span><small></small>`;
  // La tabla es de "GV - BT" si su caja está en esa plantilla
  cab.querySelector("b")!.textContent = tituloReporteG12(e.pais, caja.closest("#g12-por-cd") ? "gv" : "pqt");
  cab.querySelector("span")!.textContent = grupo.toUpperCase() === nombre.toUpperCase() ? nombre : `${grupo} · ${nombre}`;
  cab.querySelector("small")!.textContent = generados.length ? `${fechaHora(generados[0])} (hora de ${pais})` : "sin generar";
  copia.append(cab, clon);
  return pngDe(copia, { escala: 3 });
}

/* ───────── El detalle de una fila: panel que entra por la derecha ───────── */
const NOMBRE_ESTADO: Record<string, [string, string]> = { ok: ["Con fecha", "bien"], off: ["Sin fecha", "neutra"], apagado: ["Apagado", "neutra"], error: ["Error", "mal"], sin_configurar: ["Sin ítems", "neutra"] };
const TIPO_CORTO: Record<string, string> = { picking: "PCK", recepcion: "REC", despacho: "DES" };

function etiquetasPedido(x: Record<string, string | number | null> = {}, tipo = "simulacion") {
  const destino = [x.distrito, x.provincia, x.region].filter(Boolean).join(", ");
  const partes: [string, unknown][] =
    tipo === "simulacion"
      ? [["OPL", x.operador], ["Stock", x.almacen], ["Método", x.metodo], ["Destino", destino], ["SKU", x.sku]]
      : [[tipo === "despacho" ? "Operador" : tipo === "recepcion" ? "Oficina" : "Almacén", x.codigo], ["Servicio", x.servicio], ["Zona", x.zona], ["Agenda", x.agenda]];
  return partes.filter(([, v]) => v !== null && v !== undefined && v !== "");
}

const Medidor = ({ pct }: { pct: number | null | undefined }) =>
  pct === null || pct === undefined || !Number.isFinite(pct) ? null : (
    <span className={`g12-medidor ${pct >= 100 ? "r4" : pct >= 80 ? "r3" : pct >= 50 ? "r2" : ""}`}>
      <i style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} />
    </span>
  );

/** Una simulación del detalle: qué se pidió, qué dio y, si la trae, de la venta a la entrega */
function TarjetaSimulacion({ s, usada, contexto }: { s: SimulacionG12; usada: boolean; contexto: { pais: string; cuadro: string; fila: string; generado: string | null } }) {
  const tarjeta = useRef<HTMLElement>(null);
  const msg = s.error ?? s.mensaje ?? (s.omitida ? "No se pidió: la muestra del bloque no dio fecha." : "");
  const donde = [s.agenda, s.zona].filter(Boolean).join(" · ");
  return (
    <article ref={tarjeta} className={`g12-sim${usada ? " usada" : ""}${s.error ? " fallo" : ""}`}>
      <header className="g12-sim-cab">
        <span className={`g12-servicio${usada ? "" : " apagado"}`}>{s.servicio}</span>
        <div className="g12-sim-titulo">
          <div className="g12-sim-nombre">
            <b>{donde || (s.omitida ? "Omitida" : "Sin agenda")}</b>
            {usada && <span className="etiqueta primaria">Da la fecha</span>}
          </div>
          <div className="g12-etqs">
            {etiquetasPedido(s.pedido).map(([k, v]) => (
              <span key={k} className="g12-etq">
                <b>{k}</b>
                {String(v)}
              </span>
            ))}
          </div>
        </div>
        <div className="g12-sim-lado">
          <span className={`g12-sim-fecha${s.fecha ? "" : " apagado"}`}>{s.fecha ? fechaG12(s.fecha) : "Sin fecha"}</span>
          {(s.meta?.intentos ?? 0) > 1 && <small>{s.meta!.intentos} intentos</small>}
          <span className="fuera-de-imagen">
            <BotonImagen
              modo="copiar"
              soloIcono
              clase="g12-mini"
              titulo="Copiar esta simulación como imagen"
              aviso="Simulación copiada como imagen"
              generar={() => simulacionComoPng(tarjeta.current!, { ...contexto, servicio: s.servicio })}
            />
          </span>
        </div>
      </header>
      {msg && <p className={`g12-sim-msg${s.error ? " error" : ""}`}>{msg}</p>}
      {s.traza ? (
        <TrazaEntrega t={s.traza} abierta={usada} />
      ) : s.fecha ? (
        <p className="g12-sim-msg">Para ver qué aplaza la entrega desde la venta, vuelve a actualizar esta tabla (↻): esta simulación es de antes de guardarlo.</p>
      ) : null}
    </article>
  );
}

/** La simulación sola como imagen: su tarjeta con «De la venta a la entrega» abierto y una cabecera de qué es */
function simulacionComoPng(el: HTMLElement, c: { pais: string; cuadro: string; fila: string; generado: string | null; servicio: string }) {
  const pais = c.pais === "CL" ? "Chile" : "Perú";
  const clon = el.cloneNode(true) as HTMLElement;
  clon.querySelectorAll("details").forEach((d) => d.setAttribute("open", ""));
  const copia = document.createElement("div");
  copia.style.width = `${Math.max(560, el.offsetWidth)}px`;
  const cab = document.createElement("div");
  cab.className = "g12-encabezado g12-encabezado-tabla";
  cab.innerHTML = `<b>REPORTE DE CONSUMO ${pais.toUpperCase()}</b><span></span><small></small>`;
  cab.querySelector("span")!.textContent = `${c.cuadro} · ${c.fila} · simulación ${c.servicio}`;
  cab.querySelector("small")!.textContent = c.generado ? `${fechaHora(new Date(c.generado))} (hora de ${pais})` : "";
  copia.append(cab, clon);
  return pngDe(copia, { escala: 3 });
}

export function DetalleFila({ r, clave, indice, onCerrar }: { r: ReporteG12; clave: ClaveG12; indice: number; onCerrar: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const cerrarBoton = useRef<HTMLButtonElement>(null);
  const comp = componenteDe(r, clave);
  const f = comp?.filas[indice];
  const color = cuadroG12(clave)?.color ?? "azul";

  const cerrar = useCallback(() => {
    setAbierto(false);
    setTimeout(onCerrar, 250);
  }, [onCerrar]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setAbierto(true));
    const t = setTimeout(() => cerrarBoton.current?.focus(), 60);
    const alTeclado = (ev: KeyboardEvent) => ev.key === "Escape" && cerrar();
    addEventListener("keydown", alTeclado);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
      removeEventListener("keydown", alTeclado);
    };
  }, [cerrar]);

  if (!comp || !f || typeof document === "undefined") return null;
  const [nombreEstado, tono] = NOMBRE_ESTADO[f.estado] ?? [f.estado, "neutra"];
  const sims = f.detalle.simulaciones;
  const ags = f.detalle.agendas;
  const porFecha = diasDeFila(r, f);

  return createPortal(
    <>
      <div className={`g12-velo${abierto ? " abierto" : ""}`} onClick={cerrar} />
      <aside className={`g12-cajon g12-${color}${abierto ? " abierto" : ""}`} role="dialog" aria-label={`Detalle de ${f.nombre}`}>
        <header className="g12-d-cab">
          <div>
            <span className="g12-d-ceja">{comp.titulo}</span>
            <h3>{f.nombre}</h3>
            <div className="g12-d-meta">
              <span className={`etiqueta ${tono}`}>{nombreEstado}</span>
              {f.flujo && <span className="etiqueta neutra">Flujo {f.flujo}</span>}
              {f.esTotal && <span className="etiqueta neutra">Fila de total</span>}
            </div>
          </div>
          <button ref={cerrarBoton} className="btn icono fantasma" aria-label="Cerrar" onClick={cerrar}>
            <Icono nombre="cerrar" />
          </button>
        </header>
        <div className="g12-d-cuerpo">
          <div className="g12-d-kpis">
            <div className="g12-d-kpi">
              <span>Fecha</span>
              <b>{f.fecha ? fechaG12(f.fecha) : "—"}</b>
              <small>{f.leadTime ? `Lead time ${f.leadTime.etiqueta}` : f.fecha ? "Primer día" : "Sin fecha"}</small>
            </div>
            <div className="g12-d-kpi">
              <span>Unidades</span>
              <b>{f.unidades === null ? "—" : nf(f.unidades)}</b>
              <small>{f.unidades === null ? "Sin unidades" : "Utilizado"}</small>
            </div>
            <div className="g12-d-kpi">
              <span>Capacidad</span>
              <b>{f.capacidad === null ? "—" : nf(f.capacidad)}</b>
              <small>{f.detalle.capacidadFija !== null ? "Cupo a mano" : "Asignado"}</small>
            </div>
            <div className="g12-d-kpi">
              <span>Ocupación</span>
              <b>{f.porcentaje === null ? "—" : `${f.porcentaje}%`}</b>
              <Medidor pct={f.porcentaje} />
            </div>
          </div>
          {f.esTotal && <p className="g12-nota">Es una fila de total: suma las filas que la forman, con su fecha más repetida.</p>}

          {sims.length > 0 && (
            <section className="g12-d-seccion">
              <h4>
                Simulaciones <span className="etiqueta neutra">{sims.length}</span>
              </h4>
              {sims.map((s, k) => (
                <TarjetaSimulacion
                  key={k}
                  s={s}
                  usada={!!s.fecha && s.servicio === f.flujo && s.fecha === f.fecha}
                  contexto={{ pais: r.parametros.pais, cuadro: comp.titulo, fila: f.nombre, generado: r.cuadros.find((c) => c.clave === clave)?.generado ?? null }}
                />
              ))}
            </section>
          )}

          {ags.length > 0 && (
            <section className="g12-d-seccion">
              <h4>
                Agendas <span className="etiqueta neutra">{ags.length}</span>
              </h4>
              {ags.map((a, k) => {
                const pct = a.ocupado !== null && a.asignado ? Math.round((a.ocupado / a.asignado) * 100) : null;
                return (
                  <div key={k} className={`g12-d-item${a.agenda ? "" : " fallo"}`}>
                    <span className="g12-servicio apagado">{TIPO_CORTO[a.tipo] ?? a.tipo}</span>
                    <div>
                      <b>{a.agenda ?? "No se encontró"}</b>
                      <div className="g12-etqs">
                        {etiquetasPedido(a.pedido, a.tipo).map(([k2, v]) => (
                          <span key={k2} className="g12-etq">
                            <b>{k2}</b>
                            {String(v)}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="g12-d-lado">
                      <span className="g12-d-fecha">
                        {a.dia ? fechaG12(a.dia) : "—"}
                        {a.activo === false && (
                          <span className="etiqueta neutra" style={{ marginLeft: 6 }}>
                            Cerrado
                          </span>
                        )}
                      </span>
                      <small>{a.ocupado === null ? "Sin datos" : `${nf(a.ocupado)} de ${nf(a.asignado ?? 0)}${pct === null ? "" : ` · ${pct}%`}`}</small>
                      <Medidor pct={pct} />
                    </div>
                    {a.aviso && <p className="g12-d-msg">{a.aviso}</p>}
                  </div>
                );
              })}
            </section>
          )}

          {f.detalle.capacidadFija !== null && (
            <section className="g12-d-seccion">
              <h4>Cupo a mano</h4>
              <p className="g12-nota">
                <b>{nf(f.detalle.capacidadFija)}</b> de capacidad para ese día de la semana, escrito en la configuración (no hay agenda en Ripley).
              </p>
            </section>
          )}
          {porFecha.length > 0 && (
            <section className="g12-d-seccion">
              <h4>Consumo por fecha</h4>
              <p className="g12-nota" style={{ marginBottom: 8 }}>
                Lo que el Oracle ya tiene para cada día contra su cupo. El monitoreo solo avisa por la fecha de la fila; las demás se marcan desde el {UMBRAL_ALTO_TXT}.
              </p>
              <table className="g12-lista g12-d-fechas">
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Consumo</th>
                    <th>Cupo</th>
                    <th>%</th>
                  </tr>
                </thead>
                <tbody>
                  {porFecha.map((d) => (
                    <tr key={d.fecha} className={`${d.nivel}${d.fecha === f.fecha ? " suya" : ""}`}>
                      <td>
                        {fechaCorta(d.fecha)}
                        {d.fecha === f.fecha && <span className="etiqueta neutra">Fecha de la fila</span>}
                      </td>
                      <td>{d.unidades ? nf(d.unidades) : "—"}</td>
                      <td>{d.cupo === null ? "—" : nf(d.cupo)}</td>
                      <td>{d.porcentaje === null ? (d.nivel === "lleno" ? "Sin cupo" : "—") : `${d.porcentaje}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          {f.detalle.avisos.length > 0 && (
            <section className="g12-d-seccion">
              <h4>Avisos</h4>
              <div className="g12-nota">
                <ul style={{ paddingLeft: 18 }}>
                  {f.detalle.avisos.map((a, k) => (
                    <li key={k}>{a}</li>
                  ))}
                </ul>
              </div>
            </section>
          )}
          {!sims.length && !ags.length && f.detalle.capacidadFija === null && !f.esTotal && <p className="g12-nota">Esta fila no tiene ítems: se configura en el panel de prueba.</p>}
        </div>
      </aside>
    </>,
    document.body,
  );
}
