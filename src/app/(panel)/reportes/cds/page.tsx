"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Desplegable, SelectorFecha } from "@/componentes/controles";
import { ConfiguracionCdsVista } from "@/componentes/cds/configuracion";
import { SolicitudesCds } from "@/componentes/cds/solicitudes";
import { celdaCds, useMenuPickingCds, type MenuPickingCds } from "@/componentes/cds/editar-picking";
import { Pestanas } from "@/componentes/pestanas";
import { Icono } from "@/componentes/icono";
import { BotonImagen } from "@/componentes/boton-imagen";
import { useNotificar } from "@/componentes/notas";
import { usePais, NOMBRE_PAIS } from "@/hooks/use-pais";
import { useEnVivo } from "@/componentes/en-vivo";
import { useSesion } from "@/hooks/use-sesion";
import { reporteCds, type ActualizacionCds, type CdReporte, type EstadoCds, type RegistroCd, type ReporteCds, type ReporteCdsGuardado } from "@/lib/api/rutas";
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
 *
 * Con el clic derecho se cambian días del picking de los CDs (la capacidad, o
 * activarlos), como RT y DT en el ST: ver componentes/cds/editar-picking.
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
type Pestana = "reporte" | "solicitudes" | "config";

function ReporteCdsPagina({ pais }: { pais: Pais }) {
  const notificar = useNotificar();
  const cliente = useQueryClient();
  const { sesion } = useSesion();
  const yo = sesion?.usuario.email ?? null;
  const [diasElegidos, setDias] = useState<number | null>(null);
  const [desdeElegido, setDesde] = useState<string | null>(null);
  const [pestana, setPestana] = useState<Pestana>("reporte");
  // «Solicitudes» abierta desde el aviso de agendas que fallaron: filtrada por error
  const [soloErrores, setSoloErrores] = useState(false);
  const irA = (p: Pestana, errores = false) => {
    setSoloErrores(errores);
    setPestana(p);
  };
  const [lanzando, setLanzando] = useState(false);
  const [, setTic] = useState(0);

  const { conectado: enVivo } = useEnVivo();
  const estado = useQuery({
    queryKey: ["cds-estado", pais],
    queryFn: () => reporteCds.estado(pais),
    // Con Nexo en vivo los cambios (y el progreso) llegan solos; sin él, se pregunta como antes
    refetchInterval: (q) => (enVivo ? false : (q.state.data as EstadoCds | undefined)?.enCurso ? 2000 : 20_000),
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

  // Cómo salió un cambio de días del picking (lo hace el servidor, como una actualización)
  const avisarCambio = (c: ActualizacionCds) => {
    const total = c.resumen?.total ?? c.total;
    const hechos = c.resumen ? c.resumen.total - c.resumen.error - c.resumen.omitidas : null;
    const dias = (n: number) => (n === 1 ? "1 día" : `${n} días`);
    const quien = c.usuarioEmail === yo ? "" : ` Por ${c.usuarioEmail ?? "otra persona"}.`;
    if (c.estado === "terminada" && hechos !== null) {
      if (!c.error) notificar("Picking de los CDs cambiado", `${dias(hechos)} cambiado${hechos === 1 ? "" : "s"} en Ripley.${quien}`, "bien");
      else notificar(hechos ? `Picking de los CDs: ${hechos} de ${dias(total)} cambiados` : "Picking de los CDs: no se cambió ningún día", c.error, hechos ? "alerta" : "mal");
    } else if (c.estado === "cancelada")
      notificar("Cambio del picking cancelado", `Alcanzaron a pasar ${c.hechas} de ${dias(total)} (y los que ya estaban en marcha); el reporte se corrige con esos.`, "alerta");
    else notificar(`El cambio del picking ${ESTADO_ACT[c.estado] ?? c.estado}`, c.error ?? undefined, "mal");
  };

  // Avisa cuando termina una actualización (la mía, o la de otra persona si ya estaba mirando)
  const antes = useRef<EstadoCds | undefined>(undefined);
  useEffect(() => {
    const previo = antes.current;
    antes.current = e;
    const fue = previo?.enCurso;
    if (!fue || e?.enCurso) return;
    // Un cambio de días del picking: cómo salió viene en su fila
    if (fue.tipo === "cambio") {
      if (e?.cambio?.id === fue.id) avisarCambio(e.cambio);
      return;
    }
    if (!e?.ultima || e.ultima.id !== fue.id) return;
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
      if (a.tipo !== "cambio")
        notificar("Actualización cancelada", "Las agendas en marcha terminan; las demás no se piden. El reporte anterior sigue a la vista.", "alerta");
    } catch (err) {
      notificar("No se pudo cancelar", (err as Error).message, "mal");
    }
  };

  const ocupado = lanzando || !!a || !!e?.otroReporte || !e;
  const { menu, vista, r: rVista } = useMenuPickingCds({ pais, r, ocupado: a, otro: e?.otroReporte ?? null, yo });
  return (
    <>
      <div className="cabecera">
        <div>
          <h1>Reporte de CDs</h1>
          <p>Ocupación comparada de los centros de distribución, por jornada y por día.</p>
        </div>
      </div>
      <Pestanas
        pestanas={[
          ["reporte", "Reporte"],
          ["solicitudes", "Solicitudes", e?.ultima?.resumen?.error ? <span className="g12-p-cuenta mal">{e.ultima.resumen.error}</span> : null],
          ["config", "Configuración"],
        ]}
        valor={pestana}
        onCambio={(p) => irA(p)}
      />
      {pestana !== "config" && (
      <form className="bloque filtros cds-filtros" style={{ gridTemplateColumns: "160px 220px auto 1fr" }} onSubmit={actualizar}>
        <div className="campo">
          <label htmlFor="r-dias">Días</label>
          <Desplegable id="r-dias" valor={String(dias)} onCambio={(v) => setDias(+v)} opciones={[1, 2, 3, 5, 7, 10, 14].map((n) => ({ valor: String(n), texto: `${n} ${n === 1 ? "día" : "días"}` }))} />
        </div>
        <div className="campo">
          <label htmlFor="r-desde">Desde</label>
          <SelectorFecha id="r-desde" valor={desde} onCambio={setDesde} />
        </div>
        <button className="btn primario" style={{ height: 38 }} disabled={ocupado} title={e?.otroReporte ? `Ya estás ${e.otroReporte.que}: espera a que termine` : undefined}>
          {lanzando || a ? <span className="giro-chico" /> : <Icono nombre="recargar" />}
          {a ? (a.tipo === "cambio" ? "Cambiando…" : "Actualizando…") : "Actualizar"}
        </button>
        <EstadoCdsLinea e={e} r={r} yo={yo} pais={pais} />
      </form>
      )}
      {pestana !== "config" && <Progreso e={e} yo={yo} onCancelar={cancelar} />}

      {(estado.isError || reporte.isError) && (
        <div className="aviso-linea error" role="alert">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{((estado.error ?? reporte.error) as Error).message}</span>
        </div>
      )}
      {pestana === "config" && <ConfiguracionCdsVista key={pais} pais={pais} />}
      {pestana === "solicitudes" && <SolicitudesCds key={soloErrores ? "errores" : "todas"} pais={pais} estado={e} filtroInicial={soloErrores ? "error" : ""} />}

      {pestana === "reporte" && r && <Avisos r={r} irASolicitudes={() => irA("solicitudes", true)} />}

      {pestana === "reporte" && (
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
              <p>
                Configura los CDs en «Configuración», elige los días y pulsa «Actualizar»: el servidor pide a Ripley las agendas de los CDs y lo
                verá todo el equipo.
              </p>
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
              <p className="st-pista">
                <Icono nombre="info" />
                <span>
                  Clic derecho en el día de una jornada para cambiar su capacidad (o sumarle, o reasignarla a otra jornada) y activarlo o
                  desactivarlo; en el total del CD, para activar o desactivar todas sus jornadas de esa fecha. Los cambios quedan marcados sin
                  guardar hasta que le des a «Guardar».
                </span>
              </p>
              <Pivot r={rVista ?? r} menu={menu} />
              <PivotMovil r={rVista ?? r} menu={menu} />
              {vista}
            </>
          ) : (
            <div className="vacio" style={{ padding: "32px 16px" }}>
              <h2>Sin datos para esos días</h2>
              <p>Ninguna agenda de los CDs configurados respondió con días. Revisa la configuración o prueba otra fecha.</p>
            </div>
          )}
        </div>
      </section>
      )}
    </>
  );
}

/* ───────── Quién lo actualizó y cuándo, o quién lo está actualizando ───────── */
function EstadoCdsLinea({ e, r, yo, pais }: { e: EstadoCds | undefined; r: ReporteCdsGuardado | null; yo: string | null; pais: Pais }) {
  const a = e?.enCurso;
  const u = e?.ultima;
  const otro = e?.otroReporte;
  let estado: ReactNode = null;
  if (a?.tipo === "cambio")
    estado = (
      <>
        <span className="etiqueta primaria g12-chip-curso">Cambiando días</span>
        <span className="g12-estado-texto">
          {a.usuarioEmail === yo ? "El reporte se corrige aquí cuando termina" : (
            <>
              por <b>{a.usuarioEmail ?? "alguien"}</b>: nadie más puede actualizar mientras tanto
            </>
          )}
        </span>
      </>
    );
  else if (a)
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
          Ya estás {otro.que} de {NOMBRE_PAIS[pais]}: podrás actualizar este cuando termine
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
  // Un cambio de días del picking (clic derecho) se sigue igual, contando días
  const cambio = x.tipo === "cambio";
  const que = cambio ? "cambiando días del picking de los CDs" : "actualizando el Reporte de CDs";
  const unidad = cambio ? "días" : "agendas";
  return (
    <div className={`g12-progreso${a ? "" : " cerrado"}`} aria-live="polite">
      <div className="g12-progreso-dentro">
        <div className="g12-progreso-cab">
          <span className="giro-chico g12-giro" aria-hidden="true" />
          <div className="g12-progreso-titulo">
            <div>
              {mio ? (
                <b>Estás {que}</b>
              ) : (
                <>
                  <b>{x.usuarioEmail ?? "Alguien"}</b> está {que}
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
          <span className="g12-progreso-cifra" title={cambio ? "Días terminados" : "Agendas consultadas"}>
            {x.hechas}
            <small>/{x.total || "…"}</small>
          </span>
          {mio && a && (
            <button type="button" className="btn secundario chico g12-cancelar" onClick={onCancelar}>
              Cancelar
            </button>
          )}
        </div>
        <div className="g12-progreso-barra" role="progressbar" aria-label={cambio ? "Días terminados" : "Agendas consultadas"} aria-valuemin={0} aria-valuemax={x.total} aria-valuenow={x.hechas}>
          <span style={{ width: `${Math.max(3, Math.round((x.hechas / Math.max(x.total, 1)) * 100))}%` }} />
        </div>
        {pasos.length > 0 && (
          <ol className="g12-pasos">
            {pasos.map((p) => {
              const est = p.hechas >= p.total ? (p.errores ? "fallo" : "hecho") : p === actual ? "actual" : "pendiente";
              return (
                <li key={p.clave} className={est} title={`${p.hechas} de ${p.total} ${unidad}${p.errores ? (cambio ? ` · ${p.errores} sin cambiar` : ` · ${p.errores} no respondieron`) : ""}`}>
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
        <p className="g12-progreso-pie">
          {cambio
            ? "Lo hace el servidor en Ripley, una jornada con todos sus días cada vez: puedes cambiar de país o cerrar la pestaña. El reporte se corrige para todo el equipo cuando termina."
            : "Lo hace el servidor: puedes cambiar de país o cerrar la pestaña. El reporte cambia aquí para todo el equipo cuando termina."}
        </p>
      </div>
    </div>
  );
}

function Avisos({ r, irASolicitudes }: { r: ReporteCds; irASolicitudes: () => void }) {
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
        {c.fallidas.length > 0 && (
          <button type="button" className="g12-enlace" style={{ marginLeft: "auto", flex: "none" }} onClick={irASolicitudes}>
            Ver en «Solicitudes»
          </button>
        )}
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
function PivotMovil({ r, menu }: { r: ReporteCds; menu?: MenuPickingCds }) {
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
              <header data-cds={celdaCds(cd.code, "*", actual)} onContextMenu={menu?.alTotal(cd, actual)}>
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
                      <tr key={j.jornada} className={`${inactiva ? "apagada" : ""}${menu?.pendiente(cd.code, j.jornada, actual) ? " cambio-pendiente" : ""}`} data-cds={celdaCds(cd.code, j.jornada, actual)} onContextMenu={menu?.alDia(cd, j.jornada, actual)}>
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

function Pivot({ r, menu }: { r: ReporteCds; menu?: MenuPickingCds }) {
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

  // El clic derecho: las tres celdas del día (o del total) abren el mismo menú
  type Clic = { "data-cds": string; onContextMenu?: (e: React.MouseEvent<HTMLElement>) => void };
  const celdas = (d: { utilizado: number; asignado: number; activo?: boolean } | undefined, sinColor: boolean, titulo = "", clic?: Clic, pendiente = false) => {
    if (!d) return [<td key="u" className="apagada">—</td>, <td key="a" className="apagada">—</td>, <td key="p" className="pct sep apagada">—</td>];
    const pct = d.asignado > 0 ? Math.round((d.utilizado / d.asignado) * 100) : 0;
    const inactivo = d.activo === false;
    const conColor = !sinColor && !inactivo;
    const clase = inactivo ? "apagada" : "";
    return [
      <td key="u" className={clase} {...clic}>
        {nf(d.utilizado)}
      </td>,
      <td key="a" className={`${clase}${d.asignado < d.utilizado ? " cds-negativo" : ""}${pendiente ? " cambio-pendiente" : ""}`} {...clic}>
        {nf(d.asignado)}
      </td>,
      <td key="p" className={`pct sep ${clase} ${conColor ? "con-calor" : ""}`} style={conColor ? { background: colorPorcentaje(pct) } : undefined} title={titulo} {...clic}>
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
            return celdas(
              d,
              false,
              d ? `${nombreCd(cd)}, ${jornada}, ${diaSemana(f)} ${f.slice(8)}/${f.slice(5, 7)}: ${nf(d.utilizado)} de ${nf(d.asignado)}` : "",
              { "data-cds": celdaCds(cd.code, jornada, f), onContextMenu: menu?.alDia(cd, jornada, f) },
              menu?.pendiente(cd.code, jornada, f),
            ).map((c, i) => <CeldaClave key={`${f}-${i}`}>{c}</CeldaClave>);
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
        return celdas({ utilizado, asignado }, true, "", { "data-cds": celdaCds(cd.code, "*", f), onContextMenu: menu?.alTotal(cd, f) }).map((c, i) => <CeldaClave key={`${f}-${i}`}>{c}</CeldaClave>);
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
          <table className={`pivot${menu ? " cds-editable" : ""}`} style={{ width: llenar ? "100%" : `${ANCHO_CD + ANCHO_JORNADA + anchoDia * fechas.length}px` }}>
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
