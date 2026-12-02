"use client";

import { useState } from "react";
import type { MenuPickingSt } from "@/componentes/st/editar-picking";
import {
  colorExcel,
  ddmm,
  Desfase,
  diasCerrados,
  diaSemana,
  Fecha,
  filtrar,
  mensajeRipley,
  simulacionesFallidas,
} from "@/componentes/st/vistas";
import type { DiaSt, ReporteSt, TablaSt } from "@/lib/api/rutas";
import { nf } from "@/lib/formato";

/*
 * El Reporte ST en el celular. Las tablas de escritorio (días a lo ancho, la
 * tienda y las fechas fijas a los lados) no caben: aquí, como en el reporte de
 * CDs, se ve un día a la vez con una ficha por grupo y sus tiendas en filas.
 * En el ST, además, las fechas (teórica, real y desfase) van en su propia
 * pestaña. La imagen sigue saliendo de las tablas de escritorio.
 */

const FECHAS = "fechas";
type Elegido = number | typeof FECHAS;

/** Utilizado, asignado y % de los días abiertos */
function suma(dias: (DiaSt | null)[]) {
  let u = 0;
  let a = 0;
  let abiertas = 0;
  for (const d of dias) {
    if (!d?.activa) continue;
    u += d.utilizado;
    a += d.asignado;
    abiertas++;
  }
  return { u, a, abiertas, pct: a > 0 ? Math.round((u / a) * 100) : null };
}

function Calor({ pct, apagado }: { pct: number | null; apagado?: boolean }) {
  if (pct === null) return <span className="pm-inactiva">—</span>;
  if (apagado) return <span className="pm-inactiva">{pct}%</span>;
  return (
    <span className="pm-calor" style={{ background: colorExcel(pct) }}>
      {pct}%
    </span>
  );
}

function Tienda({ codigo, nombre }: { codigo: string; nombre: string }) {
  return (
    <>
      <span className="st-pm-nombre">{nombre}</span>
      <small className="st-pm-cod">{codigo}</small>
    </>
  );
}

export function VistaMovilSt({
  r,
  tabla,
  filtro,
  ocultarCerrados = false,
  menu,
}: {
  r: ReporteSt;
  tabla: TablaSt;
  filtro: string;
  ocultarCerrados?: boolean;
  /** RT y DT: mantener pulsado un día (o la fecha) abre el menú para cambiarlo */
  menu?: MenuPickingSt;
}) {
  const conFechas = tabla === "recepcion" || tabla === "transferencia";
  const fechas = r.parametros.fechas;
  const desde = Math.max(0, fechas.indexOf(r.parametros.hoy));
  const cerrados = ocultarCerrados ? diasCerrados(r, tabla) : null;
  const indices = fechas
    .map((_, i) => i)
    .filter((i) => i >= desde && !cerrados?.has(i));
  const primero: Elegido = conFechas ? FECHAS : (indices[0] ?? 0);
  const [elegido, setElegido] = useState<Elegido>(primero);
  const actual: Elegido =
    elegido === FECHAS
      ? conFechas
        ? FECHAS
        : primero
      : indices.includes(elegido)
        ? elegido
        : primero;
  const grupos = filtrar(r, filtro);
  const fallos = simulacionesFallidas(r);
  const todas = grupos.flatMap((g) => g.tiendas);

  if (!grupos.length)
    return (
      <p className="st-pm-vacio">Ninguna tienda coincide con la búsqueda.</p>
    );

  return (
    <div className="st-pm">
      <div className="pm-dias" role="tablist" aria-label="Qué ver">
        {conFechas && (
          <button
            type="button"
            role="tab"
            aria-selected={actual === FECHAS}
            onClick={() => setElegido(FECHAS)}
          >
            <small>Lead time</small>
            <b>Fechas</b>
          </button>
        )}
        {indices.map((i) => (
          <button
            key={fechas[i]}
            type="button"
            role="tab"
            aria-selected={actual === i}
            className={fechas[i] === r.parametros.hoy ? "hoy" : undefined}
            onClick={() => setElegido(i)}
            onContextMenu={menu?.alaFecha(i)}
          >
            <small>{diaSemana(fechas[i])}</small>
            <b>{ddmm(fechas[i])}</b>
          </button>
        ))}
      </div>

      {actual === FECHAS
        ? grupos.map((g) => (
            <section key={g.nombre} className="pm-cd">
              <header>
                <div>
                  <b>{g.nombre}</b>
                  <small>
                    {g.tiendas.length}{" "}
                    {g.tiendas.length === 1 ? "tienda" : "tiendas"}
                  </small>
                </div>
              </header>
              <table className="pm-tabla st-pm-tabla fechas">
                <thead>
                  <tr>
                    <th>Tienda</th>
                    <th>Teórica</th>
                    <th>Real</th>
                    <th>Desf.</th>
                  </tr>
                </thead>
                <tbody>
                  {g.tiendas.map((t) => {
                    const f = t.fechas;
                    const fallo = fallos.get(t.codigo);
                    return (
                      <tr key={t.codigo}>
                        <td>
                          <Tienda codigo={t.codigo} nombre={t.nombre} />
                        </td>
                        <td>
                          <Fecha
                            iso={f.despachoTeorico}
                            aviso={f.avisoTeorica}
                          />
                        </td>
                        {fallo ? (
                          <td
                            colSpan={2}
                            className="st-pm-apagado"
                            title={`La simulación falló: ${mensajeRipley(fallo)}`}
                          >
                            Apagado
                          </td>
                        ) : (
                          <>
                            <td>
                              <Fecha iso={f.despachoReal} aviso={f.avisoReal} />
                            </td>
                            <td>
                              <Desfase dif={f.difReal} />
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          ))
        : (() => {
            const i = actual;
            const general = suma(todas.map((t) => t[tabla]?.dias[i] ?? null));
            return (
              <>
                {grupos.map((g) => {
                  const total = suma(
                    g.tiendas.map((t) => t[tabla]?.dias[i] ?? null),
                  );
                  return (
                    <section key={g.nombre} className="pm-cd">
                      <header>
                        <div>
                          <b>{g.nombre}</b>
                          <small>
                            {nf(total.u)} de {nf(total.a)} · {total.abiertas}{" "}
                            {total.abiertas === 1 ? "abierta" : "abiertas"}
                          </small>
                        </div>
                        <Calor pct={total.pct} />
                      </header>
                      <table className="pm-tabla st-pm-tabla">
                        <thead>
                          <tr>
                            <th>Tienda</th>
                            <th>Util.</th>
                            <th>Asig.</th>
                            <th>%</th>
                          </tr>
                        </thead>
                        <tbody>
                          {g.tiendas.map((t) => {
                            const d = t[tabla]?.dias[i] ?? null;
                            const cerrada = !d || !d.activa;
                            return (
                              <tr
                                key={t.codigo}
                                className={cerrada ? "apagada" : undefined}
                                onContextMenu={menu?.alDia(t, i)}
                                title={
                                  !d
                                    ? "Sin este día en la agenda"
                                    : !d.activa
                                      ? "Día desactivado"
                                      : undefined
                                }
                              >
                                <td>
                                  <Tienda codigo={t.codigo} nombre={t.nombre} />
                                </td>
                                <td>{d ? nf(d.utilizado) : "—"}</td>
                                <td>{d ? nf(d.asignado) : "—"}</td>
                                <td>
                                  <Calor
                                    pct={d?.porcentaje ?? null}
                                    apagado={cerrada}
                                  />
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </section>
                  );
                })}
                {!filtro.trim() && grupos.length > 1 && (
                  <section className="pm-cd st-pm-general">
                    <header>
                      <div>
                        <b>Total general</b>
                        <small>
                          {nf(general.u)} de {nf(general.a)} ·{" "}
                          {general.abiertas}{" "}
                          {general.abiertas === 1 ? "abierta" : "abiertas"}
                        </small>
                      </div>
                      <Calor pct={general.pct} />
                    </header>
                  </section>
                )}
              </>
            );
          })()}
    </div>
  );
}
