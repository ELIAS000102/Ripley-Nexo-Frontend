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
const diaSemana = (iso: string) =>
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
 * tablas, se arma un reporte con sus grupos y sus tiendas. Un reporte de antes
 * de la versión 3 no los trae: null.
 */
export function dePicking(
  r: ReporteSt,
  tabla: TablaPickingSt,
): ReporteSt | null {
  const p = r.picking?.[tabla];
  if (!p) return null;
  const hoy = r.parametros.hoy;
  return {
    ...r,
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
            recepcionDesde: hoy,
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

/* ───────── Vista detallada ───────── */

function Celda({
  d,
  detalle,
  onEntrar,
  onSalir,
  evento,
}: {
  d: DiaSt | null | undefined;
  detalle: boolean;
  onEntrar?: (e: MouseEvent<HTMLElement>) => void;
  onSalir?: () => void;
  evento?: boolean;
}) {
  if (!d)
    return (
      <td className="st-c vacia">
        <b>—</b>
      </td>
    );
  const cerrada = !d.activa;
  return (
    <td
      className={`st-c${cerrada ? " cerrada" : ""}${evento ? " evento" : ""}`}
      style={
        !cerrada && d.porcentaje !== null
          ? { background: colorExcel(d.porcentaje) }
          : undefined
      }
      onMouseEnter={onEntrar}
      onMouseLeave={onSalir}
    >
      <b>{nf(d.disponible)}</b>
      {detalle && (
        <small>
          {nf(d.utilizado)} / {nf(d.asignado)}
        </small>
      )}
    </td>
  );
}
function CeldaTotal({ d, detalle }: { d: TotalDiaSt; detalle: boolean }) {
  if (!d.abiertas)
    return (
      <td className="st-c total vacia">
        <b>—</b>
      </td>
    );
  return (
    <td className="st-c total">
      <b>{nf(d.disponible)}</b>
      {detalle && (
        <small>
          {nf(d.utilizado)} / {nf(d.asignado)}
        </small>
      )}
    </td>
  );
}

export function VistaDetallada({
  r,
  vista,
  detalle,
  filtro,
}: {
  r: ReporteSt;
  vista: TablaSt;
  detalle: boolean;
  filtro: string;
}) {
  const { caja, punto, mostrar, ocultar } = useDetalle();
  const fechas = r.parametros.fechas;
  const grupos = filtrar(r, filtro);
  const hoy = r.parametros.hoy;
  return (
    <div className="st-det-caja" ref={caja} onMouseLeave={ocultar}>
      <div className="st-det-scroll" onScroll={ocultar}>
        <table className={`st-det${detalle ? " con-detalle" : ""}`}>
          <thead>
            <tr>
              <th className="st-det-tienda">{TITULO[vista]} · tienda</th>
              {fechas.map((f) => (
                <th
                  key={f}
                  className={`${f === hoy ? "hoy" : ""}${["sáb", "dom"].includes(diaSemana(f)) ? " finde" : ""}`}
                >
                  <span>{diaSemana(f)}</span>
                  {ddmm(f)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => (
              <Fragment key={g.nombre}>
                <tr className="st-det-grupo">
                  <td className="st-det-tienda">{g.nombre}</td>
                  <td colSpan={fechas.length} />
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
                      {fechas.map((f, i) => {
                        const d = a?.dias[i] ?? null;
                        return (
                          <Celda
                            key={f}
                            d={d}
                            detalle={detalle}
                            evento={
                              !!d &&
                              "malla" in d &&
                              !!d.malla &&
                              d.malla !== r.malla.base
                            }
                            onEntrar={d ? mostrar(t, vista, i) : undefined}
                            onSalir={ocultar}
                          />
                        );
                      })}
                    </tr>
                  );
                })}
                <tr className="st-det-total">
                  <td className="st-det-tienda">Total {g.nombre}</td>
                  {(g.totales[vista] ?? []).map((d) => (
                    <CeldaTotal key={d.fecha} d={d} detalle={detalle} />
                  ))}
                </tr>
              </Fragment>
            ))}
            {!filtro.trim() && (
              <tr className="st-det-total general">
                <td className="st-det-tienda">Total general</td>
                {(r.totales[vista] ?? []).map((d) => (
                  <CeldaTotal key={d.fecha} d={d} detalle={detalle} />
                ))}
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
const DIAS_PICKING = 7;

/**
 * Una tabla como las del Excel: utilizado, asignado y % por tienda y día, con
 * el total de cada grupo y el general. La recepción, 15 días desde el primero
 * que se lee (antes del de cada tienda, vacío); el picking RT y DT, 7 desde hoy.
 */
export function TablaResumen({
  r,
  filtro,
  tabla,
}: {
  r: ReporteSt;
  filtro: string;
  tabla: "recepcion" | "pickingRt" | "pickingDt";
}) {
  const { caja, punto, mostrar, ocultar } = useDetalle();
  const todas = r.grupos.flatMap((g) => g.tiendas);
  const esRecepcion = tabla === "recepcion";
  const primero = esRecepcion
    ? todas.reduce(
        (m, t) => (t.recepcionDesde < m ? t.recepcionDesde : m),
        todas[0]?.recepcionDesde ?? r.parametros.hoy,
      )
    : r.parametros.hoy;
  const desde = Math.max(0, r.parametros.fechas.indexOf(primero));
  const indices = r.parametros.fechas
    .map((_, i) => i)
    .slice(desde, desde + (esRecepcion ? DIAS_RESUMEN : DIAS_PICKING));
  const fechas = indices.map((i) => r.parametros.fechas[i]);
  const dia = (t: TiendaReporteSt, i: number) =>
    esRecepcion && r.parametros.fechas[i] < t.recepcionDesde
      ? null
      : (agendaDe(t, tabla)?.dias[i] ?? null);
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
  ): ReactNode => {
    if (!d)
      return (
        <>
          <td className="apagada">—</td>
          <td className="apagada">—</td>
          <td className="pct sep apagada">—</td>
        </>
      );
    const cerrada = d.activa === false;
    const color = !total && !cerrada && d.porcentaje !== null;
    const clase = cerrada ? "apagada" : "";
    return (
      <>
        <td className={clase}>{nf(d.utilizado)}</td>
        <td className={clase}>{nf(d.asignado)}</td>
        <td
          className={`pct sep ${clase}${color ? " con-calor" : ""}`}
          style={color ? { background: colorExcel(d.porcentaje!) } : undefined}
          onMouseEnter={entrar}
          onMouseLeave={ocultar}
        >
          {d.porcentaje === null ? "—" : `${d.porcentaje}%`}
        </td>
      </>
    );
  };

  return (
    <div className="st-res-caja" ref={caja} onMouseLeave={ocultar}>
      <div className="reporte-scroll st-scroll" onScroll={ocultar}>
        <table
          className="pivot st-pivot"
          style={{ width: 230 + fechas.length * 182 }}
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
              {fechas.map((f) => (
                <th key={f} colSpan={3} className="sep">
                  <small>{diaSemana(f)}</small>
                  {ddmm(f)}
                </th>
              ))}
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
                            )}
                          </Fragment>
                        );
                      })}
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
                </tr>
              </Fragment>
            ))}
            {!filtro.trim() && (
              <tr className="total st-general">
                <td className="col-total">Total general</td>
                {indices.map((i) => (
                  <Fragment key={i}>{celdas(suma(todas, i), true)}</Fragment>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {punto && <Detalle p={punto} />}
    </div>
  );
}

/** Lo que separa la real de la teórica */
function Diferencia({ dif }: { dif: number | null }) {
  if (dif === null) return <span className="tenue">—</span>;
  const clase = dif === 0 ? "bien" : dif > 0 ? "mal" : "alerta";
  return (
    <span className={`st-dif ${clase}`}>
      {dif === 0
        ? "A tiempo"
        : `${dif > 0 ? "+" : ""}${dif} ${Math.abs(dif) === 1 ? "día" : "días"}`}
    </span>
  );
}
function Ajuste({ f }: { f: FechasTiendaSt }) {
  if (!f.ajuste) return null;
  return (
    <span
      className={`st-ajuste ${f.ajuste.tipo}`}
      title={`Lead time la daba el ${ddmm(f.ajuste.original)}, en ${f.ajuste.tipo} del ${ddmm(f.ajuste.desde)} al ${ddmm(f.ajuste.hasta)}`}
    >
      {f.ajuste.tipo === "inventario" ? "Inventario" : "Feriado"}
    </span>
  );
}

/** La fecha teórica (Lead time) frente a la real (simulador), tienda por tienda */
export function TablaFechas({ r, filtro }: { r: ReporteSt; filtro: string }) {
  const fecha = (iso: string | null) =>
    iso ? (
      <span className="st-fecha">
        <small>{diaSemana(iso)}</small> {ddmm(iso)}
      </span>
    ) : (
      <span className="tenue">—</span>
    );
  return (
    <div className="st-fechas-caja">
      <table className="dias st-fechas">
        <thead>
          <tr>
            <th>Tienda</th>
            <th>Matriz</th>
            <th>Transfiere</th>
            <th>Recepción teórica</th>
            <th>Despacho teórico</th>
            <th>Despacho real</th>
            <th>Diferencia</th>
            <th className="der">Lead time</th>
          </tr>
        </thead>
        <tbody>
          {filtrar(r, filtro).map((g) => (
            <Fragment key={g.nombre}>
              <tr className="st-fechas-grupo">
                <td colSpan={8}>{g.nombre}</td>
              </tr>
              {g.tiendas.map((t) => {
                const f = t.fechas;
                return (
                  <tr key={t.codigo}>
                    <td>
                      <span className="st-cod">{t.codigo}</span> {t.nombre}
                    </td>
                    <td>
                      {f.malla ? (
                        <span className="st-malla">{f.malla}</span>
                      ) : (
                        <span className="tenue">—</span>
                      )}
                    </td>
                    <td>{fecha(f.transferencia)}</td>
                    <td>
                      {fecha(f.recepcionTeorica)} <Ajuste f={f} />
                    </td>
                    <td>
                      {fecha(f.despachoTeorico)}
                      {f.avisoTeorica && (
                        <small className="st-aviso">{f.avisoTeorica}</small>
                      )}
                    </td>
                    <td>
                      {fecha(f.despachoReal)}
                      {f.agendaReal && f.despachoReal && (
                        <small className="st-agenda">{f.agendaReal}</small>
                      )}
                      {f.avisoReal && (
                        <small className="st-aviso">{f.avisoReal}</small>
                      )}
                    </td>
                    <td>
                      <Diferencia dif={f.difReal} />
                    </td>
                    <td className="der">
                      {f.ltDias === null ? (
                        <span className="tenue">—</span>
                      ) : (
                        `${f.ltDias} ${f.ltDias === 1 ? "día" : "días"}`
                      )}
                    </td>
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
