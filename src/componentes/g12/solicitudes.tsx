"use client";

import { useMemo, useRef } from "react";
import { Flotante, useFlotante } from "../flotante";
import { Segmento } from "../controles";
import { Icono } from "../icono";
import type { AgendaSolicitud, SolicitudesG12, TipoSolicitud } from "@/lib/api/rutas";
import { deIso, fechaHora, nf } from "@/lib/formato";
import { pngDe } from "@/lib/imagen";

/*
 * Los tres cuadros de la hoja RS_SOLICITUDES del Excel: los días de agenda que
 * pasan su umbral, para pedir más capacidad. Cada cuadro tiene sus filtros
 * (rango, jornada, fecha y clúster, de selección múltiple) y se copia como
 * imagen. A la derecha, la agenda elegida con todos los días de su ventana.
 */

export const NOMBRE_TIPO_SOL: Record<TipoSolicitud, string> = { picking: "Picking", recepcion: "Recepción", despacho: "Despacho" };
export const TITULO_SOL: Record<TipoSolicitud, string> = { picking: "SOLICITUDES - PICKING MATRIX:", recepcion: "SOLICITUDES - RECEPCIÓN MATRIX:", despacho: "SOLICITUDES - DESPACHO MATRIX:" };
const TIPOS: TipoSolicitud[] = ["picking", "recepcion", "despacho"];
const RANGOS = ["4. 100%+", "3. 80-99%", "2. 50-79%", "1. < 50%"];
type ClaveFiltro = "rangos" | "jornadas" | "fechas" | "clusters";
const FILTROS: { clave: ClaveFiltro; etiqueta: string; campo: "rango" | "jornada" | "fecha" | "cluster"; todos: string }[] = [
  { clave: "rangos", etiqueta: "RANGO_%", campo: "rango", todos: "(Todos)" },
  { clave: "jornadas", etiqueta: "JORNADA", campo: "jornada", todos: "(Todas)" },
  { clave: "fechas", etiqueta: "FECHA", campo: "fecha", todos: "(Todas)" },
  { clave: "clusters", etiqueta: "CLÚSTER", campo: "cluster", todos: "(Todos)" },
];
export type FiltrosSol = Record<TipoSolicitud, Record<ClaveFiltro, string[] | null>>;
export const filtrosVacios = (): FiltrosSol => Object.fromEntries(TIPOS.map((t) => [t, { rangos: null, jornadas: null, fechas: null, clusters: null }])) as FiltrosSol;

export interface EstadoSol {
  tipo: TipoSolicitud;
  buscar: string;
  filtros: FiltrosSol;
  elegida: Partial<Record<TipoSolicitud, string>>;
}

interface FilaSol {
  fecha: string;
  utilizado: number;
  asignado: number;
  disponible: number;
  porcentaje: number | null;
  rango: string;
  cluster: string;
  jornada: string;
  codigo: string;
  nombre: string;
  zona: string | null;
  agenda: string | null;
  clave: string;
}

const claseRango = (r: string) => (({ "4. 100%+": "r4", "3. 80-99%": "r3", "2. 50-79%": "r2" }) as Record<string, string>)[r] ?? "r1";
const rangoDe = (p: number) => (p >= 100 ? "4. 100%+" : p >= 80 ? "3. 80-99%" : p >= 50 ? "2. 50-79%" : "1. < 50%");
const fechaCorta = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const diaSemana = (iso: string) => deIso(iso).toLocaleDateString("es-PE", { weekday: "short" }).replace(".", "");
const textoValor = (clave: ClaveFiltro, v: string) => (clave === "fechas" ? `${diaSemana(v)} ${fechaCorta(v).slice(0, 5)}` : v);
const claveAgenda = (a: AgendaSolicitud) => [a.tipo, a.codigo, a.servicio ?? "", a.zona ?? "", a.agenda ?? ""].join("|");
export const umbralDe = (s: SolicitudesG12, tipo: TipoSolicitud) => Math.round((s.umbrales?.[tipo] ?? 0) * 100);

/** Las filas de un cuadro (una por agenda y día a solicitar), con la búsqueda pero sin sus filtros */
function todasFilas(s: SolicitudesG12, tipo: TipoSolicitud, buscar: string): FilaSol[] {
  const q = buscar.trim().toLowerCase();
  const filas: FilaSol[] = [];
  for (const a of s.filas) {
    if (a.tipo !== tipo || a.error) continue;
    if (q && !`${a.nombre} ${a.codigo} ${a.agenda ?? ""} ${a.zona ?? ""}`.toLowerCase().includes(q)) continue;
    for (const d of a.dias) if (d.estado === "solicitar") filas.push({ ...d, cluster: a.cluster, jornada: a.servicio ?? "", codigo: a.codigo, nombre: a.nombre, zona: a.zona, agenda: a.agenda, clave: claveAgenda(a) });
  }
  const orden: Record<string, number> = { LIMA: 0, PROVINCIA: 1 };
  return filas.sort((x, y) => (orden[x.cluster] ?? 9) - (orden[y.cluster] ?? 9) || x.jornada.localeCompare(y.jornada) || x.nombre.localeCompare(y.nombre) || String(x.zona ?? "").localeCompare(String(y.zona ?? "")) || x.fecha.localeCompare(y.fecha));
}
const pasa = (f: FiltrosSol[TipoSolicitud], x: FilaSol) => FILTROS.every((k) => f[k.clave] === null || f[k.clave]!.includes(x[k.campo]));
export const filasCuadro = (s: SolicitudesG12, tipo: TipoSolicitud, e: EstadoSol) => todasFilas(s, tipo, e.buscar).filter((x) => pasa(e.filtros[tipo], x));

export function Solicitudes({ s, e, setE }: { s: SolicitudesG12; e: EstadoSol; setE: (fn: (e: EstadoSol) => EstadoSol) => void }) {
  const tipo = e.tipo;
  const todas = useMemo(() => todasFilas(s, tipo, e.buscar), [s, tipo, e.buscar]);
  const filas = todas.filter((x) => pasa(e.filtros[tipo], x));
  const umbral = umbralDe(s, tipo);
  const despacho = tipo === "despacho";
  const hayFiltro = FILTROS.some((f) => e.filtros[tipo][f.clave] !== null);

  // Cifras con los filtros de cada cuadro
  const visibles = TIPOS.flatMap((t) => filasCuadro(s, t, e));
  const sinLeer = s.filas.filter((a) => a.error);
  const sinCapacidad = s.filas.reduce((t, a) => t + a.dias.filter((d) => d.estado === "sin_capacidad").length, 0);

  // La agenda elegida: por defecto, la más ocupada
  const claves = new Set(filas.map((x) => x.clave));
  const elegida = e.elegida[tipo] && claves.has(e.elegida[tipo]!) ? e.elegida[tipo]! : filas.length ? filas.reduce((a, b) => ((b.porcentaje ?? 0) > (a.porcentaje ?? 0) ? b : a)).clave : null;

  const valoresDe = (f: (typeof FILTROS)[number]) => {
    const v = [...new Set(todas.map((x) => x[f.campo]).filter(Boolean))];
    return f.clave === "rangos" ? RANGOS.filter((r) => v.includes(r)) : f.clave === "clusters" ? ["LIMA", "PROVINCIA"].filter((c) => v.includes(c)) : v.sort();
  };
  const ponerFiltro = (clave: ClaveFiltro, valores: string[] | null, todosLosValores: string[]) =>
    setE((x) => ({ ...x, filtros: { ...x.filtros, [tipo]: { ...x.filtros[tipo], [clave]: valores === null || valores.length === todosLosValores.length ? null : valores } } }));

  const pct = (p: number | null, r: string) =>
    p === null ? (
      <td className="pc">—</td>
    ) : (
      <td className="pc">
        <span className={`g12-sol-pct ${claseRango(r)}`}>{Math.round(p)}%</span>
      </td>
    );
  const total = (lista: FilaSol[], etiqueta: string, clase: string) => {
    const u = lista.reduce((t, x) => t + x.utilizado, 0), a = lista.reduce((t, x) => t + x.asignado, 0), d = lista.reduce((t, x) => t + x.disponible, 0);
    const p = a > 0 ? (u / a) * 100 : null;
    return (
      <tr className={clase} key={etiqueta}>
        <td colSpan={4}>{etiqueta}</td>
        <td className="nu">{nf(u)}</td>
        <td className="nu">{nf(a)}</td>
        <td className="nu">{nf(d)}</td>
        {pct(p, p === null ? "" : rangoDe(p))}
      </tr>
    );
  };

  const cuerpo: React.ReactNode[] = [];
  for (const cluster of [...new Set(filas.map((x) => x.cluster))]) {
    const grupo = filas.filter((x) => x.cluster === cluster);
    grupo.forEach((x, i) =>
      cuerpo.push(
        <tr key={`${x.clave}-${x.fecha}`} data-agenda={x.clave} className={x.clave === elegida ? "elegida" : ""} onClick={() => setE((s0) => ({ ...s0, elegida: { ...s0.elegida, [tipo]: x.clave } }))}>
          {i === 0 && (
            <td className="cl" rowSpan={grupo.length}>
              <span>{cluster}</span>
            </td>
          )}
          <td className="jo">
            <span className="g12-sol-jornada">{x.jornada || "—"}</span>
          </td>
          <td className="no" title={x.agenda ?? ""}>
            {x.nombre}
            {despacho && <small>{[x.codigo, x.zona].filter(Boolean).join(" · ")}</small>}
          </td>
          <td className="fe">{fechaCorta(x.fecha)}</td>
          <td className="nu">{nf(x.utilizado)}</td>
          <td className="nu">{nf(x.asignado)}</td>
          <td className={`nu${x.disponible <= 0 ? " cero" : ""}`}>{nf(x.disponible)}</td>
          {pct(x.porcentaje, x.rango)}
        </tr>,
      ),
    );
    cuerpo.push(total(grupo, `Total ${cluster}`, "subtotal"));
  }
  if (filas.length) cuerpo.push(total(filas, "Total general", "total"));

  const porRango = RANGOS.slice(0, 3)
    .map((r) => [r, filas.filter((x) => x.rango === r).length] as const)
    .filter(([, n]) => n);

  return (
    <>
      <div className="g12-sol-arriba">
        <Segmento
          etiqueta="Cuadro de solicitudes"
          valor={tipo}
          onCambio={(t) => setE((x) => ({ ...x, tipo: t }))}
          opciones={TIPOS.map((t) => {
            const n = filasCuadro(s, t, e).length;
            return {
              valor: t,
              texto: (
                <>
                  {NOMBRE_TIPO_SOL[t]}
                  <span className={`g12-sel-cuenta${n ? " hay" : ""}`}>{n}</span>
                </>
              ),
            };
          })}
          id="s-selector"
        />
        <div className="kpis">
          <div className="kpi" style={{ ["--k" as string]: "var(--mal)" }}>
            <span>Días a solicitar</span>
            <b>{nf(visibles.length)}</b>
            <small>en los tres cuadros</small>
          </div>
          <div className="kpi" style={{ ["--k" as string]: "var(--mal)" }}>
            <span>Llenos (100 %+)</span>
            <b>{nf(visibles.filter((x) => x.rango === "4. 100%+").length)}</b>
          </div>
          <div className="kpi" style={{ ["--k" as string]: "var(--alerta)" }}>
            <span>Agendas sin leer</span>
            <b>{sinLeer.length}</b>
          </div>
          <div className="kpi" style={{ ["--k" as string]: "var(--tenue)" }}>
            <span>Días sin capacidad</span>
            <b>{sinCapacidad}</b>
            <small>se avisan, no se piden</small>
          </div>
        </div>
      </div>

      <section className="bloque g12-sol g12-entra">
        <div className="g12-sol-cab">
          <h3>{TITULO_SOL[tipo]}</h3>
          <span className={`etiqueta ${filas.length ? "mal" : "neutra"}`}>
            {nf(filas.length)} {filas.length === 1 ? "día" : "días"}
          </span>
          <span className="g12-sol-umbral">umbral &gt; {umbral} %</span>
          <span className="g12-sol-rangos">
            {porRango.map(([r, n]) => (
              <span key={r} className={claseRango(r)}>
                <i />
                {r.replace(/^\d\.\s*/, "")} <b>{n}</b>
              </span>
            ))}
          </span>
          <span style={{ flex: 1 }} />
          {hayFiltro && (
            <button type="button" className="btn fantasma chico" onClick={() => setE((x) => ({ ...x, filtros: { ...x.filtros, [tipo]: filtrosVacios()[tipo] } }))}>
              Quitar filtros
            </button>
          )}
        </div>
        <div className="g12-sol-cuerpo">
          <div className="g12-sol-izq" id="s-imagen">
            <table className="g12-sol-filtro">
              <tbody>
                {[0, 2].map((k) => (
                  <tr key={k}>
                    {FILTROS.slice(k, k + 2).map((f) => {
                      const valores = valoresDe(f);
                      return [
                        <th key={`${f.clave}t`}>{f.etiqueta}</th>,
                        <td key={`${f.clave}v`}>
                          <FiltroMulti
                            etiqueta={f.etiqueta}
                            todos={f.todos}
                            valores={valores}
                            texto={(v) => textoValor(f.clave, v)}
                            cuenta={(v) => todas.filter((x) => x[f.campo] === v).length}
                            elegidos={e.filtros[tipo][f.clave]}
                            onCambio={(sel) => ponerFiltro(f.clave, sel, valores)}
                          />
                        </td>,
                      ];
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="g12-sol-tabla-caja">
              <table className={`g12-sol-tabla${despacho ? " despacho" : ""}`}>
                <thead>
                  <tr>
                    <th className="cl">CLÚSTER</th>
                    <th className="jo">JORNADA</th>
                    <th className="no">{despacho ? "OPL · ZONA" : "TIENDA"}</th>
                    <th className="fe">FECHA</th>
                    <th className="nu">UTILIZADO</th>
                    <th className="nu">ASIGNADO</th>
                    <th className="nu">DISPONIBLE</th>
                    <th className="pc">( % )</th>
                  </tr>
                </thead>
                <tbody>
                  {filas.length ? (
                    cuerpo
                  ) : (
                    <tr>
                      <td colSpan={8} className="vacio">
                        {hayFiltro ? "Ningún día con estos filtros." : `Ningún día pasa el ${umbral} %.`}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          <Detalle s={s} tipo={tipo} filas={filas} elegida={elegida} umbral={umbral} />
        </div>
      </section>

      {sinLeer.length > 0 && (
        <section className="bloque g12-sol-errores">
          <div className="g12-sol-errores-cab">
            <h3>No se pudieron leer</h3>
            <span className="etiqueta mal">{sinLeer.length}</span>
            <span className="apagado">Revisa su código, servicio o zona en la configuración de Solicitudes.</span>
          </div>
          {sinLeer.map((a, k) => (
            <div className="g12-sol-error" key={k}>
              <span className="etiqueta neutra">{NOMBRE_TIPO_SOL[a.tipo]}</span>
              <b>{a.nombre}</b>
              <span className="op-cod">
                {a.codigo}
                {a.servicio ? ` · ${a.servicio}` : ""}
              </span>
              <span className="g12-sol-error-motivo">{a.error}</span>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

/** A la derecha: la agenda elegida, con todos los días de su ventana */
function Detalle({ s, tipo, filas, elegida, umbral }: { s: SolicitudesG12; tipo: TipoSolicitud; filas: FilaSol[]; elegida: string | null; umbral: number }) {
  const a = s.filas.find((x) => claveAgenda(x) === elegida);
  if (!a || !filas.length)
    return (
      <aside className="g12-sol-detalle vacio">
        <p className="apagado">Elige una fila para ver su agenda.</p>
      </aside>
    );
  const aPedir = filas.filter((x) => x.clave === elegida);
  const pedir = new Set(aPedir.map((x) => x.fecha));
  const dias = [...a.dias].sort((x, y) => x.fecha.localeCompare(y.fecha));
  const conPct = dias.filter((d) => d.porcentaje !== null);
  const maximo = conPct.length ? Math.max(...conPct.map((d) => d.porcentaje!)) : null;
  const minimo = aPedir.length ? Math.min(...aPedir.map((x) => x.disponible)) : null;
  return (
    <aside className="g12-sol-detalle" aria-label="Agenda elegida">
      <div className="g12-sol-det-cab">
        <span className="g12-sol-det-tipo">
          {NOMBRE_TIPO_SOL[tipo]}
          {a.servicio ? ` · ${a.servicio}` : ""}
        </span>
        <b>{a.nombre}</b>
        <div className="g12-sol-chips">
          <span>
            {tipo === "despacho" ? "OPL" : "Código"} {a.codigo}
          </span>
          <span>{a.cluster}</span>
          {a.zona && <span>{a.zona}</span>}
        </div>
      </div>
      <div className="g12-sol-cifras">
        <div className={`g12-sol-cifra${aPedir.length ? " mal" : ""}`}>
          <b>{aPedir.length}</b>
          <span>{aPedir.length === 1 ? "día" : "días"} a solicitar</span>
        </div>
        <div className={`g12-sol-cifra${maximo !== null && maximo >= 100 ? " mal" : maximo !== null && maximo >= 80 ? " alerta" : ""}`}>
          <b>{maximo === null ? "—" : `${Math.round(maximo)}%`}</b>
          <span>ocupación más alta</span>
        </div>
        <div className={`g12-sol-cifra${minimo !== null && minimo <= 0 ? " mal" : ""}`}>
          <b>{minimo === null ? "—" : nf(minimo)}</b>
          <span>lo que menos queda</span>
        </div>
      </div>
      <div className="g12-sol-agenda">
        <Icono nombre="calendario" />
        <div>
          <span>{a.agenda ?? "—"}</span>
          {a.agendaId && <small>id {a.agendaId}</small>}
        </div>
      </div>
      <div className="g12-sol-det-tit">
        <span>Su ventana · {dias.length} días</span>
        <span className="g12-sol-leyenda">
          <i />a solicitar <i className="umbral" />
          umbral {umbral} %
        </span>
      </div>
      <div className="g12-sol-dias">
        {dias.map((d) => (
          <div key={d.fecha} className={`g12-sol-dia${pedir.has(d.fecha) ? " pedir" : ""}${d.estado === "sin_capacidad" ? " sin" : ""}`} title={d.rango}>
            <span className="g12-sol-dia-fecha">
              <small>{diaSemana(d.fecha)}</small>
              {fechaCorta(d.fecha).slice(0, 5)}
            </span>
            <span className="g12-sol-dia-barra" style={{ ["--umbral" as string]: `${umbral}%` }}>
              <i className={claseRango(d.rango)} style={{ width: `${Math.min(100, Math.max(0, d.porcentaje ?? 0))}%` }} />
            </span>
            <span className="g12-sol-dia-num">
              {d.estado === "sin_capacidad" ? (
                "sin cupo"
              ) : (
                <>
                  {nf(d.utilizado)}
                  <small>/{nf(d.asignado)}</small>
                </>
              )}
            </span>
            <b className={claseRango(d.rango)}>{d.porcentaje === null ? "—" : `${Math.round(d.porcentaje)}%`}</b>
          </div>
        ))}
      </div>
    </aside>
  );
}

/** Un filtro de selección múltiple, como el de la tabla dinámica: casillas, Todas / Ninguna y «solo» */
function FiltroMulti({
  etiqueta,
  todos,
  valores,
  texto,
  cuenta,
  elegidos,
  onCambio,
}: {
  etiqueta: string;
  todos: string;
  valores: string[];
  texto: (v: string) => string;
  cuenta: (v: string) => number;
  elegidos: string[] | null;
  onCambio: (sel: string[] | null) => void;
}) {
  const f = useFlotante();
  const caja = useRef<HTMLDivElement>(null);
  const marcados = elegidos === null ? valores : valores.filter((v) => elegidos.includes(v));
  const resumen = elegidos === null || marcados.length === valores.length ? todos : !marcados.length ? "(Ninguno)" : marcados.length <= 2 ? marcados.map(texto).join(", ") : `${marcados.length} de ${valores.length}`;
  if (!valores.length) return <span className="g12-multi" style={{ cursor: "default" }}>—</span>;
  const alternar = (v: string) => {
    const sel = elegidos ?? [...valores];
    onCambio(sel.includes(v) ? sel.filter((x) => x !== v) : [...sel, v]);
  };
  return (
    <>
      <button ref={f.ancla} type="button" className={`g12-multi${elegidos === null ? "" : " activo"}`} aria-haspopup="listbox" aria-label={`Filtro ${etiqueta}: ${resumen}`} onClick={f.alternar}>
        <span>{resumen}</span>
        <Icono nombre="abajo" />
      </button>
      <Flotante abierto={f.abierto} onCerrar={f.cerrar} ancla={f.ancla} clase="panel-opciones g12-multi-panel" ancho={Math.max(230, f.ancla.current?.offsetWidth ?? 0)}>
        <div ref={caja}>
          <div className="g12-multi-atajos">
            <button type="button" className="btn fantasma chico" onClick={() => onCambio(null)}>
              Todas
            </button>
            <button type="button" className="btn fantasma chico" onClick={() => onCambio([])}>
              Ninguna
            </button>
          </div>
          <div role="listbox" aria-multiselectable="true">
            {valores.map((v) => {
              const marcado = elegidos === null || elegidos.includes(v);
              return (
                <div key={v} className="g12-multi-opcion" onClick={() => alternar(v)}>
                  <span
                    className="casilla"
                    role="checkbox"
                    aria-checked={marcado}
                    tabIndex={0}
                    onKeyDown={(ev) => (ev.key === " " || ev.key === "Enter") && (ev.preventDefault(), alternar(v))}
                  />
                  <span className="g12-multi-texto">{texto(v)}</span>
                  <small>{nf(cuenta(v))}</small>
                  <button
                    type="button"
                    className="g12-multi-solo"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      onCambio([v]);
                    }}
                  >
                    solo
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </Flotante>
    </>
  );
}

/** El cuadro elegido como imagen: filtros y tabla, con la cabecera de qué es y de cuándo */
export function solicitudComoPng(s: SolicitudesG12, tipo: TipoSolicitud, pais: string) {
  const izq = document.querySelector<HTMLElement>("#s-imagen")!;
  const nombrePais = pais === "CL" ? "Chile" : "Perú";
  const copia = document.createElement("div");
  copia.style.width = `${Math.max(620, izq.offsetWidth)}px`;
  const cab = document.createElement("div");
  cab.className = "g12-encabezado g12-encabezado-tabla";
  cab.innerHTML = `<b>REPORTE G12 · ${nombrePais.toUpperCase()}</b><span></span><small></small>`;
  cab.querySelector("span")!.textContent = `${TITULO_SOL[tipo].replace(":", "")} · umbral > ${umbralDe(s, tipo)} %`;
  cab.querySelector("small")!.textContent = `Generadas el ${fechaHora(new Date(s.generado))} (hora de ${nombrePais})`;
  const clon = izq.cloneNode(true) as HTMLElement;
  clon.removeAttribute("id");
  // La fila elegida es de quien mira: en la imagen no va resaltada
  clon.querySelectorAll("tr.elegida").forEach((tr) => tr.classList.remove("elegida"));
  copia.append(cab, clon);
  return pngDe(copia, { escala: 2 });
}
