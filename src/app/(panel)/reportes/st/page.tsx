"use client";

import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Desplegable, Segmento } from "@/componentes/controles";
import {
  Flotante,
  navegarConFlechas,
  useFlotante,
} from "@/componentes/flotante";
import { Icono } from "@/componentes/icono";
import { BotonImagen } from "@/componentes/boton-imagen";
import { useNotificar } from "@/componentes/notas";
import { ConfiguracionStVista } from "@/componentes/st/configuracion";
import { ConsultaFechas } from "@/componentes/st/fechas-malla";
import { SolicitudesSt } from "@/componentes/st/solicitudes";
import { useMenuPicking } from "@/componentes/st/editar-picking";
import { VistaMovilSt } from "@/componentes/st/movil";
import {
  colorExcel,
  dePicking,
  ddmm,
  diasCerrados,
  TablaResumen,
  VistaDetallada,
} from "@/componentes/st/vistas";
import { useSesion } from "@/hooks/use-sesion";
import { useEnVivo } from "@/componentes/en-vivo";
import { NOMBRE_PAIS, usePais } from "@/hooks/use-pais";
import {
  reporteSt,
  type ActualizacionSt,
  type AlcanceSt,
  type EstadoSt,
  type ReporteSt,
  type VistaSt,
} from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { duracion, fechaHora, hora } from "@/lib/formato";
import { pngDe } from "@/lib/imagen";

/*
 * Reporte ST, como el G12: lo arma el backend en segundo plano cuando alguien
 * pulsa «Actualizar» y lo ve igual todo el equipo. Cada panel abierto pregunta
 * por el estado (cada 2 s mientras alguien actualiza, cada 20 s si no) y, si
 * cambió la versión, vuelve a pedir el reporte.
 *
 * Pestañas: ST (recepción y transferencia, y las fechas), RT y DT (los
 * pickings), Consultar fechas (transferencia ↔ recepción según la malla, para
 * una lista pegada de Excel), Solicitudes (cada petición a Ripley) y Configuración. Las tres
 * primeras se ven detalladas (día a día, como el panel de prueba) o resumidas
 * (como el Excel); en las dos, al pasar el ratón por un día se ve lo que lo une.
 *
 * Todo se lee desde hoy. Cuántas semanas (ST) y cuántos días (RT y DT) se
 * eligen aquí, y «Actualizar» deja escoger qué parte: todo, solo el ST o solo
 * los pickings (la otra se queda como estaba).
 */

type Pestana = "st" | "rt" | "dt" | "fechas" | "solicitudes" | "config";
type Forma = "detallada" | "resumida";
const DEL_REPORTE = new Set<Pestana>(["st", "rt", "dt"]);
const SEMANAS_MAXIMAS = 8;
const DIAS_MAXIMOS = 30;
const SEMANAS_POR_DEFECTO = 4;
const DIAS_POR_DEFECTO = 7;
const ESTADO_ACT: Record<string, string> = {
  terminada: "terminó",
  cancelada: "se canceló",
  abandonada: "se interrumpió",
  fallida: "falló",
};

export default function PaginaReporteSt() {
  const { pais } = usePais();
  return <ReporteStPagina key={pais} pais={pais} />;
}

function ReporteStPagina({ pais }: { pais: Pais }) {
  const cliente = useQueryClient();
  const notificar = useNotificar();
  const { sesion } = useSesion();
  const yo = sesion?.usuario.email ?? null;
  const [pestana, setPestana] = useState<Pestana>("st");
  // Al ir a «Solicitudes» desde el aviso de errores, se abre con solo los errores
  const [soloErrores, setSoloErrores] = useState(false);
  const irA = (p: Pestana, errores = false) => {
    setSoloErrores(errores);
    setPestana(p);
  };
  const [forma, setForma] = useState<Forma>("detallada");
  const [vista, setVista] = useState<VistaSt>("recepcion");
  const [semanasElegidas, setSemanas] = useState<number | null>(null);
  const [diasElegidos, setDias] = useState<number | null>(null);
  const [filtro, setFiltro] = useState("");
  // Los días sin ninguna agenda abierta no se ven, salvo que se pidan
  const [verCerrados, setVerCerrados] = useState(false);
  const [lanzando, setLanzando] = useState(false);
  const [, setTic] = useState(0);

  const { conectado: enVivo } = useEnVivo();
  const estado = useQuery({
    queryKey: ["st-estado", pais],
    queryFn: () => reporteSt.estado(pais),
    // Con Nexo en vivo los cambios (y el progreso) llegan solos; sin él, se pregunta como antes
    refetchInterval: (q) => (enVivo ? false : (q.state.data as EstadoSt | undefined)?.enCurso ? 2000 : 20_000),
    refetchIntervalInBackground: false,
  });
  const e = estado.data;
  const a = e?.enCurso ?? null;
  const reporte = useQuery({
    queryKey: ["st-reporte", pais, e?.version ?? null],
    queryFn: () => reporteSt.ver(pais),
    enabled: !!e,
    staleTime: Infinity,
    placeholderData: (previo) => previo,
  });
  const r = reporte.data?.reporte ?? null;
  // Las del último reporte, hasta que se elijan otras
  const semanas =
    semanasElegidas ?? r?.parametros.semanas ?? SEMANAS_POR_DEFECTO;
  const dias = diasElegidos ?? r?.picking?.dias ?? DIAS_POR_DEFECTO;

  // «lleva 1 min 12 s»
  useEffect(() => {
    if (!a) return;
    const t = setInterval(() => setTic((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [a]);

  // Cómo salió un cambio de días de RT o DT (lo hace el servidor, como una actualización)
  const avisarCambio = (c: ActualizacionSt) => {
    const servicio = c.tabla === "pickingDt" ? "DT" : "RT";
    const total = c.resumen?.total ?? c.total;
    const hechos = c.resumen
      ? c.resumen.total - c.resumen.error - c.resumen.omitidas
      : null;
    const dias = (n: number) => (n === 1 ? "1 día" : `${n} días`);
    const quien =
      c.usuarioEmail === yo ? "" : ` Por ${c.usuarioEmail ?? "otra persona"}.`;
    if (c.estado === "terminada" && hechos !== null) {
      if (!c.error)
        notificar(
          `Picking ${servicio} cambiado`,
          `${dias(hechos)} cambiado${hechos === 1 ? "" : "s"} en Ripley.${quien}`,
          "bien",
        );
      else
        notificar(
          hechos
            ? `Picking ${servicio}: ${hechos} de ${dias(total)} cambiados`
            : `Picking ${servicio}: no se cambió ningún día`,
          c.error,
          hechos ? "alerta" : "mal",
        );
    } else if (c.estado === "cancelada")
      notificar(
        `Cambio del picking ${servicio} cancelado`,
        `Alcanzaron a pasar ${c.hechas} de ${dias(total)} (y los que ya estaban en marcha); el reporte se corrige con esos.`,
        "alerta",
      );
    else
      notificar(
        `El cambio del picking ${servicio} ${ESTADO_ACT[c.estado] ?? c.estado}`,
        c.error ?? undefined,
        "mal",
      );
  };

  // Avisa cuando termina una actualización (la mía, o la de otra persona si ya estaba mirando)
  const antes = useRef<EstadoSt | undefined>(undefined);
  useEffect(() => {
    const previo = antes.current;
    antes.current = e;
    const fue = previo?.enCurso;
    if (!fue || e?.enCurso) return;
    // Un cambio de días de RT o DT: cómo salió viene en su fila
    if (fue.tipo === "cambio") {
      if (e?.cambio?.id === fue.id) avisarCambio(e.cambio);
      return;
    }
    if (!e?.ultima || e.ultima.id !== fue.id) return;
    const u = e.ultima;
    const mia = u.usuarioEmail === yo;
    if (u.estado === "terminada")
      notificar(
        "Reporte ST actualizado",
        u.error
          ? `${u.error} Revísalas en «Solicitudes».`
          : mia
            ? "Ya lo ve todo el equipo."
            : `Por ${u.usuarioEmail ?? "otra persona"}.`,
        u.error ? "alerta" : "bien",
      );
    else
      notificar(
        `La actualización ${ESTADO_ACT[u.estado] ?? u.estado}`,
        u.error ?? undefined,
        "alerta",
      );
  }, [e]); // eslint-disable-line react-hooks/exhaustive-deps

  const actualizar = async (alcance: AlcanceSt) => {
    setLanzando(true);
    try {
      await reporteSt.actualizar(pais, { alcance, semanas, dias });
      await cliente.invalidateQueries({ queryKey: ["st-estado", pais] });
    } catch (err) {
      notificar("No se pudo actualizar", (err as Error).message, "mal");
    } finally {
      setLanzando(false);
    }
  };
  const cancelar = async () => {
    if (!a) return;
    try {
      await reporteSt.cancelar(pais, a.id);
      await cliente.invalidateQueries({ queryKey: ["st-estado", pais] });
      if (a.tipo !== "cambio")
        notificar(
          "Actualización cancelada",
          "La tienda en marcha termina; las demás no se piden.",
          "alerta",
        );
    } catch (err) {
      notificar("No se pudo cancelar", (err as Error).message, "mal");
    }
  };

  const fallidas = r?.cobertura.fallidas ?? [];
  const deTabla = (...agendas: string[]) =>
    fallidas.filter((f) => agendas.includes(f.agenda)).length;
  const cuenta = (n: number) =>
    n ? <span className="g12-p-cuenta mal">{n}</span> : null;
  const conError = e?.ultima?.resumen?.error ?? 0;
  const pestanas: [Pestana, string, ReactNode?][] = [
    [
      "st",
      "ST",
      cuenta(deTabla("recepcion", "transferencia", "simulacion", "leadtime")),
    ],
    ["rt", "RT", cuenta(deTabla("pickingRt"))],
    ["dt", "DT", cuenta(deTabla("pickingDt"))],
    ["fechas", "Consultar fechas"],
    ["solicitudes", "Solicitudes", cuenta(conError)],
    ["config", "Configuración"],
  ];
  const tabla =
    pestana === "rt" ? "pickingRt" : pestana === "dt" ? "pickingDt" : vista;
  // RT y DT enseñan los pickings, que van aparte de las tiendas del ST
  const rp =
    r && (tabla === "pickingRt" || tabla === "pickingDt")
      ? dePicking(r, tabla)
      : null;
  const cerrados = r ? diasCerrados(rp ?? r, tabla).size : 0;
  // RT y DT: el clic derecho cambia el asignado o activa un día
  const editar = useMenuPicking({
    pais,
    tabla: tabla === "pickingRt" || tabla === "pickingDt" ? tabla : null,
    r: rp,
    filtro,
    ocupado: a,
    yo,
  });

  return (
    <>
      <div className="cabecera">
        <div>
          <h1>Reporte ST</h1>
          <p>
            Recepción y transferencia de las tiendas, cruzadas con la malla de
            Lead time, sus pickings RT y DT, y la fecha teórica frente a la
            real. La ve igual todo el equipo.
          </p>
        </div>
      </div>
      <Pestanas pestanas={pestanas} valor={pestana} onCambio={irA} />

      {pestana !== "config" && pestana !== "fechas" && (
        <BarraEstado
          e={e}
          r={r}
          yo={yo}
          reporte={DEL_REPORTE.has(pestana)}
          irA={setPestana}
          lanzando={lanzando}
          semanas={semanas}
          dias={dias}
          onActualizar={actualizar}
        >
          {DEL_REPORTE.has(pestana) && (
            <>
              <Segmento
                etiqueta="Forma"
                valor={forma}
                onCambio={setForma}
                opciones={[
                  { valor: "detallada", texto: "Detallada" },
                  { valor: "resumida", texto: "Resumida" },
                ]}
              />
              {forma === "detallada" && pestana === "st" && (
                <Segmento
                  etiqueta="Agenda"
                  valor={vista}
                  onCambio={setVista}
                  opciones={[
                    { valor: "recepcion", texto: "Recepción" },
                    { valor: "transferencia", texto: "Transferencia" },
                  ]}
                />
              )}
              <div
                className="st-rango"
                title={
                  pestana === "st"
                    ? "Cuántas semanas desde hoy se leen al actualizar el ST"
                    : "Cuántos días desde hoy se leen al actualizar RT y DT"
                }
              >
                {pestana === "st" ? (
                  <Desplegable
                    etiqueta="Semanas a leer"
                    valor={String(semanas)}
                    onCambio={(v) => setSemanas(Number(v))}
                    opciones={Array.from(
                      { length: SEMANAS_MAXIMAS },
                      (_, i) => ({
                        valor: String(i + 1),
                        texto: i ? `${i + 1} semanas` : "1 semana",
                      }),
                    )}
                  />
                ) : (
                  <Desplegable
                    etiqueta="Días a leer"
                    valor={String(dias)}
                    onCambio={(v) => setDias(Number(v))}
                    opciones={Array.from({ length: DIAS_MAXIMOS }, (_, i) => ({
                      valor: String(i + 1),
                      texto: i ? `${i + 1} días` : "1 día",
                    }))}
                  />
                )}
              </div>
              <div className="control st-buscar">
                <Icono nombre="buscar" />
                <input
                  value={filtro}
                  onChange={(x) => setFiltro(x.target.value)}
                  placeholder="Buscar tienda"
                  aria-label="Buscar tienda"
                />
              </div>
              <button
                type="button"
                className="btn icono secundario st-ver-cerrados"
                aria-pressed={verCerrados}
                disabled={!cerrados}
                onClick={() => setVerCerrados((v) => !v)}
                aria-label={
                  verCerrados
                    ? "Ocultar los días sin agendas activas"
                    : "Mostrar los días sin agendas activas"
                }
                title={
                  !cerrados
                    ? "Todos los días tienen alguna agenda activa"
                    : verCerrados
                      ? "Ocultar los días sin agendas activas"
                      : `Mostrar los días sin agendas activas (${cerrados})`
                }
              >
                <Icono nombre="ojo" />
              </button>
              <BotonImagen
                modo="copiar"
                soloIcono
                clase="btn icono secundario"
                deshabilitado={!r}
                generar={() => imagen()}
                aviso="Reporte copiado como imagen"
              />
            </>
          )}
        </BarraEstado>
      )}
      <Progreso e={e} yo={yo} onCancelar={cancelar} />

      {estado.isError && (
        <div className="aviso-linea error" role="alert">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{(estado.error as Error).message}</span>
        </div>
      )}

      <ConsultaFechas pais={pais} visible={pestana === "fechas"} />
      {pestana === "config" && (
        <ConfiguracionStVista
          pais={pais}
          onGuardado={() =>
            cliente.invalidateQueries({ queryKey: ["st-estado", pais] })
          }
        />
      )}
      {pestana === "solicitudes" && (
        <SolicitudesSt
          pais={pais}
          estado={e}
          filtroInicial={soloErrores ? "error" : ""}
        />
      )}

      {DEL_REPORTE.has(pestana) &&
        (!r ? (
          <section className="bloque st-caja">
            {reporte.isLoading || !e ? (
              <div style={{ display: "grid", gap: 8, padding: 14 }}>
                {Array.from({ length: 8 }, (_, k) => (
                  <div key={k} className="esqueleto" style={{ height: 30 }} />
                ))}
              </div>
            ) : (
              <div className="vacio" style={{ padding: "36px 16px" }}>
                <h2>Todavía no hay Reporte ST de {NOMBRE_PAIS[pais]}</h2>
                <p>
                  Configura las tiendas en «Configuración» y pulsa «Actualizar».
                  Lo verá todo el equipo.
                </p>
              </div>
            )}
          </section>
        ) : (
          <>
            {pestana === "st" && (
              <Avisos
                r={r}
                irAConfig={() => irA("config")}
                irASolicitudes={() => irA("solicitudes", true)}
              />
            )}
            <Resumen
              r={r}
              picking={pestana === "st" ? undefined : (rp ?? false)}
            />
            {editar.menu && !!rp?.grupos.length && (
              <p className="st-pista">
                <Icono nombre="info" />
                <span className="st-solo-escritorio">
                  Clic derecho en el día de una tienda para cambiar su asignado
                  o activarlo y desactivarlo; en la fecha de la columna, para
                  activarla o desactivarla en todas las tiendas. Los cambios
                  quedan marcados sin guardar hasta que le des a «Guardar».
                </span>
                <span className="st-solo-movil">
                  Mantén pulsada una tienda para cambiar su asignado o activar
                  el día; mantén pulsado el día de arriba para activarlo o
                  desactivarlo en todas. Se guardan juntos con «Guardar».
                </span>
              </p>
            )}
            <section
              className="bloque st-caja g12-entra"
              id="st-imagen"
              key={pestana}
            >
              <div className="st-cuerpo">
                {pestana !== "st" && !rp?.grupos.length ? (
                  <div className="vacio" style={{ padding: "36px 16px" }}>
                    <h2>
                      {rp
                        ? `Sin tiendas de picking ${pestana === "rt" ? "RT" : "DT"}`
                        : "Este reporte es de antes"}
                    </h2>
                    <p>
                      {rp
                        ? `Los pickings van aparte de las tiendas del ST: añade sus tiendas en «Configuración», «Picking ${pestana === "rt" ? "RT" : "DT"}», y pulsa «Actualizar».`
                        : "Se generó cuando los pickings iban con las tiendas del ST. Pulsa «Actualizar» para leerlos con su propia lista de tiendas."}
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="st-solo-movil">
                      <VistaMovilSt
                        key={tabla}
                        r={editar.r ?? rp ?? r}
                        tabla={
                          pestana === "st" && forma === "resumida"
                            ? "recepcion"
                            : tabla
                        }
                        filtro={filtro}
                        ocultarCerrados={!verCerrados}
                        menu={editar.menu}
                      />
                    </div>
                    <div className="st-solo-escritorio">
                      {forma === "detallada" ? (
                        <VistaDetallada
                          r={editar.r ?? rp ?? r}
                          vista={tabla}
                          filtro={filtro}
                          ocultarCerrados={!verCerrados}
                          menu={editar.menu}
                        />
                      ) : pestana === "st" ? (
                        <div className="st-resumida">
                          <h3 className="st-subtitulo">Recepción ST</h3>
                          <TablaResumen
                            r={r}
                            filtro={filtro}
                            tabla="recepcion"
                            ocultarCerrados={!verCerrados}
                          />
                        </div>
                      ) : (
                        <div className="st-resumida">
                          <h3 className="st-subtitulo">
                            {pestana === "rt"
                              ? "Picking RT: retiro en tienda"
                              : "Picking DT: despacho"}
                          </h3>
                          <TablaResumen
                            r={editar.r ?? rp ?? r}
                            filtro={filtro}
                            tabla={pestana === "rt" ? "pickingRt" : "pickingDt"}
                            ocultarCerrados={!verCerrados}
                            menu={editar.menu}
                          />
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </section>
          </>
        ))}
      {editar.vista}
    </>
  );
}

/* ───────── La barra: el estado a la izquierda, las herramientas y un solo botón primario a la derecha ───────── */
function BarraEstado({
  e,
  r,
  yo,
  reporte,
  irA,
  lanzando,
  semanas,
  dias,
  onActualizar,
  children,
}: {
  e: EstadoSt | undefined;
  r: ReporteSt | null;
  yo: string | null;
  reporte: boolean;
  irA: (p: Pestana) => void;
  lanzando: boolean;
  semanas: number;
  dias: number;
  onActualizar: (alcance: AlcanceSt) => void;
  children?: ReactNode;
}) {
  const menu = useFlotante();
  const a = e?.enCurso;
  const cambio = a?.tipo === "cambio";
  const sem = semanas === 1 ? "1 semana" : `${semanas} semanas`;
  const di = dias === 1 ? "1 día" : `${dias} días`;
  const elegir = (alcance: AlcanceSt) => {
    menu.cerrar();
    onActualizar(alcance);
  };
  // Sin reporte guardado, una parte sola no tiene con qué juntarse: se actualiza todo
  const sinReporte = !r;
  const u = e?.ultima;
  // Un día de RT o DT cambiado desde el reporte después de la actualización
  const editado = r?.editado && (
    <span className="g12-estado-texto">
      · {r.editado.tabla === "pickingRt" ? "RT" : "DT"} cambiado por{" "}
      <b>{r.editado.por ?? "—"}</b> a las {hora(new Date(r.editado.en))}
    </span>
  );
  let estado: ReactNode;
  if (a)
    estado = (
      <>
        <span className="etiqueta primaria g12-chip-curso">
          {cambio
            ? `Cambiando ${a.tabla === "pickingDt" ? "DT" : "RT"}`
            : "Actualizando"}
        </span>
        <span className="g12-estado-texto">
          {a.usuarioEmail === yo ? (
            cambio ? (
              "Nadie puede actualizar hasta que termine"
            ) : (
              "El reporte cambia aquí cuando termina"
            )
          ) : (
            <>
              por <b>{a.usuarioEmail ?? "alguien"}</b>: nadie más puede
              actualizar mientras tanto
            </>
          )}
        </span>
      </>
    );
  else if (u) {
    const errores = u.resumen?.error ?? 0;
    const nombre =
      u.estado === "terminada"
        ? u.error
          ? "Actualizado con errores"
          : "Actualizado"
        : ((
            {
              cancelada: "Cancelada",
              abandonada: "Interrumpida",
              fallida: "Falló",
            } as Record<string, string>
          )[u.estado] ?? u.estado);
    const tono =
      u.estado === "terminada" ? (u.error ? "alerta" : "bien") : "mal";
    estado = (
      <>
        <span className={`etiqueta ${tono}`}>{nombre}</span>
        <span className="g12-estado-texto">
          por <b>{u.usuarioEmail ?? "—"}</b> ·{" "}
          {fechaHora(new Date(u.fin ?? u.inicio))}
          {u.fin
            ? ` · ${duracion(+new Date(u.fin) - +new Date(u.inicio))}`
            : ""}
        </span>
        {editado}
        {errores > 0 && (
          <button
            type="button"
            className="g12-enlace"
            onClick={() => irA("solicitudes")}
          >
            {errores} {errores === 1 ? "petición" : "peticiones"} con error
          </button>
        )}
        {u.error && !errores && u.estado !== "terminada" && (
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
        {editado}
      </>
    );
  else
    estado = (
      <span className="g12-estado-texto">
        Todavía nadie ha generado el Reporte ST de este país: pulsa
        «Actualizar». Lo verá todo el equipo.
      </span>
    );

  return (
    <section
      className={`bloque g12-estado-barra st-estado-barra${reporte ? " con-herramientas" : ""}`}
    >
      <div className="g12-estado">{estado}</div>
      <div className="g12-herramientas">
        {children}
        <button
          type="button"
          ref={menu.ancla}
          className="btn primario"
          aria-haspopup="menu"
          aria-expanded={menu.abierto}
          disabled={lanzando || !!a || !e}
          onClick={menu.alternar}
        >
          {lanzando || a ? (
            <span className="giro-chico" />
          ) : (
            <Icono nombre="recargar" />
          )}
          {a ? (cambio ? "Cambiando…" : "Actualizando…") : "Actualizar"}
          {!a && !lanzando && (
            <Icono
              nombre="abajo"
              estilo={{ width: 15, height: 15, marginRight: -4 }}
            />
          )}
        </button>
        <Flotante
          abierto={menu.abierto}
          onCerrar={menu.cerrar}
          ancla={menu.ancla}
          clase="panel-menu"
          alinear="fin"
          ancho={310}
        >
          <div
            role="menu"
            className="menu-flotante"
            onKeyDown={(ev) => navegarConFlechas(ev, ".item")}
          >
            <button
              type="button"
              role="menuitem"
              className="item"
              disabled={!!a || lanzando}
              onClick={() => elegir("todo")}
            >
              <Icono nombre="recargar" />
              <span>
                <b>Todo</b>
                <small>
                  El ST ({sem}) y los pickings RT y DT ({di})
                </small>
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="item"
              disabled={sinReporte || !!a || lanzando}
              onClick={() => elegir("st")}
            >
              <Icono nombre="tabla" />
              <span>
                <b>Solo ST</b>
                <small>
                  Recepción, transferencia y fechas, {sem}. RT y DT se quedan
                  como están
                </small>
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="item"
              disabled={sinReporte || !!a || lanzando}
              onClick={() => elegir("picking")}
            >
              <Icono nombre="calendario" />
              <span>
                <b>Solo RT y DT</b>
                <small>Los pickings, {di}. El ST se queda como está</small>
              </span>
            </button>
            <span className="separador" />
            <p className="g12-menu-pie">
              {sinReporte ? "La primera vez se actualiza todo. " : ""}
              Todo se lee desde hoy. Lo hace el servidor: lo verá todo el equipo
              y mientras tanto nadie más puede actualizar.
            </p>
          </div>
        </Flotante>
      </div>
    </section>
  );
}

/* ───────── La actualización en curso, como en el G12: quién, desde cuándo, cada grupo ───────── */
function Progreso({
  e,
  yo,
  onCancelar,
}: {
  e: EstadoSt | undefined;
  yo: string | null;
  onCancelar: () => void;
}) {
  const a = e?.enCurso ?? null;
  const ultimo = useRef(a);
  if (a) ultimo.current = a;
  const x = a ?? ultimo.current;
  if (!x) return <div className="g12-progreso cerrado" />;
  const pasos = x.pasos ?? [];
  const mio = x.usuarioEmail === yo;
  // Un cambio de días de RT o DT (clic derecho) se sigue igual, contando días
  const cambio = x.tipo === "cambio";
  const que = cambio
    ? `cambiando días del picking ${x.tabla === "pickingDt" ? "DT" : "RT"}`
    : "actualizando el Reporte ST";
  const unidad = cambio ? "días" : "tiendas";
  const actual =
    pasos.find((p) => p.hechas > 0 && p.hechas < p.total) ??
    pasos.find((p) => p.hechas < p.total);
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
              Desde las {hora(new Date(x.inicio))} · lleva{" "}
              {duracion(Date.now() - +new Date(x.inicio))}
              {actual ? (
                <>
                  {" "}
                  · ahora: <b>{actual.titulo}</b>
                </>
              ) : null}
              {x.actual ? ` · última tienda: ${x.actual}` : ""}
            </small>
          </div>
          <span
            className="g12-progreso-cifra"
            title={cambio ? "Días terminados" : "Tiendas terminadas"}
          >
            {x.hechas}
            <small>/{x.total}</small>
          </span>
          {mio && a && (
            <button
              type="button"
              className="btn secundario chico g12-cancelar"
              onClick={onCancelar}
            >
              Cancelar
            </button>
          )}
        </div>
        <div
          className="g12-progreso-barra"
          role="progressbar"
          aria-label={cambio ? "Días terminados" : "Tiendas terminadas"}
          aria-valuemin={0}
          aria-valuemax={x.total}
          aria-valuenow={x.hechas}
        >
          <span
            style={{
              width: `${Math.max(3, Math.round((x.hechas / Math.max(x.total, 1)) * 100))}%`,
            }}
          />
        </div>
        {pasos.length > 0 && (
          <ol className="g12-pasos">
            {pasos.map((p) => {
              const est =
                p.hechas >= p.total
                  ? p.errores
                    ? "fallo"
                    : "hecho"
                  : p === actual
                    ? "actual"
                    : "pendiente";
              return (
                <li
                  key={p.clave}
                  className={est}
                  title={`${p.hechas} de ${p.total} ${unidad}${p.errores ? (cambio ? ` · ${p.errores} sin cambiar` : ` · ${p.errores} peticiones con error`) : ""}`}
                >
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
            ? "Lo hace el servidor: puedes cerrar la pestaña. Mientras tanto nadie puede actualizar; al terminar, el reporte se corrige para todo el equipo."
            : "Lo hace el servidor: puedes cerrar la pestaña. El reporte cambia aquí para todo el equipo cuando termina; las peticiones se ven en «Solicitudes» según avanza."}
        </p>
      </div>
    </div>
  );
}

/** Una tira con lo esencial, como el panel de prueba */
/** picking: el reporte armado con un picking (false si el reporte no lo trae); sin él, el del ST */
function Resumen({
  r,
  picking,
}: {
  r: ReporteSt;
  picking?: ReporteSt | false;
}) {
  const enMalla = r.grupos
    .flatMap((g) => g.tiendas)
    .filter((t) => t.malla).length;
  const base = picking || r;
  const f = base.parametros.fechas;
  const rango = (
    <div>
      <small>Rango</small>
      <b>
        {ddmm(f[0])} – {ddmm(f.at(-1)!)}
      </b>
    </div>
  );
  const uso = (
    <div className="st-resumen-escala">
      <small>Uso</small>
      <span className="tira">
        {Array.from({ length: 11 }, (_, i) => (
          <i key={i} style={{ background: colorExcel(i * 10) }} />
        ))}
      </span>
    </div>
  );
  if (picking !== undefined) {
    const tiendas = picking ? picking.grupos.flatMap((g) => g.tiendas) : [];
    const sinRespuesta = tiendas.filter(
      (t) => (t.pickingRt ?? t.pickingDt)?.error,
    ).length;
    return (
      <div className="st-resumen">
        {rango}
        <div>
          <small>Tiendas</small>
          <b>{picking ? tiendas.length : "—"}</b>
        </div>
        <div>
          <small>Grupos</small>
          <b>{picking ? picking.grupos.length : "—"}</b>
        </div>
        <div>
          <small>Desde</small>
          <b>Hoy, {ddmm(base.parametros.hoy)}</b>
        </div>
        <div>
          <small>Sin respuesta</small>
          <b>{picking ? sinRespuesta : "—"}</b>
        </div>
        {uso}
      </div>
    );
  }
  return (
    <div className="st-resumen">
      {rango}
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
        <b
          title={
            r.malla.grupos
              ?.map((g) => `${g.nombre}: ${g.de.join(", ")}`)
              .join("\n") ??
            r.malla.archivo ??
            undefined
          }
        >
          {r.malla.grupos?.map((g) => g.nombre).join(", ") ??
            r.malla.grupo?.nombre ??
            "—"}
        </b>
      </div>
      <div>
        <small>Eventos</small>
        <b>
          {r.malla.eventos.length
            ? r.malla.eventos.map((x) => x.nombre).join(", ")
            : "Ninguno"}
        </b>
      </div>
      {uso}
    </div>
  );
}

/** Qué se leía en cada petición, para contar las que fallaron */
const QUE_FALLO: Record<string, [string, string]> = {
  simulacion: ["simulación", "simulaciones"],
  recepcion: ["recepción", "recepciones"],
  transferencia: ["transferencia", "transferencias"],
  pickingRt: ["picking RT", "pickings RT"],
  pickingDt: ["picking DT", "pickings DT"],
  leadtime: ["Lead time", "Lead time"],
  ids: ["guardado de ids", "guardados de ids"],
};

function Avisos({
  r,
  irAConfig,
  irASolicitudes,
}: {
  r: ReporteSt;
  irAConfig: () => void;
  irASolicitudes: () => void;
}) {
  const chile = r.parametros.pais === "CL";
  const fallidas = r.cobertura.fallidas;
  const sinSim = r.grupos
    .flatMap((g) => g.tiendas)
    .filter(
      (t) =>
        t.fechas.avisoReal &&
        !fallidas.some(
          (x) => x.codigo === t.codigo && x.agenda === "simulacion",
        ),
    ).length;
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
            {sinSim} {sinSim === 1 ? "tienda sin" : "tiendas sin"} fecha real:
            falta la simulación o su región y {chile ? "comuna" : "distrito"}.{" "}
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
            {fallidas.length}{" "}
            {fallidas.length === 1 ? "lectura falló" : "lecturas fallaron"} (
            {porTipo(fallidas)}). Las tiendas con la simulación fallida salen
            con la fecha real apagada.{" "}
            <button
              type="button"
              className="enlace-mini"
              onClick={irASolicitudes}
            >
              Ver el detalle en «Solicitudes»
            </button>
          </span>
        </div>
      )}
    </div>
  );
}

/** «2 simulaciones, 1 recepción» */
function porTipo(fallidas: { agenda: string }[]) {
  const cuentas = new Map<string, number>();
  for (const x of fallidas)
    cuentas.set(x.agenda, (cuentas.get(x.agenda) ?? 0) + 1);
  return [...cuentas]
    .map(([agenda, n]) => {
      const [uno, varios] = QUE_FALLO[agenda] ?? [agenda, agenda];
      return `${n} ${n === 1 ? uno : varios}`;
    })
    .join(", ");
}

/* Las pestañas, con la misma raya que se desliza del G12 */
function Pestanas({
  pestanas,
  valor,
  onCambio,
}: {
  pestanas: [Pestana, string, ReactNode?][];
  valor: Pestana;
  onCambio: (p: Pestana) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const raya = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const mover = () => {
      const b = nav.current?.querySelector<HTMLElement>(
        '[aria-selected="true"]',
      );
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
        <button
          key={p}
          role="tab"
          aria-selected={p === valor}
          onClick={() => onCambio(p)}
        >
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
  // Las de escritorio, también en el celular (donde no se ven): no las fichas del celular
  const tablas = [
    ...origen.querySelectorAll<HTMLTableElement>(".st-solo-escritorio table"),
  ];
  const copia = document.createElement("div");
  const ancho = Math.max(
    0,
    ...tablas.map((t) => t.scrollWidth || t.offsetWidth),
  );
  // Ocultas no miden: la imagen toma su ancho
  if (ancho) copia.style.width = `${ancho}px`;
  copia.style.display = "grid";
  copia.style.gap = "16px";
  tablas.forEach((t) => copia.append(t.cloneNode(true)));
  // Es ancha: a 3× se leen los números al pegarla
  return pngDe(copia);
}
