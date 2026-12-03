"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Desplegable, Segmento, SelectorFecha } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { useNotificar } from "@/componentes/notas";
import { usePreguntar } from "@/componentes/preguntar";
import { baseDe, dias, esBase, ESTRUCTURA_ANTIGUA, ESTRUCTURAS, ETAPA, fechaLt, Lt, textoEstructura, TIPOS_ETAPA, tono } from "@/componentes/leadtime/comun";
import { Aviso, VersionGrupo } from "@/componentes/leadtime/version";
import { useAltoDisponible } from "@/hooks/use-alto-disponible";
import { usePais } from "@/hooks/use-pais";
import { leadTime, type EtapaLt, type GrupoLt, type TipoGrupoLt } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { hoyIso } from "@/lib/fechas";
import { limpiar } from "@/lib/formato";

/*
 * Lead time: los grupos del país. Un grupo lleva matrices (por tienda) o
 * mallas (una por OPL y flujo), con su base —Regular en Perú, Valle en Chile—
 * y sus eventos con vigencia. A la izquierda los grupos; a la derecha el
 * elegido: el lead time de todo el grupo para una fecha de venta, y lo que
 * tiene cargado (con la carga del Excel y la vigencia de los eventos).
 */

export default function PaginaLeadTime() {
  const { pais } = usePais();
  return <LeadTime key={pais} pais={pais} />;
}

const TIPO: Record<TipoGrupoLt, { etiqueta: string; unidad: string; plural: string }> = {
  matriz: { etiqueta: "Matrices · por tienda", unidad: "tienda", plural: "tiendas" },
  malla: { etiqueta: "Mallas · por OPL", unidad: "malla", plural: "mallas" },
};
type Modo = { tipo: "ver" } | { tipo: "nuevo" } | { tipo: "editar"; grupo: GrupoLt };

function LeadTime({ pais }: { pais: Pais }) {
  const cliente = useQueryClient();
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const pagina = useAltoDisponible();
  const [elegidoId, setElegidoId] = useState<string | null>(null);
  const [modo, setModo] = useState<Modo>({ tipo: "ver" });
  const [vista, setVista] = useState<"calculo" | "version">("calculo");
  const grupos = useQuery({ queryKey: ["lt-grupos", pais], queryFn: () => leadTime.grupos(pais) });
  const lista = grupos.data?.grupos ?? [];
  // Con un solo grupo, se abre solo
  const elegido = lista.find((g) => g.id === elegidoId) ?? (lista.length === 1 && modo.tipo === "ver" && elegidoId === null ? lista[0] : null);
  const base = baseDe(pais);

  const borrar = async (g: GrupoLt) => {
    const cargado = g.base || g.eventos.length;
    const ok = await preguntar(`Borrar «${g.nombre}»`, [`Se borra el grupo${cargado ? " con todo lo que tiene cargado: la base, los eventos y sus vigencias" : ""}.`, "No se puede deshacer."], { si: "Borrar", peligro: true });
    if (!ok) return;
    try {
      await leadTime.borrar(g.id);
      notificar(`Grupo «${g.nombre}» borrado`);
      setElegidoId(null);
      await cliente.invalidateQueries({ queryKey: ["lt-grupos"] });
    } catch (e) {
      notificar("No se pudo borrar el grupo", (e as Error).message, "mal");
    }
  };

  return (
    <>
      <div className="cabecera">
        <div>
          <h1>Lead time</h1>
          <p>Los grupos de {pais === "PE" ? "Perú" : "Chile"}: matrices por tienda o mallas por OPL, con su base ({base}) y sus eventos.</p>
        </div>
      </div>

      <div className="lt-pagina" ref={pagina}>
        <aside className="bloque lt-grupos">
          <div className="lt-grupos-cab">
            <b>Grupos</b>
            <button
              type="button"
              className="btn primario chico"
              onClick={() => {
                setModo({ tipo: "nuevo" });
                setElegidoId(null);
              }}
            >
              <Icono nombre="mas" />
              Nuevo grupo
            </button>
          </div>
          <div className="lt-grupos-cuerpo">
            {grupos.isLoading ? (
              Array.from({ length: 3 }, (_, k) => (
                <div key={k} className="lt-grupo">
                  <div className="esqueleto" style={{ height: 14, width: "60%" }} />
                  <div className="esqueleto" style={{ height: 12, width: "85%" }} />
                </div>
              ))
            ) : grupos.error ? (
              <p className="lt-grupos-vacio error">{(grupos.error as Error).message}</p>
            ) : !lista.length ? (
              <p className="lt-grupos-vacio">Todavía no hay grupos. Crea uno con «Nuevo grupo»: por ejemplo «Matriz ST» con matrices, o «BT Provincia» con una malla por OPL.</p>
            ) : (
              lista.map((g, i) => (
                <button
                  key={g.id}
                  type="button"
                  className="lt-grupo"
                  aria-current={g.id === elegido?.id && modo.tipo === "ver" ? "true" : undefined}
                  style={{ ["--i" as string]: i }}
                  onClick={() => {
                    setElegidoId(g.id);
                    setModo({ tipo: "ver" });
                  }}
                >
                  <div className="lt-grupo-cab">
                    <b>{g.nombre}</b>
                    <span className={`lt-modo ${g.tipo}`}>{g.tipo === "matriz" ? "Matrices" : "Mallas"}</span>
                  </div>
                  {g.descripcion && <p>{g.descripcion}</p>}
                  <div className="lt-chips">
                    {g.base ? (
                      <span className="lt-chip base">
                        {g.base.nombre} · {g.base.codigos} {g.base.codigos === 1 ? TIPO[g.tipo].unidad : TIPO[g.tipo].plural}
                      </span>
                    ) : (
                      <span className="lt-chip falta">Sin {base}</span>
                    )}
                    {g.eventos.map((e) => (
                      <span key={e.nombre} className={`lt-chip evento${e.desde ? "" : " sin"}`} title={`${e.conVigencia} con vigencia`}>
                        {e.nombre}
                        {e.desde ? ` · ${fechaLt(e.desde)} – ${fechaLt(e.hasta)}` : " · sin vigencia"}
                      </span>
                    ))}
                  </div>
                  {g.aviso && <small className="lt-error">{g.aviso}</small>}
                </button>
              ))
            )}
          </div>
        </aside>

        <section className="lt-detalle-col">
          {modo.tipo !== "ver" ? (
            <FormGrupo
              key={modo.tipo === "editar" ? modo.grupo.id : "nuevo"}
              pais={pais}
              grupo={modo.tipo === "editar" ? modo.grupo : null}
              onCancelar={() => setModo({ tipo: "ver" })}
              onGuardado={async (g) => {
                notificar(`Grupo «${g.nombre}» guardado`);
                await cliente.invalidateQueries({ queryKey: ["lt-grupos"] });
                setElegidoId(g.id);
                setModo({ tipo: "ver" });
              }}
            />
          ) : !elegido ? (
            <div className="bloque lt-vacio grande">
              <span className="lt-vacio-icono" aria-hidden="true">
                <Icono nombre="reloj_arena" />
              </span>
              <h2>{lista.length ? "Elige un grupo" : "Sin grupos todavía"}</h2>
              <p>Verás el lead time de todas sus tiendas u OPL para una fecha de venta, y lo que tiene cargado.</p>
            </div>
          ) : (
            <div className="lt-ver" key={elegido.id}>
              <header className="bloque lt-ver-cab">
                <div className="lt-ver-titulo">
                  <div className="lt-ver-nombre">
                    <h2>{elegido.nombre}</h2>
                    <span className={`lt-modo ${elegido.tipo}`}>{TIPO[elegido.tipo].etiqueta}</span>
                  </div>
                  {elegido.descripcion && <p>{elegido.descripcion}</p>}
                  {elegido.tipo === "matriz" && <small className="lt-estructura">{textoEstructura(elegido.etapas)}</small>}
                  <div className="lt-chips">
                    {elegido.base ? (
                      <span className="lt-chip base">
                        {elegido.base.nombre} · {elegido.base.codigos} {TIPO[elegido.tipo].plural} · cargada el {new Date(elegido.base.cargadoEn).toLocaleDateString("es-PE")}
                      </span>
                    ) : (
                      <span className="lt-chip falta">Sin {base}</span>
                    )}
                    {elegido.eventos.map((e) => (
                      <span key={e.nombre} className={`lt-chip evento${e.desde ? "" : " sin"}`}>
                        Evento {e.nombre}
                        {e.desde ? ` · ${fechaLt(e.desde)} – ${fechaLt(e.hasta)}` : " · sin vigencia"}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="lt-ver-acciones">
                  <button type="button" className="btn secundario" onClick={() => setModo({ tipo: "editar", grupo: elegido })}>
                    <Icono nombre="lapiz" />
                    Editar
                  </button>
                  <button type="button" className="btn icono fantasma peligro-suave" title="Borrar el grupo" onClick={() => borrar(elegido)}>
                    <Icono nombre="quitar" />
                  </button>
                </div>
              </header>

              <Segmento
                valor={vista}
                opciones={[
                  { valor: "calculo", texto: "Lead time por fecha" },
                  { valor: "version", texto: elegido.tipo === "matriz" ? "Matrices" : "Mallas" },
                ]}
                onCambio={setVista}
              />

              {vista === "calculo" ? <CalculoGrupo grupo={elegido} /> : <VersionGrupo grupo={elegido} />}
            </div>
          )}
        </section>
      </div>
    </>
  );
}

/* ───────── El lead time de todo el grupo para una fecha ───────── */

function CalculoGrupo({ grupo }: { grupo: GrupoLt }) {
  const [fecha, setFecha] = useState(hoyIso);
  const [filtro, setFiltro] = useState("");
  const r = useQuery({ queryKey: ["lt-calculo", grupo.id, fecha], queryFn: () => leadTime.leadTime(grupo.id, fecha), enabled: !!fecha });
  const esMatriz = grupo.tipo === "matriz";
  const filas = useMemo(() => r.data?.filas ?? [], [r.data]);
  const q = limpiar(filtro.trim());
  const vistas = filas.filter((x) => !q || limpiar(`${x.codigo} ${x.nombre ?? ""} ${x.opl ?? ""} ${x.servicio ?? ""}`).includes(q));
  // Cuántos códigos se despachan en cada número de días: la forma del grupo de un vistazo
  const reparto = useMemo(() => {
    const m = new Map<number, number>();
    for (const x of filas) if (typeof x.diasHastaDespacho === "number") m.set(x.diasHastaDespacho, (m.get(x.diasHastaDespacho) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => a[0] - b[0]);
  }, [filas]);
  const mayor = Math.max(1, ...reparto.map(([, n]) => n));
  const s = r.data?.resumen;
  // Matrices: una columna por etapa que traen las filas (la venta es la fecha elegida); mallas: tránsito y recojo
  const columnas = useMemo(() => {
    if (!esMatriz) return [] as EtapaLt[];
    const vistas = new Set<EtapaLt>();
    for (const x of filas) for (const p of x.porEtapa ?? []) if (p.etapa !== "venta") vistas.add(p.etapa);
    return vistas.size ? [...vistas] : (["transferencia", "recepcion"] as EtapaLt[]);
  }, [filas, esMatriz]);
  const conDespacho = columnas.includes("despacho");
  const fechaDeEtapa = (x: (typeof filas)[number], e: EtapaLt) => x.porEtapa?.find((p) => p.etapa === e)?.fecha ?? (e === "transferencia" ? x.transferencia : e === "recepcion" ? x.recepcion : null);

  return (
    <div className="lt-calculo">
      <div className="bloque lt-calculo-cab">
        <div className="campo lt-calculo-fecha">
          <label>Fecha de venta</label>
          <SelectorFecha valor={fecha} onCambio={setFecha} />
        </div>
        <div className="lt-calculo-frase">
          {r.isLoading ? (
            <span className="tenue">Calculando…</span>
          ) : s && filas.length ? (
            s.calculados ? (
              <>
                <span>
                  Lo vendido el <b>{fechaLt(fecha)}</b> se despacha en
                </span>
                <b className={`lt-calculo-rango ${tono(s.maximo ?? 0)}`}>{s.minimo === s.maximo ? dias(s.minimo!) : `${s.minimo} a ${dias(s.maximo!)}`}</b>
                <small>
                  {s.calculados} de {filas.length} calculados
                </small>
              </>
            ) : (
              <span>No se pudo calcular ninguno para esa fecha.</span>
            )
          ) : (
            !r.error && <span className="tenue">El grupo todavía no tiene nada cargado.</span>
          )}
        </div>
        {reparto.length > 1 && (
          <div className="lt-reparto" role="img" aria-label={reparto.map(([d, n]) => `${n} en ${dias(d)}`).join(", ")}>
            {reparto.map(([d, n]) => (
              <div key={d} className={`lt-reparto-col ${tono(d)}`} title={`${n} ${esMatriz ? "tiendas" : "mallas"} en ${dias(d)}`}>
                <small>{n}</small>
                <i style={{ ["--h" as string]: `${(n / mayor) * 100}%` }} />
                <span>{d}d</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {r.error && <Aviso tono="error">{(r.error as Error).message}</Aviso>}

      {filas.length > 0 && (
        <div className="bloque lt-tabla-bloque">
          <div className="lt-tabla-cab">
            <div className="control lt-filtro">
              <Icono nombre="buscar" />
              <input placeholder={esMatriz ? "Buscar por código o tienda" : "Buscar por OPL o flujo"} value={filtro} onChange={(e) => setFiltro(e.target.value)} />
            </div>
            <span className="tenue lt-tabla-pista">Con la versión que toca ese día: la de un evento en su vigencia, o la base.</span>
          </div>
          <div className="lt-tabla-caja">
            <table className="lt-tabla lt-resultado">
              <thead>
                <tr>
                  <th className="izq">{esMatriz ? "Código" : "OPL"}</th>
                  <th className="izq">{esMatriz ? "Tienda" : "Flujo"}</th>
                  <th className="izq">Con</th>
                  {esMatriz ? (
                    columnas.map((e) => <th key={e}>{ETAPA[e].verbo}</th>)
                  ) : (
                    <>
                      <th>Tránsito</th>
                      <th>Recojo</th>
                    </>
                  )}
                  {!conDespacho && <th>Despacha</th>}
                  <th>Lead time</th>
                </tr>
              </thead>
              <tbody>
                {vistas.map((x, i) => (
                  <tr key={x.codigo} style={{ ["--i" as string]: Math.min(i, 20) }}>
                    <td className="izq mono">{esMatriz ? x.codigo : (x.opl ?? x.codigo)}</td>
                    <td className="izq">{esMatriz ? (x.nombre ?? "—") : <span className="lt-flujo">{x.servicio ?? "—"}</span>}</td>
                    {x.error ? (
                      <td className="izq lt-error" colSpan={(esMatriz ? columnas.length : 2) + (conDespacho ? 0 : 1) + 2}>
                        {x.error}
                      </td>
                    ) : (
                      <>
                        <td className="izq">
                          <span className={`lt-con ${esBase(x.usada) ? "base" : "evento"}`}>{esBase(x.usada) ? `${x.usada} (base)` : `Evento ${x.usada}`}</span>
                        </td>
                        {esMatriz ? (
                          columnas.map((e) => <td key={e}>{e === "despacho" ? <b>{fechaLt(x.despacho)}</b> : fechaLt(fechaDeEtapa(x, e))}</td>)
                        ) : (
                          <>
                            <td>{fechaLt(x.transito)}</td>
                            <td>{fechaLt(x.recojo)}</td>
                          </>
                        )}
                        {!conDespacho && (
                          <td>
                            <b>{fechaLt(x.despacho)}</b>
                          </td>
                        )}
                        <td>{typeof x.diasHastaDespacho === "number" ? <Lt n={x.diasHastaDespacho} /> : "—"}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {!vistas.length && <p className="lt-sin">Ninguno coincide con «{filtro}».</p>}
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────── Crear o editar un grupo ───────── */

function FormGrupo({ pais, grupo, onCancelar, onGuardado }: { pais: Pais; grupo: GrupoLt | null; onCancelar: () => void; onGuardado: (g: GrupoLt) => void }) {
  const [nombre, setNombre] = useState(grupo?.nombre ?? "");
  const [descripcion, setDescripcion] = useState(grupo?.descripcion ?? "");
  const [tipo, setTipo] = useState<TipoGrupoLt>(grupo?.tipo ?? "malla");
  const [etapas, setEtapas] = useState<EtapaLt[] | null>(grupo?.etapas?.length ? grupo.etapas : null);
  const [aMedida, setAMedida] = useState(() => !!grupo?.etapas?.length && !ESTRUCTURAS.some((e) => e.etapas?.join() === grupo.etapas!.join()));
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Con algo cargado, el tipo ya no cambia: lo cargado es de ese tipo
  const tipoFijo = !!(grupo && (grupo.base || grupo.eventos.length));
  const cambiaEstructura = (etapas ?? []).join() !== (grupo?.etapas ?? []).join();

  const guardar = async () => {
    const n = nombre.trim();
    if (!n) return setError("Ponle nombre al grupo.");
    if (tipo === "matriz" && etapas && etapas.filter((e) => e !== "otro").length < 2) return setError("La estructura necesita al menos dos etapas que cuenten (las «Otro» no cuentan).");
    setError(null);
    setGuardando(true);
    try {
      const cuerpo = { nombre: n, descripcion: descripcion.trim(), tipo, ...(tipo === "matriz" ? { etapas } : {}) };
      onGuardado(grupo ? await leadTime.editar(grupo.id, cuerpo) : await leadTime.crear(pais, cuerpo));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="bloque lt-form">
      <header>
        <span className="lt-form-que">{grupo ? "Editar grupo" : `Nuevo grupo · ${pais === "PE" ? "Perú" : "Chile"}`}</span>
        <h2>{nombre.trim() || (grupo ? grupo.nombre : "Sin nombre")}</h2>
      </header>
      <div className="campo">
        <label htmlFor="lt-f-nombre">Nombre</label>
        <div className="control">
          <input id="lt-f-nombre" maxLength={80} placeholder="Matriz ST (Site to Store), BT Provincia…" value={nombre} onChange={(e) => setNombre(e.target.value)} autoFocus />
        </div>
      </div>
      <div className="campo">
        <label>Lleva</label>
        <div className={`lt-tipos${tipoFijo ? " fijo" : ""}`} role="radiogroup">
          {(["malla", "matriz"] as const).map((t) => (
            <button key={t} type="button" role="radio" aria-checked={tipo === t} disabled={tipoFijo && tipo !== t} className="lt-tipo-op" onClick={() => setTipo(t)}>
              <b>{t === "malla" ? "Mallas" : "Matrices"}</b>
              <small>{t === "malla" ? "Una por OPL y flujo: qué día va en tránsito y qué día se despacha lo vendido cada día." : "Por tienda: un bloque de siete días por etapa (picking, transferencia, recepción…)."}</small>
            </button>
          ))}
        </div>
        {tipoFijo && <small className="tenue">El grupo ya tiene cargas: el tipo no se puede cambiar.</small>}
      </div>
      {tipo === "matriz" && (
        <div className="campo">
          <label>Estructura de la matriz</label>
          <div className="lt-tipos lt-estructuras" role="radiogroup">
            {ESTRUCTURAS.map((e) => (
              <button
                key={e.clave}
                type="button"
                role="radio"
                aria-checked={!aMedida && (etapas ?? []).join() === (e.etapas ?? []).join()}
                className="lt-tipo-op"
                onClick={() => {
                  setEtapas(e.etapas);
                  setAMedida(false);
                }}
              >
                <b>{e.titulo}</b>
                <small>{e.detalle}</small>
              </button>
            ))}
            <button
              type="button"
              role="radio"
              aria-checked={aMedida}
              className="lt-tipo-op"
              onClick={() => {
                setAMedida(true);
                setEtapas((x) => x ?? [...ESTRUCTURA_ANTIGUA]);
              }}
            >
              <b>A medida</b>
              <small>Elige cada bloque en el orden del Excel, hasta seis.</small>
            </button>
          </div>
          {aMedida && etapas && <EditorEtapas etapas={etapas} onCambio={setEtapas} />}
          <small className="tenue">
            {textoEstructura(etapas)}. La misma columna en dos etapas seguidas es el mismo día; la semana siguiente se escribe «+7».
            {grupo && tipoFijo && cambiaEstructura ? " Vale para las próximas cargas y para las versiones cargadas antes de elegir estructura; las que ya se cargaron con una se siguen leyendo con la suya." : ""}
          </small>
        </div>
      )}
      <div className="campo">
        <label htmlFor="lt-f-desc">
          Descripción <span className="tenue">(opcional)</span>
        </label>
        <textarea id="lt-f-desc" className="lt-textarea" maxLength={300} rows={3} placeholder="Para qué es el grupo: qué tiendas u OPL, qué servicio…" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
      </div>
      {error && <Aviso tono="error">{error}</Aviso>}
      <footer className="lt-form-pie">
        <button type="button" className="btn fantasma" onClick={onCancelar} disabled={guardando}>
          Cancelar
        </button>
        <button type="button" className="btn primario" onClick={guardar} disabled={guardando}>
          {guardando ? <span className="giro-chico" /> : <Icono nombre="check" />}
          Guardar grupo
        </button>
      </footer>
    </div>
  );
}

/** Una estructura a medida: cada bloque con su etapa, en el orden del Excel */
function EditorEtapas({ etapas, onCambio }: { etapas: EtapaLt[]; onCambio: (e: EtapaLt[]) => void }) {
  const opciones = TIPOS_ETAPA.map((t) => ({ valor: t, texto: ETAPA[t].nombre }));
  return (
    <ol className="lt-editor-etapas">
      {etapas.map((e, i) => (
        <li key={i}>
          <small>Bloque {i + 1}</small>
          <Desplegable valor={e} opciones={opciones} onCambio={(x) => onCambio(etapas.map((y, k) => (k === i ? (x as EtapaLt) : y)))} ancho={150} />
          <button type="button" className="btn icono fantasma chico" disabled={etapas.length <= 2} title="Quitar este bloque" onClick={() => onCambio(etapas.filter((_, k) => k !== i))}>
            <Icono nombre="cerrar" />
          </button>
        </li>
      ))}
      {etapas.length < 6 && (
        <li>
          <button type="button" className="btn secundario chico" onClick={() => onCambio([...etapas, "despacho"])}>
            <Icono nombre="mas" />
            Bloque
          </button>
        </li>
      )}
    </ol>
  );
}
