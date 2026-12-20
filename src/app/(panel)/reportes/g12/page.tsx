"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Flotante, navegarConFlechas, useFlotante } from "@/componentes/flotante";
import { Icono } from "@/componentes/icono";
import { BotonImagen } from "@/componentes/boton-imagen";
import { useNotificar } from "@/componentes/notas";
import { CLAVES_G12, DetalleFila, nombrePngG12, Plantilla, plantillaComoPng, tituloG12, fechaG12, type EstadoPlantilla } from "@/componentes/g12/plantilla";
import { PorCd } from "@/componentes/g12/por-cd";
import { filasCuadro, filtrosVacios, NOMBRE_TIPO_SOL, solicitudComoPng, Solicitudes, type EstadoSol } from "@/componentes/g12/solicitudes";
import { AvisoExcelViejo, OracleProgreso, excelDe } from "@/componentes/g12/oracle";
import { MonitoreoBanda } from "@/componentes/g12/monitoreo";
import { Peticiones } from "@/componentes/g12/peticiones";
import { Datos } from "@/componentes/g12/datos";
import type { FocoConsumos } from "@/componentes/g12/consumo-fechas";
import { ConfiguracionG12Vista } from "@/componentes/g12/configuracion";
import { LeadTime } from "@/componentes/g12/lead-time";
import { ConfigLeadTime } from "@/componentes/g12/lead-time-config";
import { useEnVivo } from "@/componentes/en-vivo";
import { usePais } from "@/hooks/use-pais";
import { useSesion } from "@/hooks/use-sesion";
import { g12, type ClaveG12, type EstadoG12, type ReporteG12 } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { duracion, fechaHora, hora, nf } from "@/lib/formato";

/*
 * El G12 compartido: uno por país, el mismo para todo el equipo. Lo actualiza
 * el backend en segundo plano, tabla por tabla; el panel pregunta el estado
 * cada 2 s (1,5 s con una en curso) y vuelve a pedir el reporte cuando cambia
 * su versión.
 */

export default function PaginaG12() {
  const { pais } = usePais();
  return <G12 key={pais} pais={pais} />;
}

type Pestana = "plantilla" | "porcd" | "peticiones" | "datos" | "solicitudes" | "leadtime" | "config";
const ESTADO_ACT: Record<string, string> = { terminada: "terminó", cancelada: "se canceló", abandonada: "se interrumpió", fallida: "falló" };

function G12({ pais }: { pais: Pais }) {
  const notificar = useNotificar();
  const cliente = useQueryClient();
  const { sesion } = useSesion();
  const yo = sesion?.usuario.email;
  const [pestana, setPestana] = useState<Pestana>("plantilla");
  // El clic derecho del DD Lima lleva a "Datos → Consumos del Oracle" con un grupo desplegado
  const [focoConsumos, setFocoConsumos] = useState<FocoConsumos | null>(null);
  const [detalle, setDetalle] = useState<{ clave: ClaveG12; indice: number } | null>(null);
  const [sol, setSol] = useState<EstadoSol>({ tipo: "picking", buscar: "", filtros: filtrosVacios(), elegida: {} });
  const [recien, setRecien] = useState<Set<string>>(new Set());
  const [buscarLt, setBuscarLt] = useState("");
  // Lead Time: la comparación en cuadros o su configuración (la hora de corte)
  const [ltConfig, setLtConfig] = useState(false);
  const [, setTic] = useState(0);

  const enVivo = useEnVivo();
  const estado = useQuery({
    queryKey: ["g12-estado", pais],
    queryFn: () => g12.estado(pais),
    // Con Nexo en vivo los cambios (y el progreso) llegan solos. Si el backend no recibe los
    // avisos de la base, «Mi Excel» se relee cada minuto; sin conexión, se pregunta como antes
    refetchInterval: (q) =>
      enVivo.conectado ? (enVivo.avisos ? false : 60_000) : (q.state.data as EstadoG12 | undefined)?.enCurso ? 1500 : 2000,
    staleTime: 0,
  });
  const e = estado.data;
  const reporte = useQuery({ queryKey: ["g12", pais, e?.version], queryFn: () => g12.ver(pais), enabled: !!e, placeholderData: (previo) => previo, staleTime: Infinity });
  const solicitudes = useQuery({ queryKey: ["g12-solicitudes", pais, e?.solicitudes], queryFn: () => g12.solicitudes(pais), enabled: !!e, placeholderData: (previo) => previo, staleTime: Infinity });
  const r = reporte.data;
  const s = solicitudes.data?.solicitudes ?? null;
  const a = e?.enCurso ?? null;

  // Lo que acaba de llegar destella con su color
  const hechasAntes = useRef<Set<string>>(new Set());
  useEffect(() => {
    const hechas = new Set((a?.cuadros ?? []).map((c) => c.clave as string));
    const nuevas = [...hechas].filter((c) => !hechasAntes.current.has(c));
    hechasAntes.current = hechas;
    if (!nuevas.length || !a) return;
    setRecien(new Set(nuevas));
    const t = setTimeout(() => setRecien(new Set()), 1400);
    return () => clearTimeout(t);
  }, [a?.cuadros.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // «lleva 1 min 12 s»
  useEffect(() => {
    if (!a) return;
    const t = setInterval(() => setTic((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [a]);

  const lanzar = async (cuerpo: Parameters<typeof g12.actualizar>[1]) => {
    try {
      const res = await g12.actualizar(pais, cuerpo);
      if (!res.actualizacion) notificar("Nada que actualizar", res.mensaje ?? "Las tablas ya son de hace un momento.", "primario");
      await cliente.invalidateQueries({ queryKey: ["g12-estado", pais] });
    } catch (err) {
      notificar("No se pudo actualizar", (err as Error).message, "mal");
    }
  };
  const cancelar = async () => {
    if (!a) return;
    try {
      await g12.cancelar(a.id);
      await cliente.invalidateQueries({ queryKey: ["g12-estado", pais] });
      notificar("Actualización cancelada", "La tabla en marcha termina; las demás no se piden.", "alerta");
    } catch (err) {
      notificar("No se pudo cancelar", (err as Error).message, "mal");
    }
  };

  // Avisos de lo que pasa mientras se mira: terminó la mía, el Excel subió (o nadie) las unidades del Oracle
  const antes = useRef<EstadoG12 | undefined>(undefined);
  useEffect(() => {
    const previo = antes.current;
    antes.current = e;
    if (!previo || !e) return;
    if (previo.enCurso && !e.enCurso && previo.enCurso.usuarioEmail === yo && e.ultima?.id === previo.enCurso.id)
      notificar(e.ultima.estado === "terminada" ? "G12 actualizado" : `La actualización ${ESTADO_ACT[e.ultima.estado] ?? e.ultima.estado}`, e.ultima.estado === "terminada" ? "Ya lo ve todo el equipo." : (e.ultima.error ?? undefined), e.ultima.estado === "terminada" ? "bien" : "alerta");
    const pa = previo.oracle?.pedido, pn = e.oracle?.pedido;
    if (pa?.estado === "pendiente" && pn && pn.creadoEn === pa.creadoEn) {
      if (pn.estado === "atendido") notificar("Unidades de DD Lima subidas", `Por ${excelDe(pn.atendidoPorEmail, yo)}${e.oracle?.carga ? ` (${nf(e.oracle.carga.filas)} filas)` : ""}: el G12 ya las usa.`);
      else if (pn.estado === "vencido") notificar("Nadie subió las unidades de DD Lima", "Ningún Excel de carga respondió: abre el tuyo y vuelve a actualizar.", "mal");
      else if (!pa.tomadoPorEmail && pn.tomadoPorEmail) notificar("Subiendo las unidades de DD Lima", `${excelDe(pn.tomadoPorEmail, yo)} está consultando el Oracle.`, "primario");
    }
  }, [e]); // eslint-disable-line react-hooks/exhaustive-deps

  // Las alertas del monitoreo las avisa el vigía de todo Nexo (componentes/vigia-g12.tsx)

  const cuentaSol = s ? (["picking", "recepcion", "despacho"] as const).reduce((t, x) => t + filasCuadro(s, x, sol).length, 0) : 0;
  const fallidas = (e?.ultima?.cuadros ?? []).filter((c) => c.fallo).length;
  const conError = (e?.ultima?.resumen?.error ?? 0) + fallidas;
  const pestanas: [Pestana, string, React.ReactNode?][] = [
    // PQT: la plantilla de paquetería (CD V.E.S.); GV - BT: gran volumen y Big Ticket (CD Aldeas)
    ["plantilla", "PQT"],
    ["porcd", "GV - BT"],
    ["peticiones", "Peticiones", conError ? <span className="g12-p-cuenta mal">{conError}</span> : null],
    ["datos", "Datos"],
    ["solicitudes", "Solicitudes", cuentaSol ? <span className="g12-p-cuenta">{cuentaSol > 999 ? "999+" : cuentaSol}</span> : null],
    ["leadtime", "Lead Time"],
    ["config", "Configuración"],
  ];

  const cargando = new Set<string>(a?.cuadroActual ? [a.cuadroActual] : []);
  const estadoPlantilla = (r: ReporteG12): EstadoPlantilla => ({ r, pais, cargando, recien, ocupado: !!a, onRecargar: (clave) => lanzar({ tipo: "tabla", claves: [clave] }), onFila: (clave, indice) => setDetalle({ clave, indice }),
    conDetalle: !!detalle,
    cerrarDetalle: () => setDetalle(null),
    onConsumos: (grupos) => {
      setFocoConsumos((f) => ({ grupos, n: (f?.n ?? 0) + 1 }));
      setPestana("datos");
    },
  });

  return (
    <>
      <div className="cabecera">
        <div>
          <h1>Reporte G12</h1>
          <p>La plantilla del Excel G12, armada con lo que responde Ripley. La ve igual todo el equipo.</p>
        </div>
      </div>
      <Pestanas
        pestanas={pestanas}
        valor={pestana}
        onCambio={(p) => {
          setFocoConsumos(null);
          setLtConfig(false);
          setPestana(p);
        }}
      />

      {pestana !== "config" && !(pestana === "leadtime" && ltConfig) && (
        <BarraEstado pestana={pestana} e={e} s={s} yo={yo} sol={sol} setSol={setSol} buscarLt={buscarLt} setBuscarLt={setBuscarLt} pais={pais} onLanzar={lanzar} irA={setPestana} onHoraCorte={() => setLtConfig(true)} />
      )}
      <Progreso a={a} yo={yo} onCancelar={cancelar} />
      <AvisoExcelViejo oracle={e?.oracle} pais={pais} />
      {(pestana === "plantilla" || pestana === "porcd" || pestana === "config") && <OracleProgreso oracle={e?.oracle} yo={yo} />}

      {(estado.isError || reporte.isError) && (
        <div className="aviso-linea error" role="alert">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{((estado.error ?? reporte.error) as Error).message}</span>
        </div>
      )}

      {(pestana === "plantilla" || pestana === "porcd") &&
        (r ? (
          pestana === "porcd" ? (
            <PorCd e={estadoPlantilla(r)} />
          ) : (
            <>
              <MonitoreoBanda m={r.monitoreo} pais={pais} hoy={r.parametros.hoy} conectados={e?.oracle?.conectados} />
              <Plantilla e={estadoPlantilla(r)} />
              <Cobertura r={r} />
            </>
          )
        ) : (
          <section className="bloque" style={{ padding: 16, display: "grid", gap: 10 }}>
            {Array.from({ length: 6 }, (_, k) => (
              <div key={k} className="esqueleto" style={{ height: 40 }} />
            ))}
          </section>
        ))}

      {pestana === "solicitudes" &&
        (s ? (
          <Solicitudes s={s} e={sol} setE={setSol} />
        ) : solicitudes.isLoading ? (
          <section className="bloque" style={{ padding: 16 }}>
            <div className="esqueleto" style={{ height: 40 }} />
          </section>
        ) : (
          <div className="bloque vacio">
            <h2>Todavía no hay solicitudes de este país</h2>
            <p>Pulsa «Actualizar» → «Solo las solicitudes», o actualiza todo el G12. Las verá todo el equipo.</p>
          </div>
        ))}

      {pestana === "peticiones" && <Peticiones pais={pais} estado={e} onReintentar={(claves) => lanzar({ tipo: "reintento", claves })} />}
      {pestana === "datos" && <Datos pais={pais} r={r} foco={focoConsumos} />}
      {pestana === "leadtime" &&
        (ltConfig ? (
          <ConfigLeadTime pais={pais} version={e?.version} yo={yo} onVolver={() => setLtConfig(false)} />
        ) : (
          <LeadTime pais={pais} version={e?.version} buscar={buscarLt} irAConfig={() => setPestana("config")} irAHoraCorte={() => setLtConfig(true)} />
        ))}
      {pestana === "config" && (
        <ConfiguracionG12Vista
          pais={pais}
          estado={e}
          yo={yo}
          onGuardado={() => {
            cliente.invalidateQueries({ queryKey: ["g12-estado", pais] });
            cliente.invalidateQueries({ queryKey: ["g12", pais] });
          }}
        />
      )}

      {detalle && r && <DetalleFila r={r} clave={detalle.clave} indice={detalle.indice} onCerrar={() => setDetalle(null)} />}
    </>
  );
}

/* ───────── Pestañas: una raya que se desliza bajo la elegida ───────── */
function Pestanas({ pestanas, valor, onCambio }: { pestanas: [Pestana, string, React.ReactNode?][]; valor: Pestana; onCambio: (p: Pestana) => void }) {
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

/* ───────── La barra: el mismo orden en todas las pestañas, un solo botón primario ───────── */
function BarraEstado({
  pestana,
  e,
  s,
  yo,
  sol,
  setSol,
  buscarLt,
  setBuscarLt,
  pais,
  onLanzar,
  irA,
  onHoraCorte,
}: {
  pestana: Pestana;
  e: EstadoG12 | undefined;
  s: import("@/lib/api/rutas").SolicitudesG12 | null;
  yo: string | undefined;
  sol: EstadoSol;
  setSol: (fn: (x: EstadoSol) => EstadoSol) => void;
  buscarLt: string;
  setBuscarLt: (v: string) => void;
  pais: Pais;
  onLanzar: (c: Parameters<typeof g12.actualizar>[1]) => void;
  irA: (p: Pestana) => void;
  onHoraCorte: () => void;
}) {
  const notificar = useNotificar();
  const menu = useFlotante();
  const lista = useRef<HTMLDivElement>(null);
  const a = e?.enCurso;
  const u = e?.ultima;
  const enSol = pestana === "solicitudes";
  const fallidas = (u?.cuadros ?? []).filter((c) => c.fallo).length;

  useEffect(() => {
    if (!menu.abierto) return;
    const t = setTimeout(() => lista.current?.querySelector<HTMLElement>(".item")?.focus(), 30);
    return () => clearTimeout(t);
  }, [menu.abierto]);

  let estado: React.ReactNode;
  if (a)
    estado = (
      <>
        <span className="etiqueta primaria g12-chip-curso">Actualizando</span>
        <span className="g12-estado-texto">
          {a.usuarioEmail === yo ? "Las tablas cambian aquí según terminan" : <>por <b>{a.usuarioEmail ?? "alguien"}</b>: nadie más puede actualizar mientras tanto</>}
        </span>
      </>
    );
  else if (enSol && s)
    estado = (
      <>
        <span className="etiqueta bien">Generadas</span>
        <span className="g12-estado-texto">
          por <b>{s.usuarioEmail ?? "—"}</b> · {fechaHora(new Date(s.generado))} · las mismas para todo el equipo
        </span>
      </>
    );
  else if (u) {
    const solo = u.tipo === "solicitudes";
    const nombre =
      u.estado === "terminada"
        ? solo
          ? "Solicitudes generadas"
          : fallidas
            ? "Actualizado con errores"
            : "Actualizado"
        : ({ cancelada: "Cancelada", abandonada: "Interrumpida", fallida: "Falló" } as Record<string, string>)[u.estado] ?? u.estado;
    const tono = u.estado === "terminada" ? (fallidas ? "alerta" : "bien") : "mal";
    estado = (
      <>
        <span className={`etiqueta ${tono}`}>{nombre}</span>
        <span className="g12-estado-texto">
          por <b>{u.usuarioEmail ?? "—"}</b> · {fechaHora(new Date(u.fin ?? u.inicio))}
          {u.fin ? ` · ${duracion(+new Date(u.fin) - +new Date(u.inicio))}` : ""}
        </span>
        {fallidas > 0 && (
          <button type="button" className="g12-enlace" onClick={() => irA("peticiones")}>
            {fallidas} {fallidas === 1 ? "tabla" : "tablas"} con error
          </button>
        )}
        {u.error && !fallidas && <span className="g12-estado-texto" style={{ color: "var(--mal)" }}>{u.error}</span>}
      </>
    );
  } else estado = <span className="g12-estado-texto">Todavía nadie ha generado el G12 de este país: pulsa «Actualizar». Lo verá todo el equipo.</span>;

  const generar = enSol && s ? () => solicitudComoPng(s, sol.tipo, pais) : () => plantillaComoPng(pestana === "porcd" ? "g12-por-cd" : "g12-plantilla");
  const elegir = (c: Parameters<typeof g12.actualizar>[1]) => {
    menu.cerrar();
    onLanzar(c);
  };

  return (
    <section className="bloque g12-estado-barra">
      <div className="g12-estado">{estado}</div>
      <div className="g12-herramientas">
        {enSol && (
          <div className="control g12-buscar">
            <Icono nombre="buscar" />
            <input placeholder="Buscar tienda, OPL o código" value={sol.buscar} aria-label="Buscar en las solicitudes" onChange={(ev) => setSol((x) => ({ ...x, buscar: ev.target.value }))} />
          </div>
        )}
        {pestana === "leadtime" && (
          <div className="control g12-buscar">
            <Icono nombre="buscar" />
            <input placeholder="Buscar sucursal o código" value={buscarLt} aria-label="Buscar en Lead Time" onChange={(ev) => setBuscarLt(ev.target.value)} />
          </div>
        )}
        {pestana === "leadtime" && (
          <button className="btn secundario" title="La hora de corte con la que se cuenta el día de venta, por cuadro o por fila" onClick={onHoraCorte}>
            <Icono nombre="reloj" />
            Hora de corte
          </button>
        )}
        {(enSol || pestana === "plantilla" || pestana === "porcd") && (<>
        <BotonImagen
          modo="copiar"
          deshabilitado={enSol ? !s : false}
          generar={generar}
          aviso={enSol ? `Solicitudes de ${NOMBRE_TIPO_SOL[sol.tipo].toLowerCase()} copiadas como imagen` : pestana === "porcd" ? "G12 por CD copiado como imagen" : "G12 copiado como imagen"}
        />
        <BotonImagen modo="descargar" soloIcono deshabilitado={enSol ? !s : false} generar={generar} nombre={nombrePngG12(pais, enSol ? `solicitudes-${sol.tipo}` : pestana === "porcd" ? "por-cd" : "")} titulo="Descargar la imagen" />
        </>)}
        {enSol && (
          <button
            className="btn secundario icono"
            title="Exportar las solicitudes a Excel (xlsx)"
            aria-label="Exportar a Excel"
            disabled={!s}
            onClick={async () => {
              try {
                const nombre = await g12.exportarSolicitudes(pais);
                notificar("Solicitudes exportadas", nombre);
              } catch (err) {
                notificar("No se pudo exportar", (err as Error).message, "mal");
              }
            }}
          >
            <Icono nombre="hoja" />
          </button>
        )}
        <button ref={menu.ancla} className="btn primario" aria-haspopup="menu" disabled={!!a || !e} onClick={menu.alternar}>
          {a ? (
            <>
              <span className="giro-chico" />
              Actualizando…
            </>
          ) : (
            <>
              <Icono nombre="recargar" />
              Actualizar
              <Icono nombre="abajo" estilo={{ width: 15, height: 15, marginRight: -4 }} />
            </>
          )}
        </button>
        <Flotante abierto={menu.abierto} onCerrar={menu.cerrar} ancla={menu.ancla} clase="panel-menu" alinear="fin" ancho={300}>
          <div role="menu" className="menu-flotante" ref={lista} onKeyDown={(ev) => navegarConFlechas(ev, ".item")}>
            <button role="menuitem" className="item" onClick={() => elegir({ tipo: "refrescar" })}>
              <Icono nombre="recargar" />
              <span>
                <b>Todo</b>
                <small>El G12 y las solicitudes, tabla por tabla</small>
              </span>
            </button>
            <button role="menuitem" className="item" onClick={() => elegir({ tipo: "refrescar", solicitudes: false })}>
              <Icono nombre="tabla" />
              <span>
                <b>Solo el G12</b>
                <small>Las {CLAVES_G12.length} tablas de PQT y de GV - BT</small>
              </span>
            </button>
            <button role="menuitem" className="item" onClick={() => elegir({ tipo: "solicitudes" })}>
              <Icono nombre="calendario" />
              <span>
                <b>Solo las solicitudes</b>
                <small>Picking, recepción y despacho</small>
              </span>
            </button>
            <span className="separador" />
            <p className="g12-menu-pie">Lo hace el servidor: lo verá todo el equipo y mientras tanto nadie más puede actualizar.</p>
          </div>
        </Flotante>
      </div>
    </section>
  );
}

/* ───────── La actualización en curso: quién, desde cuándo, cada paso ───────── */
function Progreso({ a, yo, onCancelar }: { a: EstadoG12["enCurso"]; yo: string | undefined; onCancelar: () => void }) {
  const ultimo = useRef(a);
  if (a) ultimo.current = a;
  const x = a ?? ultimo.current;
  if (!x) return <div className="g12-progreso cerrado" />;
  const hechos = new Map(x.cuadros.map((c) => [c.clave, c]));
  const pasos = x.claves.map((c) => ({ clave: c, titulo: tituloG12(c), estado: hechos.has(c) ? (hechos.get(c)!.fallo ? "fallo" : "hecho") : c === x.cuadroActual ? "actual" : "pendiente", fallo: hechos.get(c)?.fallo }));
  const hechas = pasos.filter((p) => p.estado === "hecho" || p.estado === "fallo").length;
  const solo = x.tipo === "solicitudes";
  const verbo = solo ? "generando las solicitudes" : x.claves.length === 1 ? `actualizando ${tituloG12(x.claves[0])}` : `actualizando el G12${x.claves.includes("solicitudes") ? " y las solicitudes" : ""}`;
  const mio = x.usuarioEmail === yo;
  const actual = pasos.find((p) => p.estado === "actual");
  return (
    <div className={`g12-progreso${a ? "" : " cerrado"}`} aria-live="polite">
      <div className="g12-progreso-dentro">
        <div className="g12-progreso-cab">
          <span className="giro-chico g12-giro" aria-hidden="true" />
          <div className="g12-progreso-titulo">
            <div>
              {mio ? <b>Estás {verbo}</b> : <><b>{x.usuarioEmail ?? "Alguien"}</b> está {verbo}</>} <span className="etiqueta neutra">{x.pais}</span>
            </div>
            <small>
              Desde las {hora(new Date(x.inicio))} · lleva {duracion(Date.now() - +new Date(x.inicio))}
              {actual ? (
                <>
                  {" "}
                  · ahora: <b>{actual.titulo}</b>
                </>
              ) : null}
            </small>
          </div>
          <span className="g12-progreso-cifra">
            {hechas}
            <small>/{pasos.length}</small>
          </span>
          {mio && a && (
            <button type="button" className="btn secundario chico g12-cancelar" onClick={onCancelar}>
              Cancelar
            </button>
          )}
        </div>
        <div className="g12-progreso-barra" role="progressbar" aria-label="Tablas terminadas" aria-valuemin={0} aria-valuemax={pasos.length} aria-valuenow={hechas}>
          <span style={{ width: `${Math.max(3, Math.round((hechas / Math.max(pasos.length, 1)) * 100))}%` }} />
        </div>
        {pasos.length > 1 && (
          <ol className="g12-pasos">
            {pasos.map((p) => (
              <li key={p.clave} className={p.estado} title={p.fallo}>
                <i aria-hidden="true">{p.estado === "hecho" && <Icono nombre="check" />}{p.estado === "fallo" && <Icono nombre="cerrar" />}</i>
                {p.titulo}
              </li>
            ))}
          </ol>
        )}
        <p className="g12-progreso-pie">Lo hace el servidor: puedes cerrar la pestaña. Las tablas cambian aquí según terminan.</p>
      </div>
    </div>
  );
}

function Cobertura({ r }: { r: ReporteG12 }) {
  const c = r.cobertura;
  if (!c) return null;
  const oracle = r.oracle ? `Oracle ${r.oracle.consultadoEn ? `consultado a las ${hora(new Date(r.oracle.consultadoEn))}` : `cargado el ${fechaHora(new Date(r.oracle.cargadoEn))}`}` : null;
  return (
    <div className="g12-cobertura">
      <Icono nombre="info" estilo={{ width: 15 }} />
      <span>
        {c.simulaciones.total} simulaciones: {c.simulaciones.conFecha} con fecha
        {c.simulaciones.omitidas ? `, ${c.simulaciones.omitidas} sin pedir (muestra o agenda SE cerrada)` : ""}
        {c.simulaciones.fallidas ? (
          <>
            , <b>{c.simulaciones.fallidas} con error</b>
          </>
        ) : null}
        {` · ${c.agendas.total} agendas leídas`}
        {c.agendas.fallidas ? (
          <>
            , <b>{c.agendas.fallidas} sin encontrar</b>
          </>
        ) : null}
        {c.reintentadas ? ` · ${c.reintentadas} reintentadas` : ""}
        {" · Unidades de DD Lima: "}
        {oracle ?? <b>sin cargar del Oracle</b>}
        {r.monitoreo?.capacidadesEn && !r.monitoreo.vigilando && !r.monitoreo.alertas.length
          ? ` · Monitoreo de capacidad: sin alertas${r.monitoreo.medidoEn ? ` (medido a las ${hora(new Date(r.monitoreo.medidoEn))})` : ""}`
          : ""}
        {` · Hoy: ${fechaG12(r.parametros.hoy)}`}
        {r.avisos.length > 0 && (
          <ul style={{ marginTop: 4, paddingLeft: 18 }}>
            {r.avisos.map((x, k) => (
              <li key={k}>{x}</li>
            ))}
          </ul>
        )}
      </span>
    </div>
  );
}
