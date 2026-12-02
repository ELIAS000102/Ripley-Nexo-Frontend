"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Segmento } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { BotonImagen } from "@/componentes/boton-imagen";
import { useNotificar } from "@/componentes/notas";
import { ConfiguracionStVista } from "@/componentes/st/configuracion";
import { colorExcel, ddmm, TablaFechas, TablaResumen, VistaDetallada } from "@/componentes/st/vistas";
import { useSesion } from "@/hooks/use-sesion";
import { NOMBRE_PAIS, usePais } from "@/hooks/use-pais";
import { reporteSt, type EstadoSt, type ReporteSt, type TablaSt } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { fechaHora } from "@/lib/formato";
import { hace } from "@/lib/fechas";
import { pngDe } from "@/lib/imagen";

/*
 * Reporte ST, como el G12: lo arma el backend en segundo plano cuando alguien
 * pulsa «Actualizar» y lo ve igual todo el equipo. Cada panel abierto pregunta
 * por el estado (cada 3 s mientras alguien actualiza, cada 20 s si no) y, si
 * cambió la versión, vuelve a pedir el reporte.
 *
 * Dos formas de verlo: detallada (por recepción o por transferencia, como el
 * panel de prueba) y resumida (como el Excel: recepción y fechas). En las dos,
 * al pasar el ratón por un día se ve el de la otra agenda que lo une la malla.
 */

type Pestana = "reporte" | "config";
type Forma = "detallada" | "resumida";

export default function PaginaReporteSt() {
  const { pais } = usePais();
  return <ReporteStPagina key={pais} pais={pais} />;
}

function ReporteStPagina({ pais }: { pais: Pais }) {
  const cliente = useQueryClient();
  const notificar = useNotificar();
  const { sesion } = useSesion();
  const yo = sesion?.usuario.email ?? null;
  const [pestana, setPestana] = useState<Pestana>("reporte");
  const [forma, setForma] = useState<Forma>("detallada");
  const [vista, setVista] = useState<TablaSt>("recepcion");
  const [detalle, setDetalle] = useState(true);
  const [filtro, setFiltro] = useState("");
  const [lanzando, setLanzando] = useState(false);

  const estado = useQuery({
    queryKey: ["st-estado", pais],
    queryFn: () => reporteSt.estado(pais),
    refetchInterval: (q) => ((q.state.data as EstadoSt | undefined)?.enCurso ? 3000 : 20_000),
    refetchIntervalInBackground: false,
  });
  const e = estado.data;
  const version = e?.version ?? null;
  const reporte = useQuery({ queryKey: ["st-reporte", pais, version], queryFn: () => reporteSt.ver(pais), enabled: !!estado.data, staleTime: Infinity, placeholderData: (previo) => previo });
  const r = reporte.data?.reporte ?? null;

  // Avisa cuando termina una actualización (la mía, o la de otra persona si ya estaba mirando)
  const antes = useRef<EstadoSt | undefined>(undefined);
  useEffect(() => {
    const previo = antes.current;
    antes.current = e;
    if (!previo?.enCurso || e?.enCurso || !e?.ultima || e.ultima.id !== previo.enCurso.id) return;
    const u = e.ultima;
    const mia = u.usuarioEmail === yo;
    if (u.estado === "terminada") notificar("Reporte ST actualizado", u.error ? `${u.error} Revisa los avisos.` : mia ? "Ya lo ve todo el equipo." : `Por ${u.usuarioEmail ?? "otra persona"}.`, u.error ? "alerta" : "bien");
    else notificar(`La actualización ${u.estado === "cancelada" ? "se canceló" : u.estado === "abandonada" ? "se interrumpió" : "falló"}`, u.error ?? undefined, "alerta");
  }, [e]); // eslint-disable-line react-hooks/exhaustive-deps

  const actualizar = async () => {
    setLanzando(true);
    try {
      await reporteSt.actualizar(pais);
      await cliente.invalidateQueries({ queryKey: ["st-estado", pais] });
      notificar("Actualizando el Reporte ST", "Puedes seguir trabajando: el backend lo arma y lo verá todo el equipo.", "primario");
    } catch (err) {
      notificar("No se pudo actualizar", (err as Error).message, "mal");
    } finally {
      setLanzando(false);
    }
  };
  const cancelar = async (id: string) => {
    try {
      await reporteSt.cancelar(pais, id);
      cliente.invalidateQueries({ queryKey: ["st-estado", pais] });
    } catch (err) {
      notificar("No se pudo cancelar", (err as Error).message, "mal");
    }
  };

  const fallidas = r?.cobertura.fallidas.length ?? 0;
  const pestanas: [Pestana, string, ReactNode?][] = [
    ["reporte", "Reporte", fallidas ? <span className="g12-p-cuenta mal">{fallidas}</span> : null],
    ["config", "Configuración"],
  ];

  return (
    <>
      <div className="cabecera">
        <div>
          <h1>Reporte ST</h1>
          <p>Recepción y transferencia de las tiendas que abastece el CD, cruzadas con la malla de Lead time, y la fecha teórica frente a la real. La ve igual todo el equipo.</p>
        </div>
      </div>
      <Pestanas pestanas={pestanas} valor={pestana} onCambio={setPestana} />

      <Progreso e={e} yo={yo} onCancelar={cancelar} />

      {pestana === "config" ? (
        <ConfiguracionStVista pais={pais} onGuardado={() => cliente.invalidateQueries({ queryKey: ["st-estado", pais] })} />
      ) : (
        <>
          <div className="bloque st-barra">
            <Segmento
              etiqueta="Forma"
              valor={forma}
              onCambio={setForma}
              opciones={[
                { valor: "detallada", texto: "Detallada" },
                { valor: "resumida", texto: "Resumida" },
              ]}
            />
            {forma === "detallada" && (
              <>
                <Segmento
                  etiqueta="Agenda"
                  valor={vista}
                  onCambio={setVista}
                  opciones={[
                    { valor: "recepcion", texto: "Recepción ST" },
                    { valor: "transferencia", texto: "Transferencia" },
                    { valor: "pickingRt", texto: "Picking RT" },
                    { valor: "pickingDt", texto: "Picking DT" },
                  ]}
                />
                <label className="st-check">
                  <input type="checkbox" checked={detalle} onChange={(x) => setDetalle(x.target.checked)} />
                  Detalle
                </label>
              </>
            )}
            <div className="control st-buscar">
              <Icono nombre="buscar" />
              <input value={filtro} onChange={(x) => setFiltro(x.target.value)} placeholder="Buscar tienda" aria-label="Buscar tienda" />
            </div>
            <span className="espacio" />
            {r && (
              <span className="st-generado" title={fechaHora(new Date(r.generado))}>
                Generado {hace(r.generado)}
                {r.usuarioEmail ? ` por ${r.usuarioEmail === yo ? "ti" : r.usuarioEmail.split("@")[0]}` : ""}
              </span>
            )}
            <BotonImagen modo="copiar" soloIcono clase="btn icono secundario" deshabilitado={!r} generar={() => imagen()} aviso="Reporte copiado como imagen" />
            <button type="button" className="btn primario" disabled={lanzando || !!e?.enCurso} onClick={actualizar}>
              {lanzando || e?.enCurso ? <span className="giro-chico" /> : <Icono nombre="recargar" />}
              {e?.enCurso ? "Actualizando…" : "Actualizar"}
            </button>
          </div>

          {r && <Avisos r={r} irAConfig={() => setPestana("config")} />}
          {r && <Resumen r={r} />}

          {estado.isError && (
            <div className="aviso-linea error" role="alert">
              <Icono nombre="info" estilo={{ width: 16 }} />
              <span>{(estado.error as Error).message}</span>
            </div>
          )}

          {!r ? (
            <section className="bloque st-caja">
              {reporte.isLoading || !estado.data ? (
                <div style={{ display: "grid", gap: 8, padding: 14 }}>
                  {Array.from({ length: 8 }, (_, k) => (
                    <div key={k} className="esqueleto" style={{ height: 30 }} />
                  ))}
                </div>
              ) : (
                <div className="vacio" style={{ padding: "36px 16px" }}>
                  <h2>Todavía no hay Reporte ST de {NOMBRE_PAIS[pais]}</h2>
                  <p>Configura las tiendas en «Configuración» y pulsa «Actualizar». Lo verá todo el equipo.</p>
                </div>
              )}
            </section>
          ) : (
            <section className="bloque st-caja" id="st-imagen">
              <div className="st-cuerpo">
                {forma === "detallada" ? (
                  <VistaDetallada r={r} vista={vista} detalle={detalle} filtro={filtro} />
                ) : (
                  <div className="st-resumida">
                    <h3 className="st-subtitulo">Picking RT</h3>
                    <TablaResumen r={r} filtro={filtro} tabla="pickingRt" />
                    <h3 className="st-subtitulo">Picking DT</h3>
                    <TablaResumen r={r} filtro={filtro} tabla="pickingDt" />
                    <h3 className="st-subtitulo">Recepción ST</h3>
                    <TablaResumen r={r} filtro={filtro} tabla="recepcion" />
                    <h3 className="st-subtitulo">Fechas: teórica (Lead time) y real (simulador)</h3>
                    <TablaFechas r={r} filtro={filtro} />
                  </div>
                )}
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}

/** Quién actualiza y cuánto lleva: lo ven todos los paneles abiertos */
function Progreso({ e, yo, onCancelar }: { e: EstadoSt | undefined; yo: string | null; onCancelar: (id: string) => void }) {
  const a = e?.enCurso;
  if (!a) return null;
  const pct = a.total ? Math.round((a.hechas / a.total) * 100) : 0;
  const mia = a.usuarioEmail === yo;
  return (
    <div className="st-progreso" role="status">
      <span className="giro-chico" />
      <span>
        {mia ? "Estás actualizando" : `${a.usuarioEmail?.split("@")[0] ?? "Alguien"} está actualizando`} el reporte: <b>{a.hechas}</b> de {a.total} tiendas{a.actual ? ` · última ${a.actual}` : ""}
      </span>
      <span className="st-progreso-barra" aria-hidden="true">
        <i style={{ width: `${pct}%` }} />
      </span>
      <b className="st-progreso-pct">{pct}%</b>
      {mia && (
        <button type="button" className="btn fantasma chico" onClick={() => onCancelar(a.id)}>
          Cancelar
        </button>
      )}
    </div>
  );
}

/** Una tira con lo esencial, como el panel de prueba */
function Resumen({ r }: { r: ReporteSt }) {
  const enMalla = r.grupos.flatMap((g) => g.tiendas).filter((t) => t.malla).length;
  const f = r.parametros.fechas;
  return (
    <div className="st-resumen">
      <div>
        <small>Rango</small>
        <b>
          {ddmm(f[0])} – {ddmm(f.at(-1)!)}
        </b>
      </div>
      <div>
        <small>Tiendas</small>
        <b>{r.cobertura.tiendas}</b>
      </div>
      <div>
        <small>En la malla</small>
        <b>
          {enMalla} de {r.cobertura.tiendas}
        </b>
      </div>
      <div>
        <small>Lead time</small>
        <b title={r.malla.archivo ?? undefined}>{r.malla.grupo?.nombre ?? "—"}</b>
      </div>
      <div>
        <small>Eventos</small>
        <b>{r.malla.eventos.length ? r.malla.eventos.map((x) => x.nombre).join(", ") : "Ninguno"}</b>
      </div>
      <div className="st-resumen-escala">
        <small>Uso</small>
        <span className="tira">
          {Array.from({ length: 11 }, (_, i) => (
            <i key={i} style={{ background: colorExcel(i * 10) }} />
          ))}
        </span>
      </div>
    </div>
  );
}

function Avisos({ r, irAConfig }: { r: ReporteSt; irAConfig: () => void }) {
  const fallidas = r.cobertura.fallidas;
  const sinSim = r.grupos.flatMap((g) => g.tiendas).filter((t) => t.fechas.avisoReal && !fallidas.some((x) => x.codigo === t.codigo && x.agenda === "simulacion")).length;
  if (!fallidas.length && !r.malla.aviso && !sinSim) return null;
  return (
    <div className="st-avisos">
      {r.malla.aviso && (
        <div className="aviso-linea alerta">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>
            {r.malla.aviso}{" "}
            <button type="button" className="enlace-mini" onClick={irAConfig}>
              Configurar
            </button>
          </span>
        </div>
      )}
      {sinSim > 0 && (
        <div className="aviso-linea">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>
            {sinSim} {sinSim === 1 ? "tienda sin" : "tiendas sin"} fecha real: falta la simulación o su región y distrito.{" "}
            <button type="button" className="enlace-mini" onClick={irAConfig}>
              Configurar
            </button>
          </span>
        </div>
      )}
      {fallidas.length > 0 && (
        <div className="aviso-linea error">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>
            {r.cobertura.caida ? "La API de Ripley dejó de responder. " : ""}
            {fallidas.length} {fallidas.length === 1 ? "lectura falló" : "lecturas fallaron"}:{" "}
            {fallidas
              .slice(0, 3)
              .map((x) => `${x.codigo} (${x.agenda}): ${x.error}`)
              .join(" · ")}
            {fallidas.length > 3 ? " …" : ""}
          </span>
        </div>
      )}
    </div>
  );
}

/* Las pestañas, con la misma raya que se desliza del G12 */
function Pestanas({ pestanas, valor, onCambio }: { pestanas: [Pestana, string, ReactNode?][]; valor: Pestana; onCambio: (p: Pestana) => void }) {
  const nav = useRef<HTMLElement>(null);
  const raya = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const mover = () => {
      const b = nav.current?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (b && raya.current) {
        raya.current.style.width = `${b.offsetWidth}px`;
        raya.current.style.transform = `translateX(${b.offsetLeft}px)`;
      }
    };
    mover();
    const o = new ResizeObserver(mover);
    if (nav.current) o.observe(nav.current);
    return () => o.disconnect();
  });
  return (
    <nav className="g12-pestanas" role="tablist" ref={nav}>
      <span className="raya" ref={raya} aria-hidden="true" />
      {pestanas.map(([p, nombre, cuenta]) => (
        <button key={p} role="tab" aria-selected={p === valor} onClick={() => onCambio(p)}>
          {nombre}
          {cuenta}
        </button>
      ))}
    </nav>
  );
}

/** En pantalla las tablas se deslizan; en la imagen van enteras */
function imagen() {
  const origen = document.querySelector<HTMLElement>("#st-imagen")!;
  const tablas = [...origen.querySelectorAll<HTMLTableElement>("table")];
  const copia = document.createElement("div");
  copia.style.width = `${Math.max(...tablas.map((t) => t.scrollWidth || t.offsetWidth))}px`;
  copia.style.display = "grid";
  copia.style.gap = "16px";
  tablas.forEach((t) => copia.append(t.cloneNode(true)));
  return pngDe(copia);
}
