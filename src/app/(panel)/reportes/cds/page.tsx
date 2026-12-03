"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Buscador, Desplegable, SelectorFecha } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { BotonImagen } from "@/componentes/boton-imagen";
import { useNotificar } from "@/componentes/notas";
import { usePais, NOMBRE_PAIS } from "@/hooks/use-pais";
import { useSesion } from "@/hooks/use-sesion";
import { picking, reporteCds, type CdReporte, type EstadoCds, type RegistroCd, type ReporteCds, type ReporteCdsGuardado } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { aIso, deIso, duracion, fechaHora, hora, hoy, nf } from "@/lib/formato";
import { pngDe } from "@/lib/imagen";
import { escala } from "@/lib/escala";

/*
 * Reporte de ocupación de los CDs, como en el panel de prueba: una tabla
 * dinámica tipo Excel (CEDI y jornada; por día, utilizado, asignado y % con la
 * escala de calor verde → rojo; total por CD sin color; días inactivos en
 * gris) que se copia o se descarga como imagen. Qué CDs y jornadas entran se
 * configura por país.
 *
 * Con carga en vivo, como el ST y el G12: «Actualizar» lo arma el servidor en
 * segundo plano (se puede cambiar de país o cerrar la pestaña), una persona a
 * la vez por país, y todo el equipo ve el último. Perú y Chile van cada uno
 * por su lado; mientras otro reporte del mismo país se actualiza, este espera.
 */

export default function PaginaReporteCds() {
  const { pais } = usePais();
  return <ReporteCdsPagina key={pais} pais={pais} />;
}

/** Verde (libre) → amarillo → rojo (saturado), la misma escala que el Excel */
const colorPorcentaje = (pct: number) => `hsl(${120 - Math.max(0, Math.min(100, pct)) * 1.2}, 72%, 74%)`;
const nombreCd = (cd: CdReporte) => cd.alias?.[0] || cd.nombre;
const diaSemana = (iso: string) => deIso(iso).toLocaleDateString("es-PE", { weekday: "short" }).replace(".", "");
const ANCHO_CD = 160, ANCHO_JORNADA = 90, ANCHO_DIA_MINIMO = 246;
const DIAS_POR_DEFECTO = 3;
const ESTADO_ACT: Record<string, string> = { cancelada: "se canceló", abandonada: "se interrumpió", fallida: "falló" };

function ReporteCdsPagina({ pais }: { pais: Pais }) {
  const notificar = useNotificar();
  const cliente = useQueryClient();
  const { sesion } = useSesion();
  const yo = sesion?.usuario.email ?? null;
  const [diasElegidos, setDias] = useState<number | null>(null);
  const [desdeElegido, setDesde] = useState<string | null>(null);
  const [configAbierta, setConfigAbierta] = useState(false);
  const [lanzando, setLanzando] = useState(false);
  const [, setTic] = useState(0);

  const estado = useQuery({
    queryKey: ["cds-estado", pais],
    queryFn: () => reporteCds.estado(pais),
    refetchInterval: (q) => ((q.state.data as EstadoCds | undefined)?.enCurso ? 2000 : 20_000),
    refetchIntervalInBackground: false,
  });
  const e = estado.data;
  const a = e?.enCurso ?? null;
  const reporte = useQuery({
    queryKey: ["cds-reporte", pais, e?.version ?? null],
    queryFn: () => reporteCds.guardado(pais),
    enabled: !!e,
    staleTime: Infinity,
    placeholderData: (previo) => previo,
  });
  const r = reporte.data?.reporte ?? null;
  // Los del último reporte, hasta que se elijan otros; desde antes de hoy no se puede
  const hoyIso = aIso(hoy());
  const dias = diasElegidos ?? r?.parametros.dias ?? DIAS_POR_DEFECTO;
  const desde = desdeElegido ?? (r && r.parametros.desde > hoyIso ? r.parametros.desde : hoyIso);

  // «lleva 1 min 12 s»
  useEffect(() => {
    if (!a) return;
    const t = setInterval(() => setTic((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [a]);

  // Avisa cuando termina una actualización (la mía, o la de otra persona si ya estaba mirando)
  const antes = useRef<EstadoCds | undefined>(undefined);
  useEffect(() => {
    const previo = antes.current;
    antes.current = e;
    const fue = previo?.enCurso;
    if (!fue || e?.enCurso || !e?.ultima || e.ultima.id !== fue.id) return;
    const u = e.ultima;
    if (u.estado === "terminada")
      notificar(
        "Reporte de CDs actualizado",
        u.error ? `${u.error} Se ven en el aviso de arriba de la tabla.` : u.usuarioEmail === yo ? "Ya lo ve todo el equipo." : `Por ${u.usuarioEmail ?? "otra persona"}.`,
        u.error ? "alerta" : "bien",
      );
    // La que cancelé yo ya avisó al cancelarla
    else if (!(u.estado === "cancelada" && u.error === `Cancelada por ${yo}.`)) notificar(`La actualización ${ESTADO_ACT[u.estado] ?? u.estado}`, u.error ?? undefined, "alerta");
  }, [e]); // eslint-disable-line react-hooks/exhaustive-deps

  const actualizar = async (ev: FormEvent) => {
    ev.preventDefault();
    setLanzando(true);
    try {
      await reporteCds.actualizar(pais, { dias, desde });
      await cliente.invalidateQueries({ queryKey: ["cds-estado", pais] });
    } catch (err) {
      notificar("No se pudo actualizar", (err as Error).message, "mal");
      cliente.invalidateQueries({ queryKey: ["cds-estado", pais] });
    } finally {
      setLanzando(false);
    }
  };
  const cancelar = async () => {
    if (!a) return;
    try {
      await reporteCds.cancelar(pais, a.id);
      await cliente.invalidateQueries({ queryKey: ["cds-estado", pais] });
      notificar("Actualización cancelada", "Las agendas en marcha terminan; las demás no se piden. El reporte anterior sigue a la vista.", "alerta");
    } catch (err) {
      notificar("No se pudo cancelar", (err as Error).message, "mal");
    }
  };

  const ocupado = lanzando || !!a || !!e?.otroReporte || !e;
  return (
    <>
      <div className="cabecera">
        <div>
          <h1>Reporte de CDs</h1>
          <p>Ocupación comparada de los centros de distribución, por jornada y por día.</p>
        </div>
        <button className="btn secundario" id="r-configurar" aria-expanded={configAbierta} onClick={() => setConfigAbierta(!configAbierta)}>
          <Icono nombre="config" />
          Configurar CDs
        </button>
      </div>
      <form className="bloque filtros cds-filtros" style={{ gridTemplateColumns: "160px 220px auto 1fr" }} onSubmit={actualizar}>
        <div className="campo">
          <label htmlFor="r-dias">Días</label>
          <Desplegable id="r-dias" valor={String(dias)} onCambio={(v) => setDias(+v)} opciones={[1, 2, 3, 5, 7, 10, 14].map((n) => ({ valor: String(n), texto: `${n} ${n === 1 ? "día" : "días"}` }))} />
        </div>
        <div className="campo">
          <label htmlFor="r-desde">Desde</label>
          <SelectorFecha id="r-desde" valor={desde} onCambio={setDesde} />
        </div>
        <button className="btn primario" style={{ height: 38 }} disabled={ocupado} title={e?.otroReporte ? "Otro reporte de este país se está actualizando" : undefined}>
          {lanzando || a ? <span className="giro-chico" /> : <Icono nombre="recargar" />}
          {a ? "Actualizando…" : "Actualizar"}
        </button>
        <EstadoCdsLinea e={e} r={r} yo={yo} pais={pais} />
      </form>
      <Progreso e={e} yo={yo} onCancelar={cancelar} />

      <ConfigCds pais={pais} abierta={configAbierta} excluidas={r?.excluidas ?? {}} />

      {(estado.isError || reporte.isError) && (
        <div className="aviso-linea error" role="alert">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{((estado.error ?? reporte.error) as Error).message}</span>
        </div>
      )}
      {r && <Avisos r={r} />}

      <section className="bloque reporte-caja">
        <div className="dias-cab">
          <h3>Ocupación por CEDI y jornada</h3>
          <span className="escala">
            Uso{" "}
            <span className="tira">
              {Array.from({ length: 11 }, (_, i) => (
                <i key={i} style={{ background: colorPorcentaje(i * 10) }} />
              ))}
            </span>{" "}
            0 a 100%
          </span>
          <div className="acciones-imagen">
            <BotonImagen modo="copiar" clase="btn secundario chico" deshabilitado={!r?.registros.length} generar={() => imagenReporte()} aviso="Reporte copiado como imagen" />
            <BotonImagen modo="descargar" clase="btn secundario chico" deshabilitado={!r?.registros.length} generar={() => imagenReporte()} nombre={`reporte-cds-${pais}-${r?.parametros.desde}-${r?.parametros.dias}d.png`} />
          </div>
        </div>
        <div className="reporte-cuerpo">
          {!e || (reporte.isLoading && !r) ? (
            <div style={{ display: "grid", gap: 8 }}>
              {Array.from({ length: 8 }, (_, k) => (
                <div key={k} className="esqueleto" style={{ height: 26 }} />
              ))}
            </div>
          ) : !r ? (
            <div className="vacio" style={{ padding: "32px 16px" }}>
              <h2>Todavía no hay Reporte de CDs de {NOMBRE_PAIS[pais]}</h2>
              <p>Elige los días y pulsa «Actualizar»: el servidor pide a Ripley las agendas de los CDs configurados y lo verá todo el equipo.</p>
            </div>
          ) : r.registros.length ? (
            <>
              <div id="r-cab">
                <div className="imagen-cab">
                  <div>
                    <b>Ocupación de los CDs</b>
                    <span>
                      {NOMBRE_PAIS[pais]}, {r.parametros.dias} {r.parametros.dias === 1 ? "día" : "días"} desde el {deIso(r.parametros.desde).toLocaleDateString("es-PE")}
                    </span>
                  </div>
                  <span className="imagen-hora">Generado el {fechaHora(new Date(r.generado))}</span>
                </div>
              </div>
              <Pivot r={r} />
              <PivotMovil r={r} />
            </>
          ) : (
            <div className="vacio" style={{ padding: "32px 16px" }}>
              <h2>Sin datos para esos días</h2>
              <p>Ninguna agenda de los CDs configurados respondió con días. Revisa la configuración o prueba otra fecha.</p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}

/* ───────── Quién lo actualizó y cuándo, o quién lo está actualizando ───────── */
function EstadoCdsLinea({ e, r, yo, pais }: { e: EstadoCds | undefined; r: ReporteCdsGuardado | null; yo: string | null; pais: Pais }) {
  const a = e?.enCurso;
  const u = e?.ultima;
  const otro = e?.otroReporte;
  let estado: ReactNode = null;
  if (a)
    estado = (
      <>
        <span className="etiqueta primaria g12-chip-curso">Actualizando</span>
        <span className="g12-estado-texto">
          {a.usuarioEmail === yo ? (
            "El reporte cambia aquí cuando termina"
          ) : (
            <>
              por <b>{a.usuarioEmail ?? "alguien"}</b>: nadie más puede actualizar mientras tanto
            </>
          )}
        </span>
      </>
    );
  else if (otro)
    estado = (
      <>
        <span className="etiqueta alerta">En espera</span>
        <span className="g12-estado-texto">
          <b>{otro.usuarioEmail ?? "Alguien"}</b> está {otro.que} de {NOMBRE_PAIS[pais]}: se podrá actualizar cuando termine
        </span>
      </>
    );
  else if (u) {
    const nombre = u.estado === "terminada" ? (u.error ? "Actualizado con errores" : "Actualizado") : ({ cancelada: "Cancelada", abandonada: "Interrumpida", fallida: "Falló" } as Record<string, string>)[u.estado] ?? u.estado;
    const tono = u.estado === "terminada" ? (u.error ? "alerta" : "bien") : "mal";
    estado = (
      <>
        <span className={`etiqueta ${tono}`}>{nombre}</span>
        <span className="g12-estado-texto">
          por <b>{u.usuarioEmail ?? "—"}</b> · {fechaHora(new Date(u.fin ?? u.inicio))}
          {u.fin ? ` · ${duracion(+new Date(u.fin) - +new Date(u.inicio))}` : ""}
        </span>
        {u.error && u.estado !== "terminada" && (
          <span className="g12-estado-texto" style={{ color: "var(--mal)" }}>
            {u.error}
          </span>
        )}
      </>
    );
  } else if (r)
    estado = (
      <>
        <span className="etiqueta bien">Generado</span>
        <span className="g12-estado-texto">
          por <b>{r.usuarioEmail ?? "—"}</b> · {fechaHora(new Date(r.generado))}
        </span>
      </>
    );
  return (
    <div className="g12-estado cds-estado" aria-live="polite">
      {estado}
    </div>
  );
}

/* ───────── La actualización en curso, como en el ST: quién, desde cuándo, cada CD ───────── */
function Progreso({ e, yo, onCancelar }: { e: EstadoCds | undefined; yo: string | null; onCancelar: () => void }) {
  const a = e?.enCurso ?? null;
  // La última que se vio sigue en pantalla mientras la tarjeta se cierra
  const [ultimo, setUltimo] = useState(a);
  if (a && a !== ultimo) setUltimo(a);
  const x = a ?? ultimo;
  if (!x) return <div className="g12-progreso cerrado" />;
  const pasos = x.pasos ?? [];
  const mio = x.usuarioEmail === yo;
  const actual = pasos.find((p) => p.hechas > 0 && p.hechas < p.total) ?? pasos.find((p) => p.hechas < p.total);
  return (
    <div className={`g12-progreso${a ? "" : " cerrado"}`} aria-live="polite">
      <div className="g12-progreso-dentro">
        <div className="g12-progreso-cab">
          <span className="giro-chico g12-giro" aria-hidden="true" />
          <div className="g12-progreso-titulo">
            <div>
              {mio ? (
                <b>Estás actualizando el Reporte de CDs</b>
              ) : (
                <>
                  <b>{x.usuarioEmail ?? "Alguien"}</b> está actualizando el Reporte de CDs
                </>
              )}{" "}
              <span className="etiqueta neutra">{x.pais}</span>
            </div>
            <small>
              Desde las {hora(new Date(x.inicio))} · lleva {duracion(Date.now() - +new Date(x.inicio))}
              {x.parametros ? ` · ${x.parametros.dias} ${x.parametros.dias === 1 ? "día" : "días"} desde el ${deIso(x.parametros.desde).toLocaleDateString("es-PE")}` : ""}
              {x.total ? (
                actual ? (
                  <>
                    {" "}
                    · ahora: <b>{actual.titulo}</b>
                  </>
                ) : null
              ) : x.actual ? (
                ` · ${x.actual}…`
              ) : null}
            </small>
          </div>
          <span className="g12-progreso-cifra" title="Agendas consultadas">
            {x.hechas}
            <small>/{x.total || "…"}</small>
          </span>
          {mio && a && (
            <button type="button" className="btn secundario chico g12-cancelar" onClick={onCancelar}>
              Cancelar
            </button>
          )}
        </div>
        <div className="g12-progreso-barra" role="progressbar" aria-label="Agendas consultadas" aria-valuemin={0} aria-valuemax={x.total} aria-valuenow={x.hechas}>
          <span style={{ width: `${Math.max(3, Math.round((x.hechas / Math.max(x.total, 1)) * 100))}%` }} />
        </div>
        {pasos.length > 0 && (
          <ol className="g12-pasos">
            {pasos.map((p) => {
              const est = p.hechas >= p.total ? (p.errores ? "fallo" : "hecho") : p === actual ? "actual" : "pendiente";
              return (
                <li key={p.clave} className={est} title={`${p.hechas} de ${p.total} agendas${p.errores ? ` · ${p.errores} no respondieron` : ""}`}>
                  <i aria-hidden="true">
                    {est === "hecho" && <Icono nombre="check" />}
                    {est === "fallo" && <Icono nombre="cerrar" />}
                  </i>
                  {p.titulo}{" "}
                  <span className="st-paso-cifra">
                    {p.hechas}/{p.total}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <p className="g12-progreso-pie">Lo hace el servidor: puedes cambiar de país o cerrar la pestaña. El reporte cambia aquí para todo el equipo cuando termina.</p>
      </div>
    </div>
  );
}

function Avisos({ r }: { r: ReporteCds }) {
  const fuera = r.cds.filter((cd) => r.excluidas[cd.code]?.length);
  const util = r.registros.filter((x) => x.activo).reduce((s, x) => s + x.utilizado, 0);
  const asig = r.registros.filter((x) => x.activo).reduce((s, x) => s + x.asignado, 0);
  const llenas = r.registros.filter((x) => x.activo && x.asignado && x.utilizado / x.asignado >= 1).length;
  const jornadas = r.cds.reduce((s, cd) => s + cd.jornadas.length, 0);
  const c = r.cobertura;
  return (
    <div className="agenda-cab">
      <div className={`aviso-linea${c.fallidas.length ? " error" : ""}`} style={{ margin: 0 }}>
        <Icono nombre="info" estilo={{ width: 16 }} />
        <span>
          {c.exitosas} de {c.agendas} agendas con datos{c.vacias ? `, ${c.vacias} sin capacidades cargadas` : ""}.
          {c.fallidas.length ? ` No respondieron: ${c.fallidas.map((f) => `${f.cd}${f.jornada ? ` ${f.jornada}` : ""} (${f.error})`).join("; ")}.` : ""}
          {fuera.length ? ` Fuera del reporte por no estar configuradas: ${fuera.map((cd) => `${nombreCd(cd)} (${r.excluidas[cd.code].join(", ")})`).join("; ")}.` : ""}
        </span>
      </div>
      <div className="kpis">
        <div className="kpi">
          <span>Ocupación media</span>
          <b>{asig ? Math.round((util / asig) * 100) : 0}%</b>
          <small>
            {nf(util)} de {nf(asig)}
          </small>
        </div>
        <div className="kpi" style={{ ["--k" as string]: "var(--mal)" }}>
          <span>Celdas al 100% o más</span>
          <b>{llenas}</b>
          <small>de {jornadas * r.parametros.fechas.length}</small>
        </div>
        <div className="kpi" style={{ ["--k" as string]: "var(--tenue)" }}>
          <span>CDs</span>
          <b>{r.cds.length}</b>
          <small>{jornadas} jornadas</small>
        </div>
      </div>
    </div>
  );
}

/* ───────── La tabla: una sola, que se desliza hacia el lado sin barra visible ───────── */
/*
 * En el celular el pivote (días a lo ancho) no cabe: se ve un día a la vez,
 * con una ficha por CD y sus jornadas en filas. La imagen sigue saliendo del
 * pivote completo.
 */
function PivotMovil({ r }: { r: ReporteCds }) {
  const fechas = r.parametros.fechas.length ? r.parametros.fechas : [...new Set(r.registros.map((x) => x.fecha))].sort();
  const [dia, setDia] = useState(fechas[0]);
  const actual = fechas.includes(dia) ? dia : fechas[0];
  const porCd = useMemo(() => {
    const m = new Map<string, Map<string, RegistroCd>>();
    for (const x of r.registros) {
      if (x.fecha !== actual) continue;
      if (!m.has(x.cd)) m.set(x.cd, new Map());
      m.get(x.cd)!.set(x.jornada, x);
    }
    return m;
  }, [r.registros, actual]);
  const pct = (u: number, a: number) => (a > 0 ? Math.round((u / a) * 100) : 0);

  return (
    <div className="pivot-movil">
      <div className="pm-dias" role="tablist" aria-label="Día del reporte">
        {fechas.map((f) => (
          <button key={f} type="button" role="tab" aria-selected={f === actual} onClick={() => setDia(f)}>
            <small>{diaSemana(f)}</small>
            <b>
              {f.slice(8)}/{f.slice(5, 7)}
            </b>
          </button>
        ))}
      </div>
      {r.cds
        .filter((cd) => porCd.has(cd.code))
        .map((cd) => {
          const jornadas = [...porCd.get(cd.code)!.values()].sort((a, b) => b.utilizado / (b.asignado || 1) - a.utilizado / (a.asignado || 1));
          // El total suma todas las jornadas, como el pivote de escritorio
          const u = jornadas.reduce((s, j) => s + j.utilizado, 0);
          const a = jornadas.reduce((s, j) => s + j.asignado, 0);
          const total = pct(u, a);
          return (
            <section key={cd.code} className="pm-cd">
              <header>
                <div>
                  <b>{nombreCd(cd)}</b>
                  <small>
                    {cd.code} · {nf(u)} de {nf(a)}
                  </small>
                </div>
                <span className="pm-calor" style={{ background: colorPorcentaje(total) }}>
                  {total}%
                </span>
              </header>
              <table className="pm-tabla">
                <thead>
                  <tr>
                    <th>Jornada</th>
                    <th>Utilizado</th>
                    <th>Asignado</th>
                    <th>%</th>
                  </tr>
                </thead>
                <tbody>
                  {jornadas.map((j) => {
                    const inactiva = j.activo === false;
                    const p = pct(j.utilizado, j.asignado);
                    return (
                      <tr key={j.jornada} className={inactiva ? "apagada" : ""}>
                        <td>{j.jornada}</td>
                        <td>{nf(j.utilizado)}</td>
                        <td>{nf(j.asignado)}</td>
                        <td>{inactiva ? <span className="pm-inactiva">{p}%</span> : <span className="pm-calor" style={{ background: colorPorcentaje(p) }}>{p}%</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          );
        })}
    </div>
  );
}

function Pivot({ r }: { r: ReporteCds }) {
  const zona = useRef<HTMLDivElement>(null);
  const marco = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(0);
  const [lados, setLados] = useState({ izq: false, der: false });
  const arrastre = useRef<{ x: number; inicio: number } | null>(null);

  useLayoutEffect(() => {
    const z = zona.current;
    if (!z) return;
    const medir = () => setAncho(z.clientWidth);
    medir();
    const o = new ResizeObserver(medir);
    o.observe(z);
    return () => o.disconnect();
  }, []);

  const marcar = useCallback(() => {
    const z = zona.current;
    if (!z) return;
    setLados({ izq: z.scrollLeft > 2, der: z.scrollWidth - z.clientWidth - z.scrollLeft > 2 });
  }, []);
  useEffect(() => {
    const raf = requestAnimationFrame(marcar);
    return () => cancelAnimationFrame(raf);
  }, [ancho, r, marcar]);

  const fechas = r.parametros.fechas.length ? r.parametros.fechas : [...new Set(r.registros.map((x) => x.fecha))].sort();
  const anchoDia = Math.max(ANCHO_DIA_MINIMO, Math.floor((ancho - ANCHO_CD - ANCHO_JORNADA) / Math.max(fechas.length, 1)));
  const llenar = ancho > 0 && ANCHO_CD + ANCHO_JORNADA + anchoDia * fechas.length <= ancho;
  const numero = Math.round(anchoDia * 0.37);

  // CD → jornada → fecha
  const porCd = useMemo(() => {
    const m = new Map<string, Map<string, Map<string, RegistroCd>>>();
    for (const x of r.registros) {
      if (!m.has(x.cd)) m.set(x.cd, new Map());
      const j = m.get(x.cd)!;
      if (!j.has(x.jornada)) j.set(x.jornada, new Map());
      j.get(x.jornada)!.set(x.fecha, x);
    }
    return m;
  }, [r.registros]);

  const celdas = (d: { utilizado: number; asignado: number; activo?: boolean } | undefined, sinColor: boolean, titulo = "") => {
    if (!d) return [<td key="u" className="apagada">—</td>, <td key="a" className="apagada">—</td>, <td key="p" className="pct sep apagada">—</td>];
    const pct = d.asignado > 0 ? Math.round((d.utilizado / d.asignado) * 100) : 0;
    const inactivo = d.activo === false;
    const conColor = !sinColor && !inactivo;
    const clase = inactivo ? "apagada" : "";
    return [
      <td key="u" className={clase}>
        {nf(d.utilizado)}
      </td>,
      <td key="a" className={clase}>
        {nf(d.asignado)}
      </td>,
      <td key="p" className={`pct sep ${clase} ${conColor ? "con-calor" : ""}`} style={conColor ? { background: colorPorcentaje(pct) } : undefined} title={titulo}>
        {pct}%
      </td>,
    ];
  };

  const primera = fechas[0];
  const filas = r.cds
    .filter((cd) => porCd.has(cd.code))
    .flatMap((cd) => {
      const jornadas = porCd.get(cd.code)!;
      // Mayor uso primero, según el primer día del reporte
      const uso = (j: string) => {
        const x = jornadas.get(j)?.get(primera);
        return x ? x.utilizado / (x.asignado || 1) : -1;
      };
      const orden = [...jornadas.keys()].sort((a, b) => uso(b) - uso(a));
      const filasCd = orden.map((jornada, k) => (
        <tr key={`${cd.code}-${jornada}`}>
          {k === 0 && (
            <td className="col-cd" rowSpan={orden.length}>
              <b>{nombreCd(cd)}</b>
              <small>{cd.code}</small>
            </td>
          )}
          <td className="col-jornada">{jornada}</td>
          {fechas.flatMap((f) => {
            const d = jornadas.get(jornada)!.get(f);
            return celdas(d, false, d ? `${nombreCd(cd)}, ${jornada}, ${diaSemana(f)} ${f.slice(8)}/${f.slice(5, 7)}: ${nf(d.utilizado)} de ${nf(d.asignado)}` : "").map((c, i) => <CeldaClave key={`${f}-${i}`}>{c}</CeldaClave>);
          })}
        </tr>
      ));
      const totales = fechas.flatMap((f) => {
        let utilizado = 0,
          asignado = 0;
        for (const j of jornadas.values()) {
          const x = j.get(f);
          if (x) {
            utilizado += x.utilizado;
            asignado += x.asignado;
          }
        }
        return celdas({ utilizado, asignado }, true).map((c, i) => <CeldaClave key={`${f}-${i}`}>{c}</CeldaClave>);
      });
      return [
        ...filasCd,
        <tr key={`${cd.code}-total`} className="total">
          <td className="col-total" colSpan={2}>
            Total {nombreCd(cd)}
          </td>
          {totales}
        </tr>,
      ];
    });

  return (
    <div ref={marco} className={`deslizable${lados.izq ? " hay-izq" : ""}${lados.der ? " hay-der" : ""}`} id="r-deslizable">
      <button type="button" className="desl-flecha izq" aria-label="Ver los días anteriores" onClick={() => zona.current?.scrollBy({ left: -zona.current.clientWidth * 0.7, behavior: "smooth" })}>
        <Icono nombre="izquierda" />
      </button>
      <div
        ref={zona}
        className="reporte-scroll"
        tabIndex={0}
        aria-label="Tabla del reporte; se desliza hacia los lados"
        onScroll={marcar}
        onPointerDown={(e) => {
          const z = zona.current!;
          if (e.button !== 0 || z.scrollWidth <= z.clientWidth) return;
          arrastre.current = { x: e.clientX, inicio: z.scrollLeft };
          z.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const z = zona.current!;
          if (!arrastre.current) return;
          const dx = (e.clientX - arrastre.current.x) / escala();
          if (Math.abs(dx) > 3) z.classList.add("arrastrando");
          z.scrollLeft = arrastre.current.inicio - dx;
        }}
        onPointerUp={() => {
          arrastre.current = null;
          zona.current?.classList.remove("arrastrando");
        }}
        onPointerCancel={() => {
          arrastre.current = null;
          zona.current?.classList.remove("arrastrando");
        }}
      >
        <div id="r-tabla">
          <table className="pivot" style={{ width: llenar ? "100%" : `${ANCHO_CD + ANCHO_JORNADA + anchoDia * fechas.length}px` }}>
            <colgroup>
              <col style={{ width: ANCHO_CD }} />
              <col style={{ width: ANCHO_JORNADA }} />
              {fechas.flatMap((f) => [<col key={`${f}u`} style={{ width: numero }} />, <col key={`${f}a`} style={{ width: numero }} />, <col key={`${f}p`} style={{ width: anchoDia - 2 * numero }} />])}
            </colgroup>
            <thead>
              <tr>
                <th rowSpan={2} className="col-cd">
                  CEDI
                </th>
                <th rowSpan={2} className="col-jornada">
                  JORNADA
                </th>
                {fechas.map((f) => (
                  <th key={f} colSpan={3} className="sep">
                    <small>{diaSemana(f)}</small>
                    {deIso(f).toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "numeric" })}
                  </th>
                ))}
              </tr>
              <tr>
                {fechas.flatMap((f) => [
                  <th key={`${f}u`}>UTILIZADO</th>,
                  <th key={`${f}a`}>ASIGNADO</th>,
                  <th key={`${f}p`} className="sep">
                    ( % )
                  </th>,
                ])}
              </tr>
            </thead>
            <tbody>{filas}</tbody>
          </table>
        </div>
      </div>
      <button type="button" className="desl-flecha der" aria-label="Ver los días siguientes" onClick={() => zona.current?.scrollBy({ left: zona.current.clientWidth * 0.7, behavior: "smooth" })}>
        <Icono nombre="derecha" />
      </button>
    </div>
  );
}

const CeldaClave = ({ children }: { children: React.ReactNode }) => <>{children}</>;

/** En pantalla la tabla se desliza; en la imagen va entera, con el encabezado a su mismo ancho */
function imagenReporte() {
  const tabla = document.querySelector<HTMLTableElement>("#r-tabla .pivot")!;
  const copia = document.createElement("div");
  // En el celular la tabla está oculta (se ve por fichas) y mide 0: entonces la imagen toma el ancho fijo de la tabla
  if (tabla.offsetWidth) copia.style.width = `${tabla.offsetWidth}px`;
  copia.append(document.querySelector("#r-cab")!.firstElementChild!.cloneNode(true), tabla.cloneNode(true));
  return pngDe(copia);
}

/* ───────── Configurar CDs: se despliega bajo los filtros ───────── */
function ConfigCds({ pais, abierta, excluidas }: { pais: Pais; abierta: boolean; excluidas: Record<string, string[]> }) {
  const notificar = useNotificar();
  const cliente = useQueryClient();
  const config = useQuery({ queryKey: ["cds-config", pais], queryFn: () => reporteCds.configuracion(pais), enabled: abierta });
  const almacenes = useQuery({ queryKey: ["picking-almacenes", pais], queryFn: () => picking.almacenes(pais), enabled: abierta });
  const [borrador, setBorrador] = useState<CdReporte[] | null>(null);
  const [todas, setTodas] = useState<Record<string, string[]>>({});
  const [nuevo, setNuevo] = useState<{ valor: string; cod?: string; texto: string } | null>(null);
  const [alias, setAlias] = useState<Record<string, string>>({});
  const [guardando, setGuardando] = useState(false);
  const [agregando, setAgregando] = useState(false);

  useEffect(() => {
    if (abierta && config.data && !borrador) setBorrador(structuredClone(config.data.cds));
  }, [abierta, config.data, borrador]);
  useEffect(() => {
    if (!abierta) setBorrador(null);
  }, [abierta]);

  // Las jornadas que tiene cada CD en Ripley: las de sus agendas de picking
  const jornadasDe = useCallback(
    async (code: string) => {
      const agendas = await cliente.fetchQuery({ queryKey: ["picking-agendas", pais, code], queryFn: () => picking.agendas(code, pais) });
      return [...new Set(agendas.map((a) => a.typeOfService).filter(Boolean))];
    },
    [cliente, pais],
  );
  useEffect(() => {
    if (!borrador) return;
    for (const cd of borrador) {
      if (todas[cd.code]) continue;
      setTodas((t) => ({ ...t, [cd.code]: [] }));
      jornadasDe(cd.code)
        .then((j) => setTodas((t) => ({ ...t, [cd.code]: j })))
        .catch(() => null);
    }
  }, [borrador, todas, jornadasDe]);

  const cambios = !!borrador && !!config.data && JSON.stringify(borrador) !== JSON.stringify(config.data.cds);
  const cambiar = (c: number, fn: (cd: CdReporte) => CdReporte) => setBorrador((b) => b!.map((cd, k) => (k === c ? fn(cd) : cd)));

  const alternarJornada = (c: number, j: string) =>
    cambiar(c, (cd) => {
      const tiene = cd.jornadas.includes(j);
      if (tiene && cd.jornadas.length === 1) {
        notificar("Cada CD necesita al menos una jornada", "Si no quieres verlo, quítalo del reporte.", "alerta");
        return cd;
      }
      const jornadas = tiene ? cd.jornadas.filter((x) => x !== j) : [...cd.jornadas, j];
      return { ...cd, jornadas, libres: cd.libres.filter((x) => jornadas.includes(x)), cruzanFecha: cd.cruzanFecha.filter((x) => jornadas.includes(x)) };
    });

  const agregar = async () => {
    if (!nuevo) return notificar("Elige un almacén de la lista", "Escribe su código o parte del nombre y elígelo.", "alerta");
    if (borrador!.some((cd) => cd.code === nuevo.valor)) return notificar("Ese CD ya está en el reporte", "", "alerta");
    setAgregando(true);
    try {
      const jornadas = await jornadasDe(nuevo.valor);
      if (!jornadas.length) return notificar("Ese almacén no tiene agendas de picking", "Sin agendas no hay nada que mostrar en el reporte.", "alerta");
      setTodas((t) => ({ ...t, [nuevo.valor]: jornadas }));
      setBorrador((b) => [...b!, { code: nuevo.valor, nombre: nuevo.texto, alias: [], jornadas, libres: [], cruzanFecha: [] }]);
      setNuevo(null);
    } catch (e) {
      notificar("No se pudieron leer sus agendas", (e as Error).message, "mal");
    } finally {
      setAgregando(false);
    }
  };

  const guardar = async () => {
    setGuardando(true);
    try {
      const r = await reporteCds.guardar(pais, borrador!);
      cliente.setQueryData(["cds-config", pais], r);
      setBorrador(structuredClone(r.cds));
      notificar("CDs del reporte guardados", `${r.cds.length} CDs con ${r.cds.reduce((s, cd) => s + cd.jornadas.length, 0)} jornadas. Se verán en la próxima actualización.`);
    } catch (e) {
      notificar("No se guardaron los CDs", (e as Error).message, "mal");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className={`config-cds${abierta ? "" : " cerrado"}`} aria-hidden={!abierta}>
      <div className="config-cds-dentro">
        <div className="config-cab">
          <div>
            <h3>CDs del reporte</h3>
            <p className="apagado" style={{ fontSize: 12.5 }}>
              Qué almacenes y qué jornadas de picking forman el reporte de este país. El primer alias es su nombre en el reporte; Nora usa todos para reconocer cada CD.
            </p>
          </div>
          <span className={`etiqueta ${cambios ? "alerta" : "neutra"}`}>{cambios ? "Cambios sin guardar" : "Guardado"}</span>
        </div>
        {config.isError && (
          <div className="aviso-linea error" style={{ margin: 16 }}>
            {(config.error as Error).message}
          </div>
        )}
        {!borrador && !config.isError && (
          <div style={{ padding: 16, display: "grid", gap: 8 }}>
            <div className="esqueleto" style={{ height: 28 }} />
            <div className="esqueleto" style={{ height: 28 }} />
          </div>
        )}
        {borrador && (
          <>
            <div className="config-lista">
              {!borrador.length && <p className="apagado" style={{ padding: "14px 16px" }}>Todavía no hay CDs configurados para este país. Agrega el primero abajo.</p>}
              {borrador.map((cd, c) => {
                const conocidas = [...new Set([...cd.jornadas, ...(excluidas[cd.code] ?? []), ...(todas[cd.code] ?? [])])];
                return (
                  <div className="config-cd" key={cd.code}>
                    <div className="config-nombre">
                      <span className="op-cod">{cd.code}</span>
                      <b>{cd.nombre}</b>
                    </div>
                    <div className="config-alias">
                      <span className="apagado">Alias</span>
                      {cd.alias.map((a, k) => (
                        <span className="alias" key={a}>
                          {a}
                          <button type="button" aria-label={`Quitar el alias ${a}`} onClick={() => cambiar(c, (x) => ({ ...x, alias: x.alias.filter((_, i) => i !== k) }))}>
                            <Icono nombre="cerrar" estilo={{ width: 11, height: 11 }} />
                          </button>
                        </span>
                      ))}
                      <input
                        className="alias-nuevo"
                        placeholder="Agregar alias"
                        aria-label={`Agregar un alias a ${cd.nombre}`}
                        value={alias[cd.code] ?? ""}
                        onChange={(e) => setAlias({ ...alias, [cd.code]: e.target.value })}
                        onKeyDown={(e) => {
                          const v = (alias[cd.code] ?? "").trim();
                          if (e.key !== "Enter" || !v) return;
                          e.preventDefault();
                          if (!cd.alias.some((a) => a.toLowerCase() === v.toLowerCase())) cambiar(c, (x) => ({ ...x, alias: [...x.alias, v] }));
                          setAlias({ ...alias, [cd.code]: "" });
                        }}
                      />
                    </div>
                    <div className="config-jornadas" role="group" aria-label={`Jornadas de ${cd.nombre}`}>
                      {conocidas.map((j) => (
                        <button type="button" key={j} className="jornada" aria-pressed={cd.jornadas.includes(j)} onClick={() => alternarJornada(c, j)}>
                          {cd.jornadas.includes(j) && <Icono nombre="check" estilo={{ width: 13, height: 13 }} />}
                          {j}
                        </button>
                      ))}
                    </div>
                    <button type="button" className="btn icono fantasma chico" aria-label={`Quitar ${cd.nombre} del reporte`} onClick={() => setBorrador((b) => b!.filter((_, k) => k !== c))}>
                      <Icono nombre="quitar" />
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="config-pie">
              <div style={{ width: 300 }}>
                <Buscador
                  elegido={nuevo}
                  onElegir={setNuevo}
                  opciones={(almacenes.data ?? []).map((a) => ({ valor: a.code, cod: a.code, texto: a.name }))}
                  placeholder="Busca el almacén: 20026 o fulfillment"
                />
              </div>
              <button type="button" className="btn secundario" onClick={agregar} disabled={agregando}>
                {agregando ? <span className="giro-chico" /> : null}
                Agregar CD
              </button>
              <span className="espacio" style={{ flex: 1 }} />
              <button type="button" className="btn fantasma" disabled={!cambios} onClick={() => setBorrador(structuredClone(config.data!.cds))}>
                Descartar cambios
              </button>
              <button type="button" className="btn primario" disabled={!cambios || guardando} onClick={guardar}>
                {guardando ? (
                  <>
                    <span className="giro-chico" />
                    Guardando…
                  </>
                ) : (
                  "Guardar CDs"
                )}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
