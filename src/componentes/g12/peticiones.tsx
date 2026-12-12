"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Desplegable, SelectorFecha } from "../controles";
import { Icono } from "../icono";
import { useNotificar } from "../notas";
import { g12, type ActualizacionConResumen, type ClaveG12, type EstadoG12, type PeticionG12 } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { duracion, fechaHora, nf } from "@/lib/formato";
import { CLAVES_G12, tituloG12 } from "./plantilla";

/*
 * Cada petición a Ripley de una actualización: la del equipo (en curso o la
 * última) o una del historial (se guardan 60 días). Las cifras de arriba
 * filtran; se reintentan solo los cuadros con error y se exporta a Excel.
 */

export const NOMBRE_TIPO_G12: Record<string, string> = { simulacion: "Simulación", picking: "Picking", recepcion: "Recepción", despacho: "Despacho", capacidad: "Cupo a mano" };
const NOMBRE_RESULTADO: Record<string, string> = { ok: "Correcta", sin_fecha: "Sin fecha", omitida: "Omitida", error: "Error" };
const TONO_RESULTADO: Record<string, string> = { ok: "bien", sin_fecha: "alerta", omitida: "neutra", error: "mal" };
const NOMBRE_TIPO_ACT: Record<string, string> = { completa: "Completa", refrescar: "Actualizar todo", tabla: "Una tabla", reintento: "Reintento de errores", solicitudes: "Solicitudes" };
const NOMBRE_ESTADO_ACT: Record<string, [string, string]> = { en_curso: ["En curso", "primaria"], terminada: ["Terminada", "bien"], cancelada: ["Cancelada", "alerta"], abandonada: ["Interrumpida", "mal"], fallida: ["Falló", "mal"] };
const TITULO_IDS: Record<string, string> = {
  guardados: "Pidió con los ids guardados, sin buscarlos en Ripley",
  consultados: "Ítem nuevo o cambiado: sus ids se buscaron en Ripley y quedaron guardados",
  reconsultados: "Ripley ya no reconocía un id guardado: se volvieron a buscar los de este ítem",
};

const horaLarga = (iso: string) => new Date(iso).toLocaleTimeString("es-PE", { hour12: false });

/** Lo que se pidió, en etiquetas: OPL, stock, destino… o código, servicio, zona, agenda */
export function EtiquetasPedido({ p }: { p: Pick<PeticionG12, "pedido" | "tipo"> }) {
  const x = p.pedido ?? {};
  const destino = [x.distrito, x.provincia, x.region].filter(Boolean).join(", ");
  const partes: [string, unknown][] =
    p.tipo === "simulacion"
      ? [["OPL", x.operador], ["Stock", x.almacen], ["Método", x.metodo !== x.servicio ? x.metodo : null], ["Destino", destino], ["SKU", x.sku]]
      : [[p.tipo === "despacho" ? "Operador" : p.tipo === "recepcion" ? "Oficina" : "Almacén", x.codigo], ["Servicio", x.servicio], ["Zona", x.zona], ["Agenda", x.agenda]];
  return (
    <span className="g12-etqs" style={{ marginTop: 0 }}>
      {partes
        .filter(([, v]) => v !== null && v !== undefined && v !== "")
        .map(([k, v]) => (
          <span key={k} className="g12-etq">
            <b>{k}</b>
            {String(v)}
          </span>
        ))}
    </span>
  );
}
export const textoPedido = (p: PeticionG12) => {
  const x = p.pedido ?? {};
  return p.tipo === "simulacion" ? [x.servicio, x.metodo, x.operador, x.almacen, x.distrito, x.provincia].filter(Boolean).join(" ") : [x.codigo, x.servicio, x.zona, x.agenda].filter(Boolean).join(" ");
};

const etiquetaActualizacion = (a: ActualizacionConResumen) => {
  const total = a.resumen?.total ?? a.cuadros.reduce((n, c) => n + (c.peticiones ?? 0), 0);
  const errores = a.resumen?.error ?? a.cuadros.reduce((n, c) => n + (c.errores ?? 0), 0);
  return `${fechaHora(new Date(a.inicio))} → ${a.fin ? fechaHora(new Date(a.fin)).slice(-5) : "sin terminar"} · ${NOMBRE_TIPO_ACT[a.tipo] ?? a.tipo}${a.usuarioEmail ? ` · ${a.usuarioEmail}` : ""} · ${total} peticiones${errores ? ` · ${errores} con error` : ""}`;
};

type PropsKpi = { valor: number; et: string; tono?: string; estado?: string; sub?: string; titulo?: string; filtro: string; onFiltro: (f: string) => void };

/** Una cifra del resumen; con «estado», al pulsarla filtra la lista por ese estado */
function Kpi({ valor, et, tono = "", estado: e, sub, titulo, filtro, onFiltro }: PropsKpi) {
  return (
    <button type="button" className={`kpi g12-kpi-filtro${e !== undefined && filtro === e ? " activo" : ""}`} style={tono ? { ["--k" as string]: `var(--${tono})` } : undefined} disabled={e === undefined} title={titulo} onClick={() => e !== undefined && onFiltro(filtro === e ? "" : e)}>
      <span>{et}</span>
      <b>{nf(valor)}</b>
      {sub && <small>{sub}</small>}
    </button>
  );
}

export function Peticiones({ pais, estado, onReintentar }: { pais: Pais; estado: EstadoG12 | undefined; onReintentar: (claves: ClaveG12[]) => void }) {
  const notificar = useNotificar();
  const actual = (estado?.enCurso ?? estado?.ultima ?? null) as ActualizacionConResumen | null;
  const [dia, setDia] = useState("");
  const [vista, setVista] = useState<string>("actual");
  const [cuadro, setCuadro] = useState("");
  const [filtro, setFiltro] = useState("");
  const [buscar, setBuscar] = useState("");
  const [exportando, setExportando] = useState(false);

  const historial = useQuery({ queryKey: ["g12-historial", pais, dia], queryFn: () => g12.historial(pais, dia || undefined), staleTime: 30_000 });
  const id = vista === "actual" ? actual?.id : vista;
  const detalle = useQuery({
    queryKey: ["g12-actualizacion", id, vista === "actual" ? `${actual?.cuadros.length}|${actual?.estado}` : ""],
    queryFn: () => g12.actualizacion(id!),
    enabled: !!id,
    placeholderData: (previo) => (vista === "actual" ? previo : undefined),
    staleTime: vista === "actual" ? 0 : Infinity,
  });

  const a = detalle.data?.actualizacion ?? (vista === "actual" ? actual : null);
  const todas = useMemo(() => detalle.data?.peticiones ?? [], [detalle.data]);
  const otras = (historial.data ?? []).filter((x) => x.id !== actual?.id);

  const opciones = [
    { valor: "actual", texto: actual ? `La actual: ${etiquetaActualizacion(actual)}${actual.estado === "en_curso" ? " (en curso)" : ""}` : "La actual (todavía no hay)" },
    ...otras.map((x) => ({ valor: x.id, texto: etiquetaActualizacion(x) })),
  ];

  const cuadros = [...CLAVES_G12, "solicitudes"].filter((c) => todas.some((p) => p.componente === c));
  const cuenta = (f: (p: PeticionG12) => boolean) => todas.filter(f).length;
  const reintentadas = cuenta((p) => (p.meta?.intentos ?? 1) > 1);
  const con429 = cuenta((p) => (p.meta?.reintentos ?? []).some((m) => /429/.test(m)) || /429/.test(p.mensaje ?? ""));
  const errores = cuenta((p) => p.estado === "error");
  const sinFecha = cuenta((p) => p.estado === "sin_fecha");
  const llamadas = todas.some((p) => typeof p.meta?.llamadas === "number") ? todas.reduce((n, p) => n + (p.meta?.llamadas ?? 0), 0) : null;
  const esperaron = cuenta((p) => (p.meta?.esperaMs ?? 0) > 0);
  const conError = [...new Set(todas.filter((p) => p.estado === "error" && p.componente !== "solicitudes").map((p) => p.componente as ClaveG12))];

  const q = buscar.trim().toLowerCase();
  const filtradas = todas.filter(
    (p) =>
      (!cuadro || p.componente === cuadro) &&
      (!filtro || (filtro === "reintentada" ? (p.meta?.intentos ?? 1) > 1 : p.estado === filtro)) &&
      (!q || `${p.fila} ${textoPedido(p)} ${p.mensaje ?? ""}`.toLowerCase().includes(q)),
  );


  const [nombreEstado, tonoEstado] = a ? (NOMBRE_ESTADO_ACT[a.estado] ?? [a.estado, "neutra"]) : ["", ""];
  const segundos = a?.fin ? Math.round((+new Date(a.fin) - +new Date(a.inicio)) / 1000) : null;

  return (
    <div className="g12-entra">
      <section className="bloque filtros" style={{ gridTemplateColumns: "200px minmax(0, 1fr) auto" }}>
        <div className="campo">
          <label htmlFor="p-dia">Día del historial</label>
          <SelectorFecha
            id="p-dia"
            valor={dia}
            onCambio={(d) => {
              setDia(d);
              setVista("actual");
              g12.historial(pais, d).then((l) => {
                const primera = l.find((x) => x.id !== actual?.id);
                if (primera) setVista(primera.id);
              }).catch(() => null);
            }}
          />
        </div>
        <div className="campo">
          <label htmlFor="p-act">Actualización</label>
          <Desplegable id="p-act" valor={vista} onCambio={(v) => { setVista(v); setCuadro(""); }} opciones={opciones} />
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          {dia && (
            <button className="btn fantasma" style={{ height: 38 }} onClick={() => { setDia(""); setVista("actual"); }}>
              Las últimas
            </button>
          )}
          <button
            className="btn secundario"
            style={{ height: 38 }}
            disabled={!a?.id || exportando}
            title="Las peticiones de esta actualización en .xlsx, con su información de ejecución"
            onClick={async () => {
              setExportando(true);
              try {
                const nombre = await g12.exportarActualizacion(a!.id);
                notificar("Peticiones exportadas", nombre);
              } catch (e) {
                notificar("No se pudo exportar", (e as Error).message, "mal");
              } finally {
                setExportando(false);
              }
            }}
          >
            {exportando ? <span className="giro-chico" /> : <Icono nombre="hoja" />}
            Exportar xlsx
          </button>
        </div>
      </section>

      {a && (
        <section className="bloque g12-act">
          <div className="g12-act-cab">
            <span className={`etiqueta ${tonoEstado}`}>{nombreEstado}</span>
            <b>{vista === "actual" ? "Actualización actual" : "Actualización del historial"}</b>
            <span className="etiqueta neutra">{NOMBRE_TIPO_ACT[a.tipo] ?? a.tipo}</span>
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
                <dd>{segundos !== null ? duracion(segundos * 1000) : "—"}</dd>
              </div>
              <div>
                <dt>Por</dt>
                <dd title={a.usuarioEmail ?? ""}>{a.usuarioEmail ?? "—"}</dd>
              </div>
            </dl>
          </div>
          {a.cuadros.length > 0 && (
            <div className="g12-act-tablas">
              {a.cuadros.map((c) => (
                <span key={c.clave} className={`g12-act-tabla${c.fallo ? " fallo" : c.desdeCache ? " cache" : ""}`} title={c.fallo ?? (c.desdeCache ? "Ya estaba generada: no fue a Ripley" : "Generada en esta actualización")}>
                  {c.fallo ? <Icono nombre="cerrar" /> : <Icono nombre="check" />}
                  {c.titulo}
                </span>
              ))}
            </div>
          )}
          {a.error && <div className="aviso-linea error" style={{ margin: "0 16px 14px" }}>{a.error}</div>}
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
              : vista !== "actual"
                ? "Esa actualización no tiene peticiones (sus tablas salieron de lo ya generado)."
                : actual?.estado === "en_curso"
                  ? "Actualizando: las peticiones aparecen aquí según termina cada tabla."
                  : actual
                    ? "Esta actualización no tiene peticiones."
                    : "Todavía no hay actualizaciones del G12 de este país: actualiza el G12 en «Plantilla»."}
          </span>
        </div>
      ) : (
        <>
          <div className="kpis g12-kpis">
            <Kpi filtro={filtro} onFiltro={setFiltro} valor={todas.length} et="Peticiones" estado="" />
            <Kpi filtro={filtro} onFiltro={setFiltro} valor={cuenta((p) => p.estado === "ok")} et="Correctas" tono="bien" estado="ok" />
            <Kpi filtro={filtro} onFiltro={setFiltro} valor={sinFecha} et="Sin fecha" tono={sinFecha ? "alerta" : "tenue"} estado="sin_fecha" />
            <Kpi filtro={filtro} onFiltro={setFiltro} valor={cuenta((p) => p.estado === "omitida")} et="Omitidas" tono="tenue" estado="omitida" titulo="No se pidieron: la muestra del bloque no dio fecha, o (Site to store) la recepción SE de la tienda está cerrada o sin cupo hoy" />
            <Kpi filtro={filtro} onFiltro={setFiltro} valor={errores} et="Con error" tono={errores ? "mal" : "tenue"} estado="error" />
            <Kpi filtro={filtro} onFiltro={setFiltro} valor={reintentadas} et="Reintentadas" tono={reintentadas ? "alerta" : "tenue"} estado="reintentada" sub={con429 ? `${con429} por 429` : undefined} />
            {llamadas !== null && <Kpi filtro={filtro} onFiltro={setFiltro} valor={llamadas} et="Llamadas a Ripley" tono="tenue" titulo="Llamadas que salieron de verdad a Ripley: una fila son varias (operador, zonas, agendas, capacidad)" />}
            {esperaron > 0 && <Kpi filtro={filtro} onFiltro={setFiltro} valor={esperaron} et="Esperaron cupo" tono="alerta" titulo="Esperaron a que se abriera la ventana del cupo de Ripley (110 llamadas cada 60 s por token)" />}
          </div>

          <section className="bloque">
            <div className="dias-cab">
              <h3>Peticiones a Ripley</h3>
              <div className="g12-herramientas">
                <div style={{ width: 240 }}>
                  <Desplegable
                    valor={cuadro}
                    onCambio={setCuadro}
                    opciones={[
                      { valor: "", texto: "Todos los cuadros" },
                      ...cuadros.map((c) => {
                        const suyas = todas.filter((p) => p.componente === c);
                        const e = suyas.filter((p) => p.estado === "error").length;
                        return { valor: c, texto: `${tituloG12(c)} (${suyas.length}${e ? `, ${e} con error` : ""})` };
                      }),
                    ]}
                  />
                </div>
                <div className="control" style={{ width: 240 }}>
                  <Icono nombre="buscar" />
                  <input placeholder="Buscar fila, código o mensaje" value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Buscar en las peticiones" />
                </div>
                {vista === "actual" && conError.length > 0 && (
                  <button className="btn secundario" disabled={estado?.enCurso != null} onClick={() => onReintentar(conError)} title="Vuelve a pedir a Ripley solo los cuadros con alguna petición con error">
                    <Icono nombre="recargar" />
                    Reintentar {conError.length} {conError.length === 1 ? "cuadro" : "cuadros"}
                  </button>
                )}
              </div>
            </div>
            <div className="g12-desliza">
              <table className="g12-lista">
                <thead>
                  <tr>
                    <th className="nu">#</th>
                    <th>Fila</th>
                    <th>Tipo</th>
                    <th>Qué se pidió</th>
                    <th>Resultado</th>
                    <th>Detalle</th>
                    <th className="nu" title="Intentos · llamadas que salieron de verdad a Ripley">Intentos</th>
                    <th className="nu" title="Lo que tardó; debajo, lo que esperó a que se abriera la ventana del cupo">Tiempo</th>
                    <th className="nu">Hora</th>
                  </tr>
                </thead>
                <tbody>
                  {filtradas.length ? (
                    filtradas.slice(0, 500).map((p, i) => (
                      <tr key={`${p.orden ?? i}-${p.fila}`} className={p.estado === "error" ? "con-error" : p.estado === "sin_fecha" ? "sin-fecha" : ""}>
                        <td className="nu tenue">{p.orden ?? i + 1}</td>
                        <td>
                          <b>{p.fila}</b>
                          <small>{p.cuadro}</small>
                        </td>
                        <td>
                          <span className={`g12-tipo ${p.tipo}`}>{NOMBRE_TIPO_G12[p.tipo] ?? p.tipo}</span>
                          <small>Bloque {p.bloque}</small>
                        </td>
                        <td>
                          <div style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
                            {p.tipo === "simulacion" && p.pedido?.servicio && <span className="g12-servicio">{String(p.pedido.servicio)}</span>}
                            <EtiquetasPedido p={p} />
                          </div>
                        </td>
                        <td>
                          <span className={`etiqueta ${TONO_RESULTADO[p.estado] ?? "neutra"}`}>{NOMBRE_RESULTADO[p.estado] ?? p.estado}</span>
                        </td>
                        <td className="g12-lista-detalle">
                          {p.mensaje ? <span className={p.estado === "error" ? "g12-texto-error" : ""}>{p.mensaje}</span> : <span className="tenue">—</span>}
                          {(p.meta?.reintentos?.length ?? 0) > 0 && (
                            <details className="g12-reintentos">
                              <summary>
                                {p.meta!.reintentos.length} reintento{p.meta!.reintentos.length > 1 ? "s" : ""}
                              </summary>
                              <ol>
                                {p.meta!.reintentos.map((m, k) => (
                                  <li key={k}>{m}</li>
                                ))}
                              </ol>
                            </details>
                          )}
                        </td>
                        <td className="nu">
                          {p.meta?.intentos ?? "—"}
                          {typeof p.meta?.llamadas === "number" && <small>{p.meta.llamadas} llamada{p.meta.llamadas === 1 ? "" : "s"}</small>}
                          {p.meta?.ids && <small title={TITULO_IDS[p.meta.ids]}>ids {p.meta.ids}</small>}
                        </td>
                        <td className="nu">
                          {p.meta ? `${(p.meta.ms / 1000).toFixed(1)} s` : "—"}
                          {(p.meta?.esperaMs ?? 0) > 0 && <small>espera {(p.meta!.esperaMs! / 1000).toFixed(1)} s</small>}
                        </td>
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
            {filtradas.length > 500 && <p className="tenue" style={{ padding: "8px 16px", fontSize: 12.5 }}>Se muestran las primeras 500 de {nf(filtradas.length)}: filtra por cuadro o busca para ver las demás, o expórtalas.</p>}
          </section>
        </>
      )}
    </div>
  );
}
