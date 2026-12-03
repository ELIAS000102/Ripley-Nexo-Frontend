"use client";

import { useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Desplegable, SelectorFecha } from "../controles";
import { Icono } from "../icono";
import { useNotificar } from "../notas";
import { usePreguntar } from "../preguntar";
import { ApiError } from "@/lib/api/cliente";
import { leadTime, type EtapaLt, type GrupoLt, type OplLt, type QueVersion, type TiendaLt, type VersionLt, type Vigencia } from "@/lib/api/rutas";
import { hoyIso } from "@/lib/fechas";
import { limpiar } from "@/lib/formato";
import { baseDe, bloquesDe, claseEtapa, CORTO_DIA, DIAS, dias, esAntigua, ESTRUCTURA_ANTIGUA, ETAPA, fechaLt, Lt, NOMBRE_DIA } from "./comun";

/*
 * Lo que tiene cargado un grupo: la base o un evento. Se elige la versión, se
 * ve como en el Excel (las matrices con un bloque por etapa —picking,
 * transferencia, recepción…—; las mallas con lo que pasa lo vendido cada día) y, al elegir una
 * tienda u OPL, su semana y las fechas para una venta. Desde aquí se descarga
 * la plantilla, se carga el Excel y, en un evento, se da su vigencia.
 */

const NUEVO = "__nuevo";

export function VersionGrupo({ grupo }: { grupo: GrupoLt }) {
  const cliente = useQueryClient();
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const [que, setQue] = useState("");
  const [nuevoNombre, setNuevoNombre] = useState("");
  const [filtro, setFiltro] = useState("");
  const [otros, setOtros] = useState(false);
  const [elegido, setElegido] = useState<string | null>(null);
  const [cargaAbierta, setCargaAbierta] = useState(false);
  const [descargando, setDescargando] = useState<"" | "plantilla" | "cargada">("");
  const detalle = useRef<HTMLDivElement>(null);

  const esMatriz = grupo.tipo === "matriz";
  const base = baseDe(grupo.pais);
  const esNuevo = que === NUEVO;
  const nombreEvento = esNuevo ? nuevoNombre.trim() : que;
  const queVersion: QueVersion = que ? { tipo: "evento", nombre: nombreEvento } : {};

  const eventos = useQuery({ queryKey: ["lt-eventos", grupo.id], queryFn: () => leadTime.eventos(grupo.id) });
  const version = useQuery({ queryKey: ["lt-version", grupo.id, que], queryFn: () => leadTime.version(grupo.id, queVersion), enabled: !esNuevo });
  const v = esNuevo ? null : (version.data?.malla ?? null);

  const recargar = async () => {
    await Promise.all([cliente.invalidateQueries({ queryKey: ["lt-eventos", grupo.id] }), cliente.invalidateQueries({ queryKey: ["lt-version", grupo.id] }), cliente.invalidateQueries({ queryKey: ["lt-grupos"] }), cliente.invalidateQueries({ queryKey: ["lt-calculo", grupo.id] })]);
  };

  const descargar = async (conDatos: boolean) => {
    setDescargando(conDatos ? "cargada" : "plantilla");
    try {
      await leadTime.plantilla(grupo.id, conDatos, queVersion);
    } catch (e) {
      notificar("No se pudo descargar", (e as Error).message, "mal");
    } finally {
      setDescargando("");
    }
  };

  const elegir = (codigo: string) => {
    setElegido(codigo);
    setTimeout(() => detalle.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 30);
  };

  const unidad = esMatriz ? "tiendas" : "mallas";
  const cuantos = (esMatriz ? v?.tiendas?.length : v?.opls?.length) ?? 0;
  const que_texto = que ? `del evento «${nombreEvento || "sin nombre"}»` : base;

  return (
    <div className="lt-version">
      <div className="bloque lt-barra">
        <div className="campo lt-barra-version">
          <label>Versión</label>
          <Desplegable
            valor={que}
            opciones={[
              { valor: "", texto: `${base} (base)` },
              ...(eventos.data ?? []).map((e) => ({ valor: e.nombre, texto: `Evento: ${e.nombre}`, extra: <span className={`etiqueta ${e.conVigencia ? "bien" : "neutra"}`}>{e.conVigencia ? `${e.conVigencia} con vigencia` : "sin vigencia"}</span> })),
              { valor: NUEVO, texto: "+ Nuevo evento…" },
            ]}
            onCambio={(x) => {
              setQue(x);
              setElegido(null);
              setCargaAbierta(x === NUEVO);
            }}
          />
        </div>
        {esNuevo && (
          <div className="campo lt-barra-nuevo">
            <label htmlFor="lt-nuevo">Nombre del evento</label>
            <div className="control">
              <input id="lt-nuevo" maxLength={60} placeholder="Cyber, Navidad…" value={nuevoNombre} onChange={(e) => setNuevoNombre(e.target.value)} autoFocus />
            </div>
          </div>
        )}
        <div className="lt-barra-acciones">
          <button type="button" className="btn secundario chico" disabled={!!descargando} onClick={() => descargar(false)} title="La plantilla vacía del grupo">
            {descargando === "plantilla" ? <span className="giro-chico" /> : <Icono nombre="bajar" />}
            Plantilla
          </button>
          <button type="button" className="btn secundario chico" disabled={!v || !!descargando} onClick={() => descargar(true)} title={`Lo cargado ${que_texto}, en el formato de la plantilla`}>
            {descargando === "cargada" ? <span className="giro-chico" /> : <Icono nombre="hoja" />}
            Descargar cargada
          </button>
          <button type="button" className={`btn chico ${cargaAbierta ? "secundario" : "primario"}`} aria-expanded={cargaAbierta} onClick={() => setCargaAbierta((x) => !x)}>
            <Icono nombre="recargar" />
            Cargar Excel
          </button>
        </div>
      </div>

      {cargaAbierta && (
        <Carga
          grupo={grupo}
          esEvento={!!que}
          nombreEvento={nombreEvento}
          que={queVersion}
          titulo={esMatriz ? `la matriz ${que_texto}` : `las mallas ${que_texto}`}
          onCargado={async (r) => {
            await recargar();
            setCargaAbierta(false);
            if (r.tipo === "evento") {
              setNuevoNombre("");
              setQue(r.nombre);
            }
          }}
        />
      )}

      {esNuevo ? null : version.isLoading ? (
        <div className="bloque lt-cargando">
          <div className="esqueleto" style={{ height: 18, width: "40%" }} />
          <div className="esqueleto" style={{ height: 160 }} />
        </div>
      ) : version.error ? (
        <Aviso tono="error">{(version.error as Error).message}</Aviso>
      ) : !v ? (
        <div className="bloque lt-vacio">
          <h3>Todavía no hay {esMatriz ? "matriz" : "mallas"} {que_texto}</h3>
          <p>{esMatriz ? "Descarga la plantilla, pega la matriz desde la celda A3 y cárgala con «Cargar Excel»." : "Descarga la plantilla, escribe una fila por OPL, flujo y día de venta (Venta, Transito, Recojo y Despacho en su día) y cárgala con «Cargar Excel»."}</p>
        </div>
      ) : (
        <>
          <div className="bloque resumen lt-resumen">
            <div>
              <span>Versión</span>
              <strong>{que ? `Evento: ${v.nombre}` : `${base} (base)`}</strong>
            </div>
            <div>
              <span>{esMatriz ? "Tiendas" : "OPL · mallas"}</span>
              <strong>{esMatriz ? cuantos : `${new Set(v.opls?.map((o) => o.opl)).size} · ${cuantos}`}</strong>
            </div>
            <div>
              <span>Cargada</span>
              <strong>{new Date(v.cargadoEn).toLocaleString("es-PE", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</strong>
            </div>
            <div>
              <span>Por</span>
              <strong title={v.cargadoPor ?? undefined}>{v.cargadoPor ?? "—"}</strong>
            </div>
            <div>
              <span>Archivo</span>
              <strong title={v.archivo ?? undefined}>{v.archivo ?? "—"}</strong>
            </div>
          </div>
          {(v.avisos?.length ?? 0) > 0 && <Lista titulo="Avisos de la última carga" items={v.avisos!} />}

          {elegido && (
            <div ref={detalle}>
              {esMatriz ? (
                <DetalleTienda t={v.tiendas!.find((t) => t.codigo === elegido)!} grupo={grupo} que={queVersion} onCerrar={() => setElegido(null)} />
              ) : (
                <DetalleOpl elegida={v.opls!.find((o) => o.codigo === elegido)!} todas={v.opls!} grupo={grupo} que={queVersion} onCerrar={() => setElegido(null)} />
              )}
            </div>
          )}

          <div className="bloque lt-tabla-bloque">
            <div className="lt-tabla-cab">
              <div className="control lt-filtro">
                <Icono nombre="buscar" />
                <input placeholder={esMatriz ? "Buscar por código o tienda" : "Buscar por OPL o flujo"} value={filtro} onChange={(e) => setFiltro(e.target.value)} />
              </div>
              {esMatriz && etapasDeVersion(v).includes("otro") && (
                <label className="lt-check">
                  <input type="checkbox" checked={otros} onChange={(e) => setOtros(e.target.checked)} />
                  {esAntigua(etapasDeVersion(v)) ? "Ver el bloque intermedio" : "Ver los bloques «Otro»"}
                </label>
              )}
              <span className="tenue lt-tabla-pista">{esMatriz ? "Pasa por una etiqueta para ver su recorrido por las etapas; pulsa una tienda para ver su semana." : "Cada celda: lead time y los días de tránsito (T), recojo (R) y despacho (D). Pulsa una fila para ver sus mallas."}</span>
            </div>
            {esMatriz ? <TablaMatriz v={v} filtro={filtro} otros={otros} elegido={elegido} onElegir={elegir} /> : <TablaMalla v={v} filtro={filtro} elegido={elegido} onElegir={elegir} />}
          </div>

          {que && (
            <Vigencias
              v={v}
              esMatriz={esMatriz}
              unidad={unidad}
              onGuardar={async (vigencias) => {
                try {
                  await leadTime.guardarVigencias(grupo.id, v.nombre, vigencias);
                  notificar(`Vigencia de «${v.nombre}» guardada`, `${vigencias.length} ${esMatriz ? "tienda(s)" : "malla(s)"} con vigencia.`);
                  await recargar();
                } catch (e) {
                  notificar("No se pudo guardar la vigencia", (e as Error).message, "mal");
                }
              }}
              onRetirar={async () => {
                const ok = await preguntar("Retirar el evento", [`Se borran todas las cargas del evento «${v.nombre}» y su vigencia.`, esMatriz ? "El reporte ST dejará de usarlo." : "Lo vendido vuelve a ir con la base."], { si: "Retirar", peligro: true });
                if (!ok) return;
                try {
                  await leadTime.retirarEvento(grupo.id, v.nombre);
                  notificar(`Evento «${v.nombre}» retirado`);
                  setQue("");
                  await recargar();
                } catch (e) {
                  notificar("No se pudo retirar el evento", (e as Error).message, "mal");
                }
              }}
            />
          )}
        </>
      )}
    </div>
  );
}

export function Aviso({ tono: t, children }: { tono?: "error"; children: React.ReactNode }) {
  return (
    <div className={`aviso-linea${t ? ` ${t}` : ""}`} role={t ? "alert" : undefined}>
      <Icono nombre="info" estilo={{ width: 16 }} />
      <span>{children}</span>
    </div>
  );
}

function Lista({ titulo, items, error }: { titulo: string; items: string[]; error?: boolean }) {
  return (
    <div className={`lt-lista-avisos${error ? " error" : ""}`}>
      <b>{titulo}</b>
      <ul>
        {items.map((m, i) => (
          <li key={i}>{m}</li>
        ))}
      </ul>
    </div>
  );
}

/* ───────── Cargar el Excel ───────── */

function Carga({ grupo, esEvento, nombreEvento, que, titulo, onCargado }: { grupo: GrupoLt; esEvento: boolean; nombreEvento: string; que: QueVersion; titulo: string; onCargado: (r: { tipo: "base" | "evento"; nombre: string }) => void }) {
  const notificar = useNotificar();
  const [archivo, setArchivo] = useState<File | null>(null);
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [cargando, setCargando] = useState(false);
  const [errores, setErrores] = useState<{ mensaje: string; lista: string[] } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const esMatriz = grupo.tipo === "matriz";

  const cargar = async () => {
    if (!archivo) return;
    setErrores(null);
    if (esEvento && !nombreEvento) return setErrores({ mensaje: "Ponle nombre al evento antes de cargarlo.", lista: [] });
    if (!!desde !== !!hasta) return setErrores({ mensaje: "Para dar la vigencia al cargar, pon el desde y el hasta; o déjalos vacíos y dásela después.", lista: [] });
    const vigencia: Vigencia | undefined = esEvento && desde && hasta ? { desde, hasta } : undefined;
    setCargando(true);
    try {
      const r = await leadTime.cargar(grupo.id, archivo, que, vigencia);
      const n = r.tiendas ?? r.opls ?? r.codigos.length;
      notificar(
        `${r.tipo === "evento" ? `${esMatriz ? "Matriz" : "Mallas"} del evento «${r.nombre}»` : `${esMatriz ? "Matriz" : "Mallas"} ${r.nombre}`} cargada${esMatriz ? "" : "s"}`,
        `${n} ${esMatriz ? "tiendas" : "mallas de OPL y flujo"}${r.avisos?.length ? `, con ${r.avisos.length} aviso(s)` : ""}.${r.vigencia ? ` Vigencia del ${fechaLt(r.vigencia.desde)} al ${fechaLt(r.vigencia.hasta)} para todas.` : r.tipo === "evento" ? " Dale ahora la vigencia." : ""}`,
      );
      setArchivo(null);
      onCargado(r);
    } catch (e) {
      // Si el Excel tiene errores, el backend los manda todos con su fila
      const datos = e instanceof ApiError ? (e.datos as { errores?: string[] } | null) : null;
      setErrores({ mensaje: (e as Error).message, lista: Array.isArray(datos?.errores) ? datos.errores : [] });
    } finally {
      setCargando(false);
    }
  };

  return (
    <div className="bloque lt-carga">
      <div className="lt-carga-cab">
        <b>Cargar {titulo}</b>
        <small>Reemplaza la versión entera con lo que traiga el archivo (la plantilla del grupo, rellena).</small>
      </div>
      <div className="lt-carga-fila">
        <input
          ref={input}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          hidden
          onChange={(e) => {
            setArchivo(e.target.files?.[0] ?? null);
            setErrores(null);
            e.target.value = "";
          }}
        />
        <button type="button" className={`lt-archivo${archivo ? " con" : ""}`} onClick={() => input.current?.click()}>
          <Icono nombre="hoja" />
          {archivo ? (
            <>
              <b>{archivo.name}</b>
              <small>{Math.ceil(archivo.size / 1024)} KB · cambiar</small>
            </>
          ) : (
            <span>Elegir la plantilla rellena (.xlsx)</span>
          )}
        </button>
        {esEvento && (
          <>
            <div className="campo">
              <label>{esMatriz ? "Vigencia: recepciona desde" : "Vigencia: vende desde"}</label>
              <SelectorFecha valor={desde} onCambio={setDesde} />
            </div>
            <div className="campo">
              <label>hasta</label>
              <SelectorFecha valor={hasta} onCambio={setHasta} />
            </div>
          </>
        )}
        <button type="button" className="btn primario" disabled={!archivo || cargando} onClick={cargar}>
          {cargando ? (
            <>
              <span className="giro-chico" />
              Cargando…
            </>
          ) : (
            "Cargar"
          )}
        </button>
      </div>
      {errores && (
        <>
          <Aviso tono="error">{errores.mensaje}</Aviso>
          {errores.lista.length > 0 && <Lista titulo="Qué corregir" items={errores.lista} error />}
        </>
      )}
    </div>
  );
}

/* ───────── Las tablas ───────── */

/** Las etiquetas de una celda («F/G/A+7»), como las compara el backend: sin su «+N», sin espacios de sobra ni mayúsculas */
const etiquetas = (s: string) =>
  s
    .replace(/\s*\+\s*\d+$/, "")
    .split("/")
    .map((x) => x.trim().replace(/\s+/g, " ").toUpperCase())
    .filter(Boolean);

/** Con qué etapas se lee la versión: las de sus tiendas (las de una versión de antes pueden ser las de siempre) */
const etapasDeVersion = (v: VersionLt): EtapaLt[] => v.tiendas?.[0]?.etapas ?? v.etapas ?? ESTRUCTURA_ANTIGUA;

/** Los pasos de un día de venta después de la venta: los de cada etapa o, si el backend no los manda, transferencia y recepción */
const pasosDe = (x: TiendaLt["ventas"][number]) =>
  x.porEtapa?.length
    ? x.porEtapa.filter((p) => p.etapa !== "venta")
    : [
        { etapa: "transferencia" as EtapaLt, dia: x.transfiere, dias: x.diasHastaTransferencia },
        { etapa: "recepcion" as EtapaLt, dia: x.recepciona, dias: x.diasHastaRecepcion },
      ];

function TablaMatriz({ v, filtro, otros, elegido, onElegir }: { v: VersionLt; filtro: string; otros: boolean; elegido: string | null; onElegir: (c: string) => void }) {
  const [marca, setMarca] = useState<{ codigo: string; etqs: string[] } | null>(null);
  const q = limpiar(filtro.trim());
  const tiendas = (v.tiendas ?? []).filter((t) => !q || t.codigo.includes(q) || limpiar(t.tienda).includes(q));
  if (!tiendas.length) return <p className="lt-sin">Ninguna tienda coincide con «{filtro}».</p>;

  const etapas = etapasDeVersion(v);
  const antigua = esAntigua(etapas);
  const visibles = etapas.map((e, i) => ({ e, i })).filter(({ e }) => otros || e !== "otro");
  const conDesfase = !etapas.includes("despacho");
  const deVenta = etapas.find((e) => e !== "otro");
  const transfiere = etapas.indexOf("transferencia");
  const titulo = (e: EtapaLt) => (antigua ? { transferencia: "Transferencia · día de venta", otro: "Intermedio", recepcion: "Recepción" }[e as "otro"] : `${ETAPA[e].nombre}${e === deVenta && e !== "venta" ? " · día de venta" : ""}`);

  const celdas = (t: TiendaLt, e: EtapaLt, i: number) =>
    (bloquesDe(t)[i] ?? []).map((x, d) => {
      const clase = `${claseEtapa(e, antigua)}${d === 0 ? " lt-bloque-ini" : ""}`;
      if (!x) return <td key={`${i}${d}`} className={clase} />;
      const ignorada = i === transfiere && t.ignoradas.some((g) => g.dia === DIAS[d]);
      const etqs = etiquetas(x);
      const enCamino = marca?.codigo === t.codigo && etqs.some((k) => marca.etqs.includes(k));
      return (
        <td key={`${i}${d}`} className={`${clase}${ignorada ? " ignorada" : ""}${enCamino ? " par" : ""}`} title={ignorada ? "No llega a la recepción: se ignora" : undefined} onMouseEnter={() => setMarca({ codigo: t.codigo, etqs })} onMouseLeave={() => setMarca(null)}>
          {x}
        </td>
      );
    });

  return (
    <div className="lt-tabla-caja">
      <table className="lt-tabla lt-matriz">
        <thead>
          <tr>
            <th colSpan={conDesfase ? 3 : 2} className="izq">
              Tienda
            </th>
            {visibles.map(({ e, i }) => (
              <th key={i} colSpan={7} className={`${claseEtapa(e, antigua)} lt-bloque-ini`}>
                {titulo(e)}
              </th>
            ))}
          </tr>
          <tr>
            <th className="izq">Código</th>
            <th className="izq">Tienda</th>
            {conDesfase && <th>Desfase</th>}
            {visibles.map(({ e, i }) =>
              DIAS.map((d, k) => (
                <th key={`${i}${d}`} className={`${claseEtapa(e, antigua)}${k === 0 ? " lt-bloque-ini" : ""}`}>
                  {d}
                </th>
              )),
            )}
          </tr>
        </thead>
        <tbody>
          {tiendas.map((t) => (
            <tr key={t.codigo} className={t.codigo === elegido ? "elegida" : ""} onClick={() => onElegir(t.codigo)}>
              <td className="izq mono">{t.codigo}</td>
              <td className="izq lt-nombre">
                {t.tienda}
                {t.vigencia && <span className="lt-con-vig" title={`Vigencia ${fechaLt(t.vigencia.desde)} – ${fechaLt(t.vigencia.hasta)}`} />}
              </td>
              {conDesfase && <td>{t.desfase}</td>}
              {visibles.map(({ e, i }) => celdas(t, e, i))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TablaMalla({ v, filtro, elegido, onElegir }: { v: VersionLt; filtro: string; elegido: string | null; onElegir: (c: string) => void }) {
  const q = limpiar(filtro.trim());
  const opls = (v.opls ?? []).filter((o) => !q || limpiar(`${o.opl} ${o.servicio} ${o.nombre}`).includes(q));
  const deElegida = v.opls?.find((o) => o.codigo === elegido)?.opl;
  if (!opls.length) return <p className="lt-sin">Ninguna OPL coincide con «{filtro}».</p>;
  return (
    <div className="lt-tabla-caja">
      <table className="lt-tabla lt-mallas">
        <thead>
          <tr>
            <th className="izq">OPL</th>
            <th className="izq">Flujo</th>
            {DIAS.map((d) => (
              <th key={d}>Vende {CORTO_DIA[d].toLowerCase()}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {opls.map((o) => (
            <tr key={o.codigo} className={o.opl === deElegida ? "elegida" : ""} onClick={() => onElegir(o.codigo)}>
              <td className="izq">
                <span className="mono">{o.opl}</span>
                {o.nombre && <small className="lt-opl-nombre">{o.nombre}</small>}
                {o.vigencia && <span className="lt-con-vig" title={`Vigencia ${fechaLt(o.vigencia.desde)} – ${fechaLt(o.vigencia.hasta)}`} />}
              </td>
              <td className="izq">
                <span className="lt-flujo">{o.servicio}</span>
              </td>
              {DIAS.map((_, i) => {
                const x = o.ventas[i];
                if (!x) return <td key={i} />;
                const propia = !!o.dias[i];
                return (
                  <td key={i} className={`lt-celda${propia ? "" : " sin"}`} title={propia ? undefined : `Sin venta el ${NOMBRE_DIA[x.venta].toLowerCase()}: va con el ${NOMBRE_DIA[x.segun].toLowerCase()}`}>
                    <Lt n={x.diasHastaDespacho} />
                    <small>
                      {x.transita ? `T ${CORTO_DIA[x.transita]} · ` : ""}
                      {x.recoge ? `R ${CORTO_DIA[x.recoge]} · ` : ""}D {CORTO_DIA[x.despacha]}
                    </small>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ───────── El detalle de una tienda o una OPL ───────── */

/** En la de siempre, los pasos conservan sus colores */
const PASO_ANTIGUO: Partial<Record<EtapaLt, string>> = { transferencia: "t", recepcion: "r", despacho: "d" };

/** Por qué una tienda no tiene semana: lo de siempre, o con los nombres de sus etapas */
function sinVentas(etapas: EtapaLt[]) {
  const cuentan = etapas.filter((e) => e !== "otro");
  const t = etapas.indexOf("transferencia");
  if (t >= 0 && etapas.indexOf("recepcion", t) > t) return "Esta tienda no tiene ningún día de transferencia con recepción.";
  return `Ningún día de ${ETAPA[cuentan[0]].nombre.toLowerCase()} llega a ${ETAPA[cuentan[cuentan.length - 1]].nombre.toLowerCase()}.`;
}

function DetalleTienda({ t, grupo, que, onCerrar }: { t: TiendaLt; grupo: GrupoLt; que: QueVersion; onCerrar: () => void }) {
  if (!t) return null;
  const etapas = t.etapas ?? ESTRUCTURA_ANTIGUA;
  const antigua = esAntigua(etapas);
  return (
    <section className="bloque lt-detalle">
      <header className="lt-detalle-cab">
        <div>
          <h3>
            <span className="mono">{t.codigo}</span> · {t.tienda}
          </h3>
          <small>
            {etapas.includes("despacho") ? "" : `Desfase ${dias(t.desfase)}. `}Lead time en días naturales, de la venta al despacho; «+N», los días desde la venta.
          </small>
        </div>
        <button type="button" className="btn icono fantasma chico" onClick={onCerrar} aria-label="Cerrar">
          <Icono nombre="cerrar" />
        </button>
      </header>
      {t.ventas.length ? (
        <div className="lt-semana">
          {t.ventas.map((x, i) => {
            const pasos = pasosDe(x);
            return (
              <div key={x.venta} className="lt-dia" style={{ ["--i" as string]: i }}>
                <b>Vende {NOMBRE_DIA[x.venta].toLowerCase()}</b>
                <ol className="lt-pasos">
                  {pasos.map((p, k) => (
                    <li key={k} className={antigua ? (PASO_ANTIGUO[p.etapa] ?? "") : `p-${p.etapa}`}>
                      <span>{ETAPA[p.etapa].verbo}</span>
                      <b>
                        {CORTO_DIA[p.dia]}
                        {p.dias ? <small> +{p.dias}</small> : null}
                      </b>
                    </li>
                  ))}
                  {!pasos.some((p) => p.etapa === "despacho") && (
                    <li className="d">
                      <span>Despacha</span>
                      <b>{CORTO_DIA[x.despacha]}</b>
                    </li>
                  )}
                </ol>
                <Lt n={x.diasHastaDespacho} />
              </div>
            );
          })}
        </div>
      ) : (
        <p className="tenue">{sinVentas(etapas)}</p>
      )}
      {t.ignoradas.length > 0 && <p className="lt-ignoradas">Se ignoran (sin recepción): {t.ignoradas.map((g) => `${NOMBRE_DIA[g.dia]} ${g.etiqueta}`).join(", ")}.</p>}
      {t.ventas.length > 0 && <CalcularCodigo grupo={grupo} que={que} codigos={[{ valor: t.codigo, texto: t.tienda }]} esMatriz />}
    </section>
  );
}

function DetalleOpl({ elegida, todas, grupo, que, onCerrar }: { elegida: OplLt; todas: OplLt[]; grupo: GrupoLt; que: QueVersion; onCerrar: () => void }) {
  if (!elegida) return null;
  const suyas = todas.filter((x) => x.opl === elegida.opl);
  return (
    <section className="bloque lt-detalle">
      <header className="lt-detalle-cab">
        <div>
          <h3>
            OPL <span className="mono">{elegida.opl}</span>
            {elegida.nombre ? ` · ${elegida.nombre}` : ""} · {suyas.length === 1 ? `flujo ${elegida.servicio}` : `flujos ${suyas.map((x) => x.servicio).join(", ")}`}
          </h3>
          <small>Lead time en días naturales, de la venta al despacho.</small>
        </div>
        <button type="button" className="btn icono fantasma chico" onClick={onCerrar} aria-label="Cerrar">
          <Icono nombre="cerrar" />
        </button>
      </header>
      {suyas.map((o) => (
        <CalendarioFlujo key={o.codigo} o={o} />
      ))}
      <CalcularCodigo grupo={grupo} que={que} codigos={suyas.map((o) => ({ valor: o.codigo, texto: `Flujo ${o.servicio}` }))} inicial={elegida.codigo} />
    </section>
  );
}

/** Un flujo como en el Excel de la operación: cada día de venta con su tránsito, recojo y despacho */
function CalendarioFlujo({ o }: { o: OplLt }) {
  const filas = o.dias.map((d, i) => (d ? { i, d } : null)).filter((x): x is { i: number; d: NonNullable<OplLt["dias"][number]> } => !!x);
  const largo = Math.max(7, ...filas.map(({ i, d }) => i + d.despacho + 1));
  return (
    <div className="lt-flujo-bloque">
      <h4>
        Flujo <span className="lt-flujo">{o.servicio}</span>
        {o.dias.some((x) => !x) && <small className="tenue"> · los días sin venta van con el siguiente que la tiene</small>}
      </h4>
      <div className="lt-tabla-caja">
        <table className="lt-tabla lt-calendario">
          <thead>
            <tr>
              <th className="izq">Vende</th>
              {Array.from({ length: largo }, (_, c) => (
                <th key={c}>{CORTO_DIA[DIAS[c % 7]]}</th>
              ))}
              <th>Lead time</th>
            </tr>
          </thead>
          <tbody>
            {filas.map(({ i, d }) => (
              <tr key={i}>
                <td className="izq">{NOMBRE_DIA[DIAS[i]]}</td>
                {Array.from({ length: largo }, (_, c) => {
                  const k = c === i ? "v" : d.transito !== null && c === i + d.transito ? "t" : d.recojo !== null && c === i + d.recojo ? "r" : c === i + d.despacho ? "d" : "";
                  const txt = { v: "Venta", t: "Tránsito", r: "Recojo", d: "Despacho", "": "" }[k];
                  return (
                    <td key={c} className={k ? `lt-cal-${k}` : ""}>
                      {txt}
                    </td>
                  );
                })}
                <td>
                  <Lt n={d.despacho} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Las fechas de una venta concreta para un código (tienda u OPL y flujo) */
function CalcularCodigo({ grupo, que, codigos, inicial, esMatriz }: { grupo: GrupoLt; que: QueVersion; codigos: { valor: string; texto: string }[]; inicial?: string; esMatriz?: boolean }) {
  const [codigo, setCodigo] = useState(inicial ?? codigos[0].valor);
  const [fecha, setFecha] = useState(hoyIso);
  const r = useQuery({ queryKey: ["lt-codigo", grupo.id, JSON.stringify(que), codigo, fecha], queryFn: () => leadTime.calcularCodigo(grupo.id, codigo, fecha, que), enabled: !!fecha });
  const d = r.data;
  const pasos = d
    ? esMatriz && d.porEtapa?.length
      ? [["Vende", d.venta], ...d.porEtapa.filter((p) => p.etapa !== "venta").map((p) => [ETAPA[p.etapa].verbo, p.fecha]), ...(d.porEtapa.some((p) => p.etapa === "despacho") ? [] : [["Despacha", d.despacho]])]
      : esMatriz
      ? [
          ["Vende", d.venta],
          ["Transfiere", d.transferencia],
          ["Recepciona", d.recepcion],
          ["Despacha", d.despacho],
        ]
      : [
          ["Vende", d.venta],
          // El recojo puede ir antes que el tránsito: entre la venta y el despacho, por fecha
          ...[...(d.transito ? [["En tránsito", d.transito]] : []), ...(d.recojo ? [["Recojo", d.recojo]] : [])].sort((x, y) => String(x[1]).localeCompare(String(y[1]))),
          ["Despacha", d.despacho],
        ]
    : [];
  return (
    <div className="lt-calcular">
      <div className="lt-calcular-controles">
        {codigos.length > 1 && (
          <div className="campo">
            <label>Flujo</label>
            <Desplegable valor={codigo} opciones={codigos} onCambio={setCodigo} ancho={160} />
          </div>
        )}
        <div className="campo">
          <label>Fecha de venta</label>
          <SelectorFecha valor={fecha} onCambio={setFecha} />
        </div>
      </div>
      <div className="lt-calcular-res">
        {r.isLoading ? (
          <span className="tenue">Calculando…</span>
        ) : r.error ? (
          <span className="lt-error">{(r.error as Error).message}</span>
        ) : (
          <>
            <ol className="lt-recorrido">
              {pasos.map(([k, f], i) => (
                <li key={i}>
                  <small>{String(k)}</small>
                  <b>{fechaLt(f as string)}</b>
                </li>
              ))}
            </ol>
            {esMatriz && d?.etiqueta ? <span className="tenue lt-etq">Etiqueta {String(d.etiqueta)}</span> : null}
            {typeof d?.diasHastaDespacho === "number" && <Lt n={d.diasHastaDespacho} />}
          </>
        )}
      </div>
    </div>
  );
}

/* ───────── La vigencia de un evento ───────── */

function Vigencias({ v, esMatriz, unidad, onGuardar, onRetirar }: { v: VersionLt; esMatriz: boolean; unidad: string; onGuardar: (l: ({ codigo: string } & Vigencia)[]) => Promise<void>; onRetirar: () => void }) {
  const filas = useMemo(() => (esMatriz ? (v.tiendas ?? []).map((t) => ({ codigo: t.codigo, a: t.codigo, b: t.tienda, vigencia: t.vigencia })) : (v.opls ?? []).map((o) => ({ codigo: o.codigo, a: o.opl, b: o.servicio, vigencia: o.vigencia }))), [v, esMatriz]);
  const inicial = () => Object.fromEntries(filas.map((f) => [f.codigo, { desde: f.vigencia?.desde ?? "", hasta: f.vigencia?.hasta ?? "" }]));
  const [valores, setValores] = useState<Record<string, { desde: string; hasta: string }>>(inicial);
  const [todasDesde, setTodasDesde] = useState("");
  const [todasHasta, setTodasHasta] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const con = Object.values(valores).filter((x) => x.desde && x.hasta).length;
  const sucia = JSON.stringify(valores) !== JSON.stringify(inicial());

  const guardar = async () => {
    const incompletas = filas.filter((f) => !!valores[f.codigo].desde !== !!valores[f.codigo].hasta).map((f) => f.a);
    if (incompletas.length) return setError(`Falta una de las dos fechas en: ${incompletas.join(", ")}. Pon las dos, o ninguna para quitarle la vigencia.`);
    setError(null);
    setGuardando(true);
    await onGuardar(filas.filter((f) => valores[f.codigo].desde && valores[f.codigo].hasta).map((f) => ({ codigo: f.codigo, ...valores[f.codigo] })));
    setGuardando(false);
  };

  return (
    <section className="bloque lt-vigencias">
      <header className="lt-detalle-cab">
        <div>
          <h3>Vigencia del evento «{v.nombre}»</h3>
          <small>
            {esMatriz
              ? "Fechas de recepción, las dos incluidas: entre ellas la tienda recepciona con la matriz del evento. Una tienda no puede estar en dos eventos a la vez."
              : "Fechas de venta, las dos incluidas: lo vendido entre ellas en esa OPL y flujo va con la malla del evento; lo demás, con la base."}{" "}
            {con} de {filas.length} {unidad} con vigencia.
          </small>
        </div>
      </header>
      <div className="lt-vig-todas">
        <div className="campo">
          <label>Para todas: desde</label>
          <SelectorFecha valor={todasDesde} onCambio={setTodasDesde} />
        </div>
        <div className="campo">
          <label>hasta</label>
          <SelectorFecha valor={todasHasta} onCambio={setTodasHasta} />
        </div>
        <button type="button" className="btn secundario chico" disabled={!todasDesde || !todasHasta} onClick={() => setValores(Object.fromEntries(filas.map((f) => [f.codigo, { desde: todasDesde, hasta: todasHasta }])))}>
          Aplicar a todas
        </button>
        <button type="button" className="btn fantasma chico" onClick={() => setValores(Object.fromEntries(filas.map((f) => [f.codigo, { desde: "", hasta: "" }])))}>
          Quitar todas
        </button>
      </div>
      <div className="lt-tabla-caja lt-vig-caja">
        <table className="lt-tabla lt-vig-tabla">
          <thead>
            <tr>
              <th className="izq">{esMatriz ? "Código" : "OPL"}</th>
              <th className="izq">{esMatriz ? "Tienda" : "Flujo"}</th>
              <th className="izq">Desde</th>
              <th className="izq">Hasta</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => {
              const x = valores[f.codigo];
              return (
                <tr key={f.codigo} className={x.desde && x.hasta ? "con" : ""}>
                  <td className="izq mono">{f.a}</td>
                  <td className="izq">{f.b}</td>
                  <td className="izq">
                    <SelectorFecha valor={x.desde} onCambio={(d) => setValores((s) => ({ ...s, [f.codigo]: { ...s[f.codigo], desde: d } }))} />
                  </td>
                  <td className="izq">
                    <SelectorFecha valor={x.hasta} onCambio={(d) => setValores((s) => ({ ...s, [f.codigo]: { ...s[f.codigo], hasta: d } }))} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {error && <Aviso tono="error">{error}</Aviso>}
      <footer className="lt-vig-pie">
        <button type="button" className="btn fantasma chico peligro-suave" onClick={onRetirar}>
          <Icono nombre="quitar" />
          Retirar evento
        </button>
        <span className={sucia ? "lt-sucio" : "tenue"}>{sucia ? "Cambios sin guardar" : "Sin cambios"}</span>
        <button type="button" className="btn primario chico" disabled={!sucia || guardando} onClick={guardar}>
          {guardando ? <span className="giro-chico" /> : <Icono nombre="check" />}
          Guardar vigencia
        </button>
      </footer>
    </section>
  );
}

