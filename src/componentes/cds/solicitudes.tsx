"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Desplegable, SelectorFecha } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { reporteCds, type ActualizacionCds, type EstadoCds, type PeticionCds } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { mensajeRipley } from "@/componentes/st/vistas";
import { duracion, fechaHora, nf } from "@/lib/formato";

/*
 * Las solicitudes del Reporte de CDs: cada petición a Ripley de una
 * actualización, como en el ST y el G12. La del equipo (en curso o la última)
 * o una del historial (se guardan 30 días), de este país. Las cifras filtran.
 */

const NOMBRE_TIPO: Record<PeticionCds["tipo"], string> = {
  agendas: "Agendas del CD",
  capacidad: "Días de la agenda",
};
const NOMBRE_RESULTADO: Record<PeticionCds["estado"], string> = {
  ok: "Correcta",
  sin_datos: "Sin datos",
  omitida: "Omitida",
  error: "Error",
};
const TONO_RESULTADO: Record<PeticionCds["estado"], string> = {
  ok: "bien",
  sin_datos: "alerta",
  omitida: "neutra",
  error: "mal",
};
const NOMBRE_ESTADO_ACT: Record<string, [string, string]> = {
  en_curso: ["En curso", "primaria"],
  terminada: ["Terminada", "bien"],
  cancelada: ["Cancelada", "alerta"],
  abandonada: ["Interrumpida", "mal"],
  fallida: ["Falló", "mal"],
};
const TITULO_IDS = {
  guardados: "Pidió con los ids guardados, sin buscar el almacén ni sus agendas",
  consultados: "Primera vez o algo cambió: se buscaron en Ripley y quedaron guardados",
};
const ETIQUETA_PEDIDO: Record<string, string> = {
  codigo: "Almacén",
  jornada: "Jornada",
  agenda: "Agenda",
  desde: "Desde",
};

const horaLarga = (iso: string) => new Date(iso).toLocaleTimeString("es-PE", { hour12: false });

const etiquetaActualizacion = (a: ActualizacionCds) => {
  const r = a.resumen;
  return `${fechaHora(new Date(a.inicio))} → ${a.fin ? fechaHora(new Date(a.fin)).slice(-5) : "sin terminar"}${a.usuarioEmail ? ` · ${a.usuarioEmail}` : ""} · ${a.total} agendas${r ? ` · ${r.total} peticiones${r.error ? ` · ${r.error} con error` : ""}` : ""}`;
};

function Kpi({
  valor,
  et,
  tono = "",
  estado: e,
  titulo,
  filtro,
  onFiltro,
}: {
  valor: number;
  et: string;
  tono?: string;
  estado?: string;
  titulo?: string;
  filtro: string;
  onFiltro: (f: string) => void;
}) {
  return (
    <button
      type="button"
      className={`kpi g12-kpi-filtro${e !== undefined && filtro === e ? " activo" : ""}`}
      style={tono ? { ["--k" as string]: `var(--${tono})` } : undefined}
      disabled={e === undefined}
      title={titulo}
      onClick={() => e !== undefined && onFiltro(filtro === e ? "" : e)}
    >
      <span>{et}</span>
      <b>{nf(valor)}</b>
    </button>
  );
}

export function SolicitudesCds({ pais, estado, filtroInicial = "" }: { pais: Pais; estado: EstadoCds | undefined; filtroInicial?: string }) {
  const actual = estado?.enCurso ?? estado?.ultima ?? null;
  const [dia, setDia] = useState("");
  const [vista, setVista] = useState<string>("actual");
  const [tipo, setTipo] = useState("");
  const [cd, setCd] = useState("");
  const [filtro, setFiltro] = useState(filtroInicial);
  const [buscar, setBuscar] = useState("");

  const historial = useQuery({
    queryKey: ["cds-historial", pais, dia],
    queryFn: () => reporteCds.historial(pais, dia || undefined),
    staleTime: 30_000,
  });
  const id = vista === "actual" ? actual?.id : vista;
  const detalle = useQuery({
    queryKey: ["cds-actualizacion", pais, id, vista === "actual" ? `${actual?.hechas}|${actual?.estado}` : ""],
    queryFn: () => reporteCds.actualizacion(pais, id!),
    enabled: !!id,
    placeholderData: (previo) => (vista === "actual" ? previo : undefined),
    staleTime: vista === "actual" ? 0 : Infinity,
  });

  const a = detalle.data?.actualizacion ?? (vista === "actual" ? actual : null);
  const todas = useMemo(() => detalle.data?.peticiones ?? [], [detalle.data]);
  const otras = (historial.data ?? []).filter((x) => x.id !== actual?.id);
  const opciones = [
    {
      valor: "actual",
      texto: actual
        ? `La actual: ${etiquetaActualizacion(actual)}${actual.estado === "en_curso" ? " (en curso)" : ""}`
        : "La actual (todavía no hay)",
    },
    ...otras.map((x) => ({ valor: x.id, texto: etiquetaActualizacion(x) })),
  ];

  const cuenta = (f: (p: PeticionCds) => boolean) => todas.filter(f).length;
  const errores = cuenta((p) => p.estado === "error");
  const sinDatos = cuenta((p) => p.estado === "sin_datos");
  const buscadas = cuenta((p) => p.meta?.ids === "consultados");
  const cds = [...new Map(todas.map((p) => [p.cd, p.cdNombre])).entries()];
  const tipos = (Object.keys(NOMBRE_TIPO) as PeticionCds["tipo"][]).filter((t) => todas.some((p) => p.tipo === t));

  const q = buscar.trim().toLowerCase();
  const filtradas = todas.filter(
    (p) =>
      (!tipo || p.tipo === tipo) &&
      (!cd || p.cd === cd) &&
      (!filtro || (filtro === "consultados" ? p.meta?.ids === "consultados" : p.estado === filtro)) &&
      (!q || `${p.cd} ${p.cdNombre} ${p.jornada ?? ""} ${p.agenda ?? ""} ${p.mensaje ?? ""}`.toLowerCase().includes(q)),
  );

  const [nombreEstado, tonoEstado] = a ? (NOMBRE_ESTADO_ACT[a.estado] ?? [a.estado, "neutra"]) : ["", ""];
  const ms = a?.fin ? +new Date(a.fin) - +new Date(a.inicio) : null;

  return (
    <div className="g12-entra">
      <section className="bloque filtros" style={{ gridTemplateColumns: "200px minmax(0, 1fr) auto" }}>
        <div className="campo">
          <label htmlFor="cds-dia">Día del historial</label>
          <SelectorFecha
            id="cds-dia"
            valor={dia}
            onCambio={(d) => {
              setDia(d);
              setVista("actual");
              reporteCds
                .historial(pais, d)
                .then((l) => {
                  const primera = l.find((x) => x.id !== actual?.id);
                  if (primera) setVista(primera.id);
                })
                .catch(() => null);
            }}
          />
        </div>
        <div className="campo">
          <label htmlFor="cds-act">Actualización</label>
          <Desplegable
            id="cds-act"
            valor={vista}
            onCambio={(v) => {
              setVista(v);
              setCd("");
            }}
            opciones={opciones}
          />
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "end" }}>
          {dia && (
            <button
              className="btn fantasma"
              style={{ height: 38 }}
              onClick={() => {
                setDia("");
                setVista("actual");
              }}
            >
              Las últimas
            </button>
          )}
        </div>
      </section>

      {a && (
        <section className="bloque g12-act">
          <div className="g12-act-cab">
            <span className={`etiqueta ${tonoEstado}`}>{nombreEstado}</span>
            <b>{vista === "actual" ? "Actualización actual" : "Actualización del historial"}</b>
            <dl className="g12-act-datos">
              <div>
                <dt>Inicio</dt>
                <dd>{fechaHora(new Date(a.inicio))}</dd>
              </div>
              <div>
                <dt>Fin</dt>
                <dd>{a.estado === "en_curso" ? "En curso…" : a.fin ? fechaHora(new Date(a.fin)) : "Sin terminar"}</dd>
              </div>
              <div>
                <dt>Duración</dt>
                <dd>{ms !== null ? duracion(ms) : "—"}</dd>
              </div>
              <div>
                <dt>Días</dt>
                <dd>{a.parametros ? `${a.parametros.dias} desde el ${a.parametros.desde.split("-").reverse().join("/")}` : "—"}</dd>
              </div>
              <div>
                <dt>Por</dt>
                <dd title={a.usuarioEmail ?? ""}>{a.usuarioEmail ?? "—"}</dd>
              </div>
            </dl>
          </div>
          {a.pasos.length > 0 && (
            <div className="g12-act-tablas">
              {a.pasos.map((p) => (
                <span
                  key={p.clave}
                  className={`g12-act-tabla${p.errores ? " fallo" : p.hechas < p.total ? " cache" : ""}`}
                  title={`${p.hechas} de ${p.total} agendas${p.errores ? ` · ${p.errores} con error` : ""}`}
                >
                  {p.errores ? <Icono nombre="cerrar" /> : <Icono nombre="check" />}
                  {p.titulo} · {p.hechas}/{p.total}
                </span>
              ))}
            </div>
          )}
          {a.error && (
            <div className="aviso-linea error" style={{ margin: "0 16px 14px" }}>
              {a.error}
            </div>
          )}
        </section>
      )}

      {detalle.isError && (
        <div className="aviso-linea error">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{(detalle.error as Error).message}</span>
        </div>
      )}

      {!todas.length ? (
        <div className="aviso-linea">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>
            {detalle.isFetching
              ? "Cargando las peticiones…"
              : actual?.estado === "en_curso" && vista === "actual"
                ? "Actualizando: las peticiones aparecen aquí según termina cada agenda."
                : a
                  ? "Esta actualización no tiene peticiones guardadas (es de antes de «Solicitudes», o falta ejecutar el SQL del Reporte de CDs)."
                  : "Todavía no hay actualizaciones del Reporte de CDs de este país: pulsa «Actualizar»."}
          </span>
        </div>
      ) : (
        <>
          <div className="kpis g12-kpis">
            <Kpi filtro={filtro} onFiltro={setFiltro} valor={todas.length} et="Peticiones" estado="" />
            <Kpi filtro={filtro} onFiltro={setFiltro} valor={cuenta((p) => p.estado === "ok")} et="Correctas" tono="bien" estado="ok" />
            <Kpi
              filtro={filtro}
              onFiltro={setFiltro}
              valor={sinDatos}
              et="Sin datos"
              tono={sinDatos ? "alerta" : "tenue"}
              estado="sin_datos"
              titulo="Ripley respondió, pero sin días en el rango del reporte (o la agenda no tiene capacidades)"
            />
            <Kpi filtro={filtro} onFiltro={setFiltro} valor={errores} et="Con error" tono={errores ? "mal" : "tenue"} estado="error" />
            <Kpi
              filtro={filtro}
              onFiltro={setFiltro}
              valor={buscadas}
              et="Ids buscados"
              tono={buscadas ? "alerta" : "tenue"}
              estado="consultados"
              titulo="Peticiones que tuvieron que buscar el almacén y sus agendas en Ripley; las siguientes actualizaciones ya los tienen guardados"
            />
          </div>

          <section className="bloque">
            <div className="dias-cab">
              <h3>Peticiones a Ripley</h3>
              <div className="g12-herramientas">
                {cds.length > 1 && (
                  <div style={{ width: 220 }}>
                    <Desplegable
                      valor={cd}
                      onCambio={setCd}
                      opciones={[
                        { valor: "", texto: "Todos los CDs" },
                        ...cds.map(([code, nombre]) => {
                          const e = todas.filter((p) => p.cd === code && p.estado === "error").length;
                          return { valor: code, texto: `${code} ${nombre}${e ? ` (${e} con error)` : ""}` };
                        }),
                      ]}
                    />
                  </div>
                )}
                {tipos.length > 1 && (
                  <div style={{ width: 200 }}>
                    <Desplegable
                      valor={tipo}
                      onCambio={setTipo}
                      opciones={[{ valor: "", texto: "Todas las peticiones" }, ...tipos.map((t) => ({ valor: t, texto: NOMBRE_TIPO[t] }))]}
                    />
                  </div>
                )}
                <div className="control" style={{ width: 240 }}>
                  <Icono nombre="buscar" />
                  <input placeholder="Buscar CD, jornada, agenda o mensaje" value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Buscar en las peticiones" />
                </div>
              </div>
            </div>
            <div className="g12-desliza">
              <table className="g12-lista">
                <thead>
                  <tr>
                    <th className="nu">#</th>
                    <th>CD</th>
                    <th>Petición</th>
                    <th>Qué se pidió</th>
                    <th>Resultado</th>
                    <th>Detalle</th>
                    <th className="nu" title="Si pidió con los ids guardados o tuvo que buscarlos">
                      Ids
                    </th>
                    <th className="nu">Tiempo</th>
                    <th className="nu">Hora</th>
                  </tr>
                </thead>
                <tbody>
                  {filtradas.length ? (
                    filtradas.slice(0, 500).map((p) => (
                      <tr key={p.orden} className={p.estado === "error" ? "con-error" : p.estado === "sin_datos" ? "sin-fecha" : ""}>
                        <td className="nu tenue">{p.orden}</td>
                        <td>
                          <b>
                            {p.cd} {p.cdNombre}
                          </b>
                          {p.jornada && <small>{p.jornada}</small>}
                        </td>
                        <td>{NOMBRE_TIPO[p.tipo]}</td>
                        <td>
                          <span className="g12-etqs" style={{ marginTop: 0 }}>
                            {Object.entries(p.pedido)
                              .filter(([, v]) => v !== null && v !== "")
                              .map(([k, v]) => (
                                <span key={k} className="g12-etq">
                                  <b>{ETIQUETA_PEDIDO[k] ?? k}</b>
                                  {k === "desde" ? String(v).split("-").reverse().join("/") : String(v)}
                                </span>
                              ))}
                          </span>
                        </td>
                        <td>
                          <span className={`etiqueta ${TONO_RESULTADO[p.estado]}`}>{NOMBRE_RESULTADO[p.estado]}</span>
                        </td>
                        <td className="g12-lista-detalle">
                          {p.mensaje ? <Detalle mensaje={p.mensaje} error={p.estado === "error"} /> : <span className="tenue">—</span>}
                        </td>
                        <td className="nu">{p.meta?.ids ? <small title={TITULO_IDS[p.meta.ids]}>{p.meta.ids}</small> : "—"}</td>
                        <td className="nu">{p.meta ? `${(p.meta.ms / 1000).toFixed(1)} s` : "—"}</td>
                        <td className="nu">{p.meta ? horaLarga(p.meta.inicio) : "—"}</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={9} className="vacio-celda">
                        Ninguna petición con ese filtro.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {filtradas.length > 500 && (
              <p className="tenue" style={{ padding: "8px 16px", fontSize: 12.5 }}>
                Se muestran las primeras 500 de {nf(filtradas.length)}: filtra por CD o busca para ver las demás.
              </p>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/** El mensaje: lo que dice Ripley y, si venía en un JSON, la respuesta entera plegada debajo */
function Detalle({ mensaje, error }: { mensaje: string; error: boolean }) {
  const msg = mensajeRipley(mensaje);
  return (
    <span className={`st-sol-msg${error ? " g12-texto-error" : ""}`}>
      <span>{msg}</span>
      {msg !== mensaje && (
        <details>
          <summary>Respuesta completa</summary>
          <code>{mensaje}</code>
        </details>
      )}
    </span>
  );
}
