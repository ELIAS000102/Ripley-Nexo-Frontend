"use client";

import {
  Fragment,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import type {
  DiaRecepcionSt,
  DiaSt,
  DiaTransferenciaSt,
  FechasTiendaSt,
  ReporteSt,
  TablaPickingSt,
  TablaSt,
  TiendaReporteSt,
  TotalDiaSt,
  VinculoSt,
} from "@/lib/api/rutas";
import { deIso, limpiar, nf } from "@/lib/formato";
import { escala } from "@/lib/escala";
import { useArrastreLateral } from "@/hooks/use-arrastre-lateral";
import type { MenuPickingSt } from "@/componentes/st/editar-picking";

/*
 * Las dos formas de ver el Reporte ST:
 * - Detallada (como el panel de prueba): por recepción o por transferencia,
 *   una celda por tienda y día con lo disponible (y, con «Detalle», utilizado y
 *   asignado), las semanas que diga la configuración.
 * - Resumida (como el Excel REPORTE CHILE): la recepción de cada tienda desde
 *   su primer día, 15 días, con utilizado, asignado y %; y las fechas.
 * En las dos, al pasar el ratón por un día se ve ese día y el de la otra agenda
 * que lo une la malla (la transferencia que alimenta una recepción, o la
 * recepción a la que lleva una transferencia), con qué malla.
 */

/** La escala del Excel: 0 → verde, 0,4 → amarillo, 0,95 → rojo */
export function colorExcel(pct: number) {
  const p = Math.max(0, pct) / 100;
  const tono =
    p <= 0.4
      ? 120 - (p / 0.4) * 65
      : p <= 0.95
        ? 55 - ((p - 0.4) / 0.55) * 55
        : 0;
  return `hsl(${tono}, 70%, 72%)`;
}
export const diaSemana = (iso: string) =>
  deIso(iso).toLocaleDateString("es-PE", { weekday: "short" }).replace(".", "");
export const ddmm = (iso: string | null) =>
  iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : "—";
const fechaLarga = (iso: string) => {
  const t = deIso(iso)
    .toLocaleDateString("es-PE", {
      weekday: "short",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    })
    .replace(".", "");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Filtra las tiendas por código o nombre; los grupos sin ninguna se quitan */
export function filtrar(r: ReporteSt, q: string) {
  const f = limpiar(q.trim());
  if (!f) return r.grupos;
  return r.grupos
    .map((g) => ({
      ...g,
      tiendas: g.tiendas.filter(
        (t) => t.codigo.includes(f) || limpiar(t.nombre).includes(f),
      ),
    }))
    .filter((g) => g.tiendas.length);
}

/**
 * Los pickings van aparte de las tiendas del ST: para enseñarlos con las mismas
 * tablas, se arma un reporte con sus grupos, sus tiendas y sus días (los que se
 * pidieron al actualizar, desde hoy). Un reporte de antes de la versión 3 no
 * los trae: null.
 */
export function dePicking(
  r: ReporteSt,
  tabla: TablaPickingSt,
): ReporteSt | null {
  const pk = r.picking;
  const p = pk?.[tabla];
  if (!pk || !p) return null;
  return {
    ...r,
    parametros: {
      ...r.parametros,
      hoy: pk.hoy ?? r.parametros.hoy,
      fechas: pk.fechas ?? r.parametros.fechas,
    },
    grupos: p.grupos.map((g) => ({
      nombre: g.nombre,
      totales: { [tabla]: g.totales },
      tiendas: g.tiendas.map(
        (t) =>
          ({
            codigo: t.codigo,
            nombre: t.nombre,
            malla: null,
            eventos: [],
            origen: null,
            destino: { code: t.codigo, nombre: t.nombre },
            [tabla]: t.agenda,
          }) as unknown as TiendaReporteSt,
      ),
    })),
    totales: { [tabla]: p.totales },
  };
}

/* ───────── El detalle al pasar el ratón ───────── */

const TITULO: Record<TablaSt, string> = {
  recepcion: "Recepción",
  transferencia: "Transferencia",
  pickingRt: "Picking RT",
  pickingDt: "Picking DT",
};
/** La agenda de una tienda en esa tabla; null si no la tiene */
const agendaDe = (t: TiendaReporteSt, vista: TablaSt) => t[vista] ?? null;

interface Punto {
  t: TiendaReporteSt;
  vista: TablaSt;
  i: number;
  x: number;
  y: number;
  arriba: boolean;
}

function useDetalle() {
  const caja = useRef<HTMLDivElement>(null);
  const [punto, setPunto] = useState<Punto | null>(null);
  const mostrar =
    (t: TiendaReporteSt, vista: TablaSt, i: number) =>
    (e: MouseEvent<HTMLElement>) => {
      const c = caja.current?.getBoundingClientRect();
      const r = e.currentTarget.getBoundingClientRect();
      if (!c) return;
      const z = escala();
      const arriba = r.top - c.top > c.height / 2;
      setPunto({
        t,
        vista,
        i,
        x: (r.left + r.width / 2 - c.left) / z,
        y: ((arriba ? r.top : r.bottom) - c.top) / z,
        arriba,
      });
    };
  return { caja, punto, mostrar, ocultar: () => setPunto(null) };
}

function Numeros({ d }: { d: DiaSt }) {
  return (
    <div className="st-tip-nums">
      <span>
        <small>Capacidad</small>
        <b>{nf(d.asignado)}</b>
      </span>
      <span>
        <small>Consumo</small>
        <b>{nf(d.utilizado)}</b>
      </span>
      <span>
        <small>Disponible</small>
        <b className={d.disponible < 0 ? "mal" : ""}>{nf(d.disponible)}</b>
      </span>
    </div>
  );
}
const Estado = ({ d }: { d: DiaSt | null }) =>
  d ? (
    <span className={`st-tip-estado ${d.activa ? "abierta" : "cerrada"}`}>
      {d.activa ? "Abierta" : "Cerrada"}
    </span>
  ) : (
    <span className="st-tip-estado sin">Sin día</span>
  );

function Vinculo({
  v,
  flecha,
  texto,
}: {
  v: VinculoSt;
  flecha: string;
  texto: string;
}) {
  return (
    <div className="st-tip-vinculo">
      <div className="st-tip-vinculo-cab">
        <span>
          {flecha} {texto} del {fechaLarga(v.fecha)} <b>({v.etiqueta})</b>
        </span>
        <Estado d={v.dia} />
      </div>
      {v.malla && <small className="st-tip-malla">Matriz: {v.malla}</small>}
      {v.dia ? (
        <Numeros d={v.dia} />
      ) : (
        <small className="tenue">La agenda no tiene ese día.</small>
      )}
    </div>
  );
}

function Detalle({ p }: { p: Punto }) {
  const { t, vista, i } = p;
  const d = agendaDe(t, vista)?.dias[i];
  if (!d) return null;
  const conMalla = "malla" in d;
  // Solo la recepción y la transferencia se unen con la malla; el picking no
  const rec = vista === "recepcion" ? (d as DiaRecepcionSt) : null;
  const tra = vista === "transferencia" ? (d as DiaTransferenciaSt) : null;
  return (
    <div
      className={`st-tip${p.arriba ? " arriba" : ""}`}
      style={{ left: p.x, top: p.y }}
      role="tooltip"
    >
      <div className="st-tip-cab">
        <b>
          {TITULO[vista]} · {fechaLarga(d.fecha)}
        </b>
        <Estado d={d} />
      </div>
      <div className="st-tip-tienda">
        <span className="st-cod">{t.codigo}</span> {t.nombre}
      </div>
      <Numeros d={d} />
      {d.porcentaje !== null && (
        <small className="st-tip-uso">{d.porcentaje}% de uso</small>
      )}
      {conMalla && <div className="st-tip-sep" />}
      {conMalla && (
        <small className="st-tip-malla">
          Matriz:{" "}
          {(d as { malla: string | null }).malla ??
            "ninguna (la tienda no está en la malla)"}
        </small>
      )}
      {rec &&
        (rec.transferencias.length ? (
          rec.transferencias.map((v) => (
            <Vinculo
              key={v.fecha + v.etiqueta}
              v={v}
              flecha="←"
              texto="Lo alimenta la transferencia"
            />
          ))
        ) : (
          <small className="tenue">
            Ninguna transferencia llega este día según la malla.
          </small>
        ))}
      {tra &&
        (tra.recepcion ? (
          <Vinculo v={tra.recepcion} flecha="→" texto="Recepciona el" />
        ) : (
          <small className="tenue">
            Este día no transfiere según la malla.
          </small>
        ))}
    </div>
  );
}

/**
 * Los días (posiciones en `parametros.fechas`) en que ninguna tienda tiene la
 * agenda abierta: el panel los oculta, salvo que se pida verlos.
 */
export function diasCerrados(r: ReporteSt, tabla: TablaSt): Set<number> {
  const tiendas = r.grupos.flatMap((g) => g.tiendas);
  if (!tiendas.length) return new Set();
  return new Set(
    r.parametros.fechas
      .map((_, i) => i)
      .filter((i) => !tiendas.some((t) => agendaDe(t, tabla)?.dias[i]?.activa)),
  );
}

/* ───────── Vista detallada ───────── */

function Celda({
  d,
  onEntrar,
  onSalir,
  evento,
  onMenu,
  pendiente,
}: {
  d: DiaSt | null | undefined;
  onEntrar?: (e: MouseEvent<HTMLElement>) => void;
  onSalir?: () => void;
  evento?: boolean;
  /** El clic derecho: el menú para cambiar el día (RT y DT) */
  onMenu?: (e: MouseEvent<HTMLElement>) => void;
  /** Tiene un cambio sin guardar: se marca */
  pendiente?: boolean;
}) {
  if (!d)
    return (
      <td className="st-c vacia" onContextMenu={onMenu}>
        <b>—</b>
      </td>
    );
  const cerrada = !d.activa;
  return (
    <td
      className={`st-c${cerrada ? " cerrada" : ""}${evento ? " evento" : ""}${pendiente ? " cambio-pendiente" : ""}`}
      style={
        !cerrada && d.porcentaje !== null
          ? { background: colorExcel(d.porcentaje) }
          : undefined
      }
      onMouseEnter={onEntrar}
      onMouseLeave={onSalir}
      onContextMenu={onMenu}
    >
      <b>{nf(d.disponible)}</b>
      <small>
        {nf(d.utilizado)} / {nf(d.asignado)}
      </small>
    </td>
  );
}
function CeldaTotal({ d }: { d: TotalDiaSt }) {
  if (!d.abiertas)
    return (
      <td className="st-c total vacia">
        <b>—</b>
      </td>
    );
  return (
    <td className="st-c total">
      <b>{nf(d.disponible)}</b>
      <small>
        {nf(d.utilizado)} / {nf(d.asignado)}
      </small>
    </td>
  );
}

/** Los totales de los días que se ven (van en el orden de las fechas) */
function Totales({
  dias,
  indices,
}: {
  dias: TotalDiaSt[] | undefined;
  indices: number[];
}) {
  if (!dias?.length) return null;
  return (
    <>
      {indices.map((i) =>
        dias[i] ? (
          <CeldaTotal key={i} d={dias[i]} />
        ) : (
          <td key={i} className="st-c total vacia">
            <b>—</b>
          </td>
        ),
      )}
    </>
  );
}

export function VistaDetallada({
  r,
  vista,
  filtro,
  ocultarCerrados = false,
  menu,
}: {
  r: ReporteSt;
  vista: TablaSt;
  filtro: string;
  /** Sin los días en que ninguna tienda tiene la agenda abierta */
  ocultarCerrados?: boolean;
  /** RT y DT: el clic derecho en un día o en una fecha */
  menu?: MenuPickingSt;
}) {
  const { caja, punto, mostrar, ocultar } = useDetalle();
  // Con muchos días, la tabla se arrastra hacia los lados con el mouse
  const zona = useRef<HTMLDivElement>(null);
  const arrastre = useArrastreLateral(zona);
  const fechas = r.parametros.fechas;
  const cerrados = ocultarCerrados ? diasCerrados(r, vista) : null;
  const indices = fechas.map((_, i) => i).filter((i) => !cerrados?.has(i));
  const grupos = filtrar(r, filtro);
  const hoy = r.parametros.hoy;
  // Las tiendas del ST llevan sus fechas; los pickings no
  const conFechas = vista === "recepcion" || vista === "transferencia";
  const fallos = simulacionesFallidas(r);
  return (
    <div className="st-det-caja" ref={caja} onMouseLeave={ocultar}>
      <div
        ref={zona}
        className="st-det-scroll st-arrastre"
        onScroll={ocultar}
        {...arrastre}
      >
        <table className={`st-det${menu ? " st-editable" : ""}`}>
          <thead>
            <tr>
              <th className="st-det-tienda">{TITULO[vista]} · tienda</th>
              {indices.map((i) => {
                const f = fechas[i];
                return (
                  <th
                    key={f}
                    className={`${f === hoy ? "hoy" : ""}${["sáb", "dom"].includes(diaSemana(f)) ? " finde" : ""}`}
                    onContextMenu={menu?.alaFecha(i)}
                    title={
                      menu
                        ? "Clic derecho: activar o desactivar este día en todas las tiendas"
                        : undefined
                    }
                  >
                    <span>{diaSemana(f)}</span>
                    {ddmm(f)}
                  </th>
                );
              })}
              {conFechas && <CabeceraFechas />}
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => (
              <Fragment key={g.nombre}>
                <tr className="st-det-grupo">
                  <td className="st-det-tienda">{g.nombre}</td>
                  <td colSpan={indices.length} />
                  {conFechas && <FechasVacias />}
                </tr>
                {g.tiendas.map((t) => {
                  const a = agendaDe(t, vista);
                  const sinAgenda = !a || !a.nombre;
                  return (
                    <tr key={t.codigo}>
                      <td
                        className="st-det-tienda"
                        title={
                          sinAgenda
                            ? "Sin agenda configurada"
                            : (a.error ??
                              `${a.nombre}${a.servicio ? ` · ${a.servicio}` : ""}`)
                        }
                      >
                        <span className="st-cod">{t.codigo}</span>
                        <span className="st-det-nombre">{t.nombre}</span>
                        {sinAgenda && (
                          <span className="st-det-sinmalla">sin agenda</span>
                        )}
                        {a?.error && (
                          <span className="st-det-error">no respondió</span>
                        )}
                        {!t.malla &&
                          (vista === "recepcion" ||
                            vista === "transferencia") && (
                            <span
                              className="st-det-sinmalla"
                              title="La tienda no está en la matriz base"
                            >
                              sin malla
                            </span>
                          )}
                      </td>
                      {indices.map((i) => {
                        const d = a?.dias[i] ?? null;
                        return (
                          <Celda
                            key={fechas[i]}
                            d={d}
                            evento={
                              !!d &&
                              "malla" in d &&
                              !!d.malla &&
                              d.malla !== r.malla.base
                            }
                            onEntrar={d ? mostrar(t, vista, i) : undefined}
                            onSalir={ocultar}
                            onMenu={menu?.alDia(t, i)}
                            pendiente={menu?.pendiente(t.codigo, i)}
                          />
                        );
                      })}
                      {conFechas && (
                        <CeldasFechas
                          f={t.fechas}
                          fallo={fallos.get(t.codigo)}
                        />
                      )}
                    </tr>
                  );
                })}
                <tr className="st-det-total">
                  <td className="st-det-tienda">Total {g.nombre}</td>
                  <Totales dias={g.totales[vista]} indices={indices} />
                  {conFechas && <FechasVacias />}
                </tr>
              </Fragment>
            ))}
            {!filtro.trim() && (
              <tr className="st-det-total general">
                <td className="st-det-tienda">Total general</td>
                <Totales dias={r.totales[vista]} indices={indices} />
                {conFechas && <FechasVacias />}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {punto && <Detalle p={punto} />}
    </div>
  );
}

/* ───────── Vista resumida, como el Excel ───────── */

const DIAS_RESUMEN = 15;

/**
 * Una tabla como las del Excel: utilizado, asignado y % por tienda y día, con
 * el total de cada grupo y el general. Todo desde hoy: la recepción, 15 días,
 * con la fecha teórica, la real y el desfase de cada tienda a la derecha; el
 * picking RT y DT, los días que se pidieron al actualizar.
 */
export function TablaResumen({
  r,
  filtro,
  tabla,
  ocultarCerrados = false,
  menu,
}: {
  r: ReporteSt;
  filtro: string;
  tabla: "recepcion" | "pickingRt" | "pickingDt";
  /** Sin los días en que ninguna tienda tiene la agenda abierta */
  ocultarCerrados?: boolean;
  /** RT y DT: el clic derecho en un día o en una fecha */
  menu?: MenuPickingSt;
}) {
  const { caja, punto, mostrar, ocultar } = useDetalle();
  const zona = useRef<HTMLDivElement>(null);
  const arrastre = useArrastreLateral(zona);
  const todas = r.grupos.flatMap((g) => g.tiendas);
  const fallos = simulacionesFallidas(r);
  const esRecepcion = tabla === "recepcion";
  const desde = Math.max(0, r.parametros.fechas.indexOf(r.parametros.hoy));
  const cerrados = ocultarCerrados ? diasCerrados(r, tabla) : null;
  const indices = r.parametros.fechas
    .map((_, i) => i)
    .slice(desde, esRecepcion ? desde + DIAS_RESUMEN : undefined)
    .filter((i) => !cerrados?.has(i));
  const fechas = indices.map((i) => r.parametros.fechas[i]);
  const dia = (t: TiendaReporteSt, i: number) =>
    agendaDe(t, tabla)?.dias[i] ?? null;
  const suma = (ts: TiendaReporteSt[], i: number) => {
    let a = 0,
      u = 0,
      n = 0;
    for (const t of ts) {
      const d = dia(t, i);
      if (!d?.activa) continue;
      a += d.asignado;
      u += d.utilizado;
      n++;
    }
    return n
      ? {
          asignado: a,
          utilizado: u,
          porcentaje: a ? Math.round((u / a) * 100) : null,
        }
      : null;
  };
  const grupos = filtrar(r, filtro);

  const celdas = (
    d: {
      asignado: number;
      utilizado: number;
      porcentaje: number | null;
      activa?: boolean;
    } | null,
    total: boolean,
    entrar?: (e: MouseEvent<HTMLElement>) => void,
    alMenu?: (e: MouseEvent<HTMLElement>) => void,
    pendiente = false,
  ): ReactNode => {
    if (!d)
      return (
        <>
          <td className="apagada" onContextMenu={alMenu}>
            —
          </td>
          <td className="apagada" onContextMenu={alMenu}>
            —
          </td>
          <td className="pct sep apagada" onContextMenu={alMenu}>
            —
          </td>
        </>
      );
    const cerrada = d.activa === false;
    const color = !total && !cerrada && d.porcentaje !== null;
    const clase = cerrada ? "apagada" : "";
    return (
      <>
        <td className={clase} onContextMenu={alMenu}>
          {nf(d.utilizado)}
        </td>
        <td className={`${clase}${pendiente ? " cambio-pendiente" : ""}`} onContextMenu={alMenu}>
          {nf(d.asignado)}
        </td>
        <td
          className={`pct sep ${clase}${color ? " con-calor" : ""}`}
          style={color ? { background: colorExcel(d.porcentaje!) } : undefined}
          onMouseEnter={entrar}
          onMouseLeave={ocultar}
          onContextMenu={alMenu}
        >
          {d.porcentaje === null ? "—" : `${d.porcentaje}%`}
        </td>
      </>
    );
  };

  return (
    <div className="st-res-caja" ref={caja} onMouseLeave={ocultar}>
      <div
        ref={zona}
        className="reporte-scroll st-scroll st-arrastre"
        onScroll={ocultar}
        {...arrastre}
      >
        <table
          className={`pivot st-pivot${menu ? " st-editable" : ""}`}
          style={{
            width: 230 + fechas.length * 182 + (esRecepcion ? ANCHO_FECHAS : 0),
          }}
        >
          <colgroup>
            <col style={{ width: 230 }} />
            {fechas.map((f) => (
              <Fragment key={f}>
                <col style={{ width: 62 }} />
                <col style={{ width: 62 }} />
                <col style={{ width: 58 }} />
              </Fragment>
            ))}
            {esRecepcion && (
              <>
                <col style={{ width: 88 }} />
                <col style={{ width: 88 }} />
                <col style={{ width: 66 }} />
              </>
            )}
          </colgroup>
          <thead>
            <tr>
              <th rowSpan={2} className="col-cd">
                {esRecepcion
                  ? "RECEPCIÓN ST"
                  : tabla === "pickingRt"
                    ? "PICKING RT"
                    : "PICKING DT"}
              </th>
              {fechas.map((f, k) => (
                <th
                  key={f}
                  colSpan={3}
                  className="sep"
                  onContextMenu={menu?.alaFecha(indices[k])}
                  title={
                    menu
                      ? "Clic derecho: activar o desactivar este día en todas las tiendas"
                      : undefined
                  }
                >
                  <small>{diaSemana(f)}</small>
                  {ddmm(f)}
                </th>
              ))}
              {esRecepcion && <CabeceraFechas filas={2} />}
            </tr>
            <tr>
              {fechas.map((f) => (
                <Fragment key={f}>
                  <th>UTIL.</th>
                  <th>ASIG.</th>
                  <th className="sep">%</th>
                </Fragment>
              ))}
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => (
              <Fragment key={g.nombre}>
                <tr className="st-grupo">
                  <td className="col-cd">{g.nombre}</td>
                  <td colSpan={fechas.length * 3} />
                  {esRecepcion && <FechasVacias />}
                </tr>
                {g.tiendas.map((t) => {
                  const a = agendaDe(t, tabla);
                  return (
                    <tr key={t.codigo}>
                      <td
                        className="col-cd st-tienda"
                        title={
                          !a ? "Sin agenda configurada" : (a.error ?? a.nombre)
                        }
                      >
                        <span className="st-cod">{t.codigo}</span>
                        <span className="st-nombre">{t.nombre}</span>
                      </td>
                      {indices.map((i) => {
                        const d = dia(t, i);
                        return (
                          <Fragment key={i}>
                            {celdas(
                              d,
                              false,
                              d ? mostrar(t, tabla, i) : undefined,
                              menu?.alDia(t, i),
                              menu?.pendiente(t.codigo, i),
                            )}
                          </Fragment>
                        );
                      })}
                      {esRecepcion && (
                        <CeldasFechas
                          f={t.fechas}
                          fallo={fallos.get(t.codigo)}
                        />
                      )}
                    </tr>
                  );
                })}
                <tr className="total">
                  <td className="col-total">Total {g.nombre}</td>
                  {indices.map((i) => (
                    <Fragment key={i}>
                      {celdas(suma(g.tiendas, i), true)}
                    </Fragment>
                  ))}
                  {esRecepcion && <FechasVacias />}
                </tr>
              </Fragment>
            ))}
            {!filtro.trim() && (
              <tr className="total st-general">
                <td className="col-total">Total general</td>
                {indices.map((i) => (
                  <Fragment key={i}>{celdas(suma(todas, i), true)}</Fragment>
                ))}
                {esRecepcion && <FechasVacias />}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {punto && <Detalle p={punto} />}
    </div>
  );
}

/* ───────── Las fechas de cada tienda, a la derecha de su fila (como el Excel) ───────── */

const ANCHO_FECHAS = 88 + 88 + 66;

/**
 * Teórica: Lead time para una venta de hoy, con la malla vinculada (y los
 * inventarios y feriados encima). Real: la del simulador. Desfase: la real
 * menos la teórica, en días. Lo demás (la malla, cuándo transfiere, por qué
 * falta una) va en el título de la celda.
 */
function CabeceraFechas({ filas = 1 }: { filas?: number }) {
  return (
    <>
      <th
        rowSpan={filas}
        className="st-fe teo"
        title="Lead time para una venta de hoy, con la malla vinculada y los inventarios y feriados"
      >
        F. teórica
      </th>
      <th rowSpan={filas} className="st-fe real" title="La del simulador">
        F. real
      </th>
      <th
        rowSpan={filas}
        className="st-fe dif"
        title="La real menos la teórica, en días"
      >
        Desfase
      </th>
    </>
  );
}
function FechasVacias() {
  return (
    <>
      <td className="st-fe teo" />
      <td className="st-fe real" />
      <td className="st-fe dif" />
    </>
  );
}
/**
 * Lo que dice Ripley, sin el JSON alrededor: de
 * `{"msg":"La obtención de prioridades ha fallado","data":…}` queda el `msg`.
 */
export function mensajeRipley(error: string): string {
  const msg = /"msg"\s*:\s*"([^"]+)"/.exec(error)?.[1];
  return msg ?? error;
}

/** Las tiendas cuya simulación falló, con su error */
export function simulacionesFallidas(r: ReporteSt): Map<string, string> {
  return new Map(
    r.cobertura.fallidas
      .filter((x) => x.agenda === "simulacion")
      .map((x) => [x.codigo, x.error]),
  );
}

function CeldasFechas({
  f,
  fallo,
}: {
  f: FechasTiendaSt;
  /** El error de la simulación: la fecha real y el desfase salen apagados */
  fallo?: string;
}) {
  const teo = [
    f.malla && `Malla ${f.malla}`,
    f.transferencia && `Transfiere el ${ddmm(f.transferencia)}`,
    f.recepcionTeorica && `Recepción teórica el ${ddmm(f.recepcionTeorica)}`,
    f.ajuste &&
      `Corrida por ${f.ajuste.tipo}: Lead time la daba el ${ddmm(f.ajuste.original)}`,
    f.avisoTeorica,
  ]
    .filter(Boolean)
    .join("\n");
  const real = fallo
    ? `La simulación falló: ${mensajeRipley(fallo)}\nEl detalle, en «Solicitudes».`
    : [f.agendaReal && `Agenda ${f.agendaReal}`, f.avisoReal]
        .filter(Boolean)
        .join("\n");
  return (
    <>
      <td className="st-fe teo" title={teo || undefined}>
        <Fecha iso={f.despachoTeorico} aviso={f.avisoTeorica} />
        {f.ajuste && (
          <i
            className="st-fe-ajuste"
            aria-label={
              f.ajuste.tipo === "inventario" ? "Inventario" : "Feriado"
            }
          />
        )}
      </td>
      {fallo ? (
        // La fecha real y el desfase, en una sola celda apagada
        <td className="st-fe real st-fe-apagado" colSpan={2} title={real}>
          <span className="st-fe-fallo">Apagado</span>
        </td>
      ) : (
        <>
          <td className="st-fe real" title={real || undefined}>
            <Fecha iso={f.despachoReal} aviso={f.avisoReal} />
          </td>
          <td className="st-fe dif">
            <Desfase dif={f.difReal} />
          </td>
        </>
      )}
    </>
  );
}
export function Fecha({
  iso,
  aviso,
}: {
  iso: string | null;
  aviso: string | null;
}) {
  if (!iso)
    return aviso ? (
      <span className="st-fe-falta">Falta</span>
    ) : (
      <span className="tenue">—</span>
    );
  return (
    <span className="st-fe-fecha">
      <small>{diaSemana(iso)}</small> {ddmm(iso)}
    </span>
  );
}
export function Desfase({ dif }: { dif: number | null }) {
  if (dif === null) return <span className="tenue">—</span>;
  const clase = dif === 0 ? "bien" : dif > 0 ? "mal" : "alerta";
  return <span className={`st-dif ${clase}`}>{dif > 0 ? `+${dif}` : dif}</span>;
}
