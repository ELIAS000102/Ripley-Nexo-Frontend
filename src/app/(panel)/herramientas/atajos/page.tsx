"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Segmento } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { useNotificar } from "@/componentes/notas";
import { usePreguntar } from "@/componentes/preguntar";
import { EditorAtajo } from "@/componentes/atajos/editor";
import { useAltoDisponible } from "@/hooks/use-alto-disponible";
import { camposConValor, itemDeTabla, NOMBRE_TIPO, resumir } from "@/componentes/atajos/campos";
import { atajos, type Atajo, type EjecucionAtajo } from "@/lib/api/rutas";
import { hace } from "@/lib/fechas";
import { limpiar } from "@/lib/formato";

/*
 * Atajos: tandas de consulta guardadas (el vocabulario de la operación: «BT
 * LIMA» son cinco OPL con sus zonas). A la izquierda la lista; a la derecha el
 * atajo elegido con su contenido, el resultado de ejecutarlo o el editor.
 * Ejecutar solo consulta; retirar no borra (se puede reactivar).
 */

type Modo = { tipo: "ver" } | { tipo: "nuevo" } | { tipo: "editar"; id: string };
interface Corrida {
  id: string;
  soloPrimeras?: number;
  cargando: boolean;
  datos?: EjecucionAtajo;
  error?: string;
}
const PRUEBA = 2;

export default function PaginaAtajos() {
  const cliente = useQueryClient();
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const [verRetirados, setVerRetirados] = useState(false);
  const [busca, setBusca] = useState("");
  const [elegidoId, setElegidoId] = useState<string | null>(null);
  const [modo, setModo] = useState<Modo>({ tipo: "ver" });
  const [vista, setVista] = useState<"contenido" | "resultado">("contenido");
  const [corrida, setCorrida] = useState<Corrida | null>(null);
  const pagina = useAltoDisponible();

  const lista = useQuery({ queryKey: ["atajos", verRetirados], queryFn: () => atajos.listar(verRetirados) });
  const todos = useMemo(() => lista.data ?? [], [lista.data]);
  const vistos = useMemo(() => {
    const q = limpiar(busca.trim());
    return q ? todos.filter((a) => limpiar(`${a.nombre} ${a.descripcion ?? ""}`).includes(q)) : todos;
  }, [todos, busca]);
  const elegido = todos.find((a) => a.id === elegidoId) ?? null;
  const idDetalle = modo.tipo === "editar" ? modo.id : elegidoId;
  const detalle = useQuery({ queryKey: ["atajo", idDetalle], queryFn: () => atajos.obtener(idDetalle!), enabled: !!idDetalle });

  const elegir = (id: string) => {
    setElegidoId(id);
    setModo({ tipo: "ver" });
    setVista(corrida?.id === id ? "resultado" : "contenido");
  };

  const ejecutar = async (a: Atajo, soloPrimeras?: number) => {
    setVista("resultado");
    setCorrida({ id: a.id, soloPrimeras, cargando: true });
    try {
      const datos = await atajos.ejecutar(a.id, soloPrimeras);
      setCorrida({ id: a.id, soloPrimeras, cargando: false, datos });
    } catch (e) {
      setCorrida({ id: a.id, soloPrimeras, cargando: false, error: (e as Error).message });
    }
  };

  const recargar = async (id?: string) => {
    await cliente.invalidateQueries({ queryKey: ["atajos"] });
    if (id) await cliente.invalidateQueries({ queryKey: ["atajo", id] });
  };

  const retirar = async (a: Atajo) => {
    const ok = await preguntar(`Retirar «${a.nombre}»`, ["Deja de aparecer en la lista y Nora ya no lo encuentra.", "No se borra: puede estar nombrado en el historial de auditoría, y se puede reactivar."], { si: "Retirar", no: "Cancelar", peligro: true });
    if (!ok) return;
    try {
      await atajos.retirar(a.id);
      notificar(`«${a.nombre}» retirado`, "Actívalo de nuevo desde «Ver retirados».");
      if (!verRetirados) setElegidoId(null);
      await recargar(a.id);
    } catch (e) {
      notificar("No se pudo retirar", (e as Error).message, "mal");
    }
  };

  const reactivar = async (a: Atajo) => {
    try {
      await atajos.editar(a.id, { activa: true });
      notificar(`«${a.nombre}» activo de nuevo`);
      await recargar(a.id);
    } catch (e) {
      notificar("No se pudo reactivar", (e as Error).message, "mal");
    }
  };

  const enEditor = modo.tipo !== "ver";

  return (
    <>
      <div className="cabecera">
        <div>
          <h1>Atajos</h1>
          <p>Tandas de consulta guardadas: se ejecutan de una vez y Nora las entiende por su nombre.</p>
        </div>
      </div>

      <div className="at-pagina" ref={pagina}>
        <aside className="bloque at-lista">
          <div className="at-lista-cab">
            <div className="control">
              <Icono nombre="buscar" />
              <input placeholder="Buscar por nombre o descripción" value={busca} onChange={(e) => setBusca(e.target.value)} aria-label="Buscar atajos" />
            </div>
            <div className="at-lista-fila">
              <label className="at-retirados">
                <input type="checkbox" checked={verRetirados} onChange={(e) => setVerRetirados(e.target.checked)} />
                Ver retirados
              </label>
              <button
                type="button"
                className="btn primario chico"
                onClick={() => {
                  setModo({ tipo: "nuevo" });
                  setElegidoId(null);
                }}
              >
                <Icono nombre="mas" />
                Nuevo atajo
              </button>
            </div>
          </div>

          <div className="at-lista-cuerpo">
            {lista.isLoading ? (
              Array.from({ length: 5 }, (_, k) => (
                <div key={k} className="at-tarjeta esqueleto-tarjeta">
                  <div className="esqueleto" style={{ height: 14, width: "55%" }} />
                  <div className="esqueleto" style={{ height: 12, width: "85%" }} />
                </div>
              ))
            ) : lista.error ? (
              <p className="at-lista-vacia error">{(lista.error as Error).message}</p>
            ) : !vistos.length ? (
              <p className="at-lista-vacia">{todos.length ? "Ninguno coincide con lo que buscas." : "Todavía no hay atajos. Crea el primero con «Nuevo atajo»."}</p>
            ) : (
              vistos.map((a, i) => {
                const bloques = a.bloques ?? [];
                return (
                  <button key={a.id} type="button" className={`at-tarjeta${a.activa ? "" : " retirado"}`} aria-current={a.id === elegidoId && !enEditor ? "true" : undefined} style={{ ["--i" as string]: Math.min(i, 12) }} onClick={() => elegir(a.id)}>
                    <div className="at-tarjeta-cab">
                      <b>{a.nombre}</b>
                      {!a.activa && <span className="etiqueta neutra">Retirado</span>}
                      {corrida?.id === a.id && corrida.cargando && <span className="giro-chico" />}
                    </div>
                    {a.descripcion && <p>{a.descripcion}</p>}
                    <div className="at-tipos">
                      {(a.tipos ?? []).map((t) => (
                        <span key={t} className={`at-tipo t-${t}`}>
                          {NOMBRE_TIPO[t] ?? t}
                        </span>
                      ))}
                      <span className="at-cuenta">
                        {bloques.length} {bloques.length === 1 ? "bloque" : "bloques"}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
          {!lista.isLoading && todos.length > 0 && (
            <div className="at-lista-pie">
              {vistos.length === todos.length ? `${todos.length} atajos` : `${vistos.length} de ${todos.length} atajos`}
              {verRetirados ? " · con los retirados" : ""}
            </div>
          )}
        </aside>

        <section className="at-detalle">
          {modo.tipo === "nuevo" ? (
            <EditorAtajo
              key="nuevo"
              atajo={null}
              onCancelar={() => setModo({ tipo: "ver" })}
              onGuardado={async (a) => {
                notificar(`Atajo «${a.nombre}» creado`);
                await recargar(a.id);
                setElegidoId(a.id);
                setModo({ tipo: "ver" });
                setVista("contenido");
              }}
            />
          ) : modo.tipo === "editar" ? (
            detalle.data ? (
              <EditorAtajo
                key={modo.id}
                atajo={detalle.data}
                onCancelar={() => setModo({ tipo: "ver" })}
                onGuardado={async (a) => {
                  notificar(`Atajo «${a.nombre}» guardado`);
                  await recargar(a.id);
                  setModo({ tipo: "ver" });
                  setVista("contenido");
                }}
              />
            ) : (
              <Cargando texto="Abriendo el atajo…" />
            )
          ) : !elegido ? (
            <div className="bloque at-vacio">
              <span className="at-vacio-icono" aria-hidden="true">
                <Icono nombre="rayo" />
              </span>
              <h2>Elige un atajo</h2>
              <p>Verás sus bloques e ítems, y podrás ejecutarlo, probarlo con los primeros ítems o editarlo.</p>
            </div>
          ) : (
            <Detalle
              a={elegido}
              entero={detalle.data?.id === elegido.id ? detalle.data : undefined}
              cargandoEntero={detalle.isLoading}
              vista={vista}
              onVista={setVista}
              corrida={corrida?.id === elegido.id ? corrida : null}
              onEjecutar={(solo) => ejecutar(elegido, solo)}
              onEditar={() => setModo({ tipo: "editar", id: elegido.id })}
              onRetirar={() => retirar(elegido)}
              onReactivar={() => reactivar(elegido)}
            />
          )}
        </section>
      </div>
    </>
  );
}

function Cargando({ texto }: { texto: string }) {
  return (
    <div className="bloque at-vacio">
      <span className="giro" />
      <p>{texto}</p>
    </div>
  );
}

const fechaCorta = (iso: string) => new Date(iso).toLocaleDateString("es-PE", { day: "numeric", month: "short", year: "numeric" });

/** El atajo elegido: quién y cuándo, las acciones y, debajo, su contenido o el resultado de ejecutarlo */
function Detalle({
  a,
  entero,
  cargandoEntero,
  vista,
  onVista,
  corrida,
  onEjecutar,
  onEditar,
  onRetirar,
  onReactivar,
}: {
  a: Atajo;
  entero?: Atajo;
  cargandoEntero: boolean;
  vista: "contenido" | "resultado";
  onVista: (v: "contenido" | "resultado") => void;
  corrida: Corrida | null;
  onEjecutar: (soloPrimeras?: number) => void;
  onEditar: () => void;
  onRetirar: () => void;
  onReactivar: () => void;
}) {
  const bloques = entero?.bloques ?? [];
  const items = bloques.reduce((n, b) => n + (b.items?.length ?? 0), 0);
  const corriendo = !!corrida?.cargando;
  return (
    <div className="at-ver" key={a.id}>
      <header className="bloque at-ver-cab">
        <div className="at-ver-titulo">
          <div className="at-ver-nombre">
            <h2>{a.nombre}</h2>
            {!a.activa && <span className="etiqueta neutra">Retirado</span>}
          </div>
          {a.descripcion && <p>{a.descripcion}</p>}
          <small>
            {a.creado_por ? `Creado por ${a.creado_por} el ${fechaCorta(a.creado_en)}` : `Creado el ${fechaCorta(a.creado_en)}`} · actualizado {hace(a.actualizado_en)}
          </small>
        </div>
        <div className="at-ver-acciones">
          {a.activa ? (
            <>
              <button type="button" className="btn primario" disabled={corriendo} onClick={() => onEjecutar()}>
                {corriendo && !corrida?.soloPrimeras ? <span className="giro-chico" /> : <Icono nombre="ejecutar" />}
                Ejecutar
              </button>
              <button type="button" className="btn secundario" disabled={corriendo} onClick={() => onEjecutar(PRUEBA)} title={`Solo los ${PRUEBA} primeros ítems de cada bloque`}>
                {corriendo && corrida?.soloPrimeras ? <span className="giro-chico" /> : null}
                Probar
              </button>
              <button type="button" className="btn secundario" onClick={onEditar}>
                <Icono nombre="lapiz" />
                Editar
              </button>
              <button type="button" className="btn icono fantasma peligro-suave" title="Retirar" onClick={onRetirar}>
                <Icono nombre="archivar" />
              </button>
            </>
          ) : (
            <button type="button" className="btn secundario" onClick={onReactivar}>
              <Icono nombre="revertir" />
              Reactivar
            </button>
          )}
        </div>
      </header>

      <div className="at-ver-barra">
        <Segmento
          valor={vista}
          opciones={[
            { valor: "contenido", texto: entero ? `Contenido · ${bloques.length} ${bloques.length === 1 ? "bloque" : "bloques"}, ${items} ${items === 1 ? "ítem" : "ítems"}` : "Contenido" },
            { valor: "resultado", texto: corriendo ? "Ejecutando…" : corrida?.datos ? `Resultado · ${corrida.datos.resumen.correctas}/${corrida.datos.resumen.items}` : "Resultado" },
          ]}
          onCambio={onVista}
        />
      </div>

      {vista === "contenido" ? (
        cargandoEntero && !entero ? (
          <div className="at-bloques">
            {Array.from({ length: 2 }, (_, k) => (
              <div key={k} className="bloque" style={{ padding: 16, display: "grid", gap: 10 }}>
                <div className="esqueleto" style={{ height: 18, width: "30%" }} />
                <div className="esqueleto" style={{ height: 60 }} />
              </div>
            ))}
          </div>
        ) : (
          <div className="at-bloques">
            {bloques.map((b, i) => (
              <section key={b.id} className="bloque at-bloque" style={{ ["--i" as string]: i }}>
                <header className="at-bloque-ver-cab">
                  <span className="at-bloque-n">{i + 1}</span>
                  <span className={`at-tipo t-${b.tipo}`}>{NOMBRE_TIPO[b.tipo] ?? b.tipo}</span>
                  {b.nota && <span className="at-bloque-nota-ver">{b.nota}</span>}
                  <span className="at-cuenta">
                    {b.items?.length ?? 0} {(b.items?.length ?? 0) === 1 ? "ítem" : "ítems"}
                  </span>
                </header>
                <ol className="at-items-ver">
                  {(b.items ?? []).map((t) => {
                    const it = itemDeTabla(t);
                    return (
                      <li key={t.id}>
                        <span className="at-item-n">{t.orden}</span>
                        <b>{t.nota || <span className="tenue">Sin nota</span>}</b>
                        <span className="at-item-campos">
                          {camposConValor(b.tipo, it.campos).map((c) => (
                            <span key={c.et} className="at-campo">
                              <small>{c.et}</small>
                              {c.valor}
                            </span>
                          ))}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}
          </div>
        )
      ) : (
        <Resultado corrida={corrida} onEjecutar={onEjecutar} activo={a.activa} />
      )}
    </div>
  );
}

/** Lo que devolvió ejecutar: un resumen arriba y, por bloque, cada ítem con lo que respondió Ripley */
function Resultado({ corrida, onEjecutar, activo }: { corrida: Corrida | null; onEjecutar: (soloPrimeras?: number) => void; activo: boolean }) {
  if (!corrida)
    return (
      <div className="bloque at-vacio">
        <h2>Todavía no se ha ejecutado</h2>
        <p>Ejecútalo entero o pruébalo con los {PRUEBA} primeros ítems de cada bloque. Solo consulta: no cambia nada en Ripley.</p>
        {activo && (
          <button type="button" className="btn primario" onClick={() => onEjecutar()}>
            <Icono nombre="ejecutar" />
            Ejecutar
          </button>
        )}
      </div>
    );
  if (corrida.cargando)
    return (
      <div className="bloque at-corriendo" role="status">
        <div className="at-corriendo-barra" aria-hidden="true">
          <i />
        </div>
        <h2>Ejecutando{corrida.soloPrimeras ? ` los ${corrida.soloPrimeras} primeros ítems de cada bloque` : " el atajo"}…</h2>
        <p>Cada ítem es una consulta a la API de Ripley; uno que falle no detiene a los demás.</p>
      </div>
    );
  if (corrida.error)
    return (
      <div className="aviso-linea error" role="alert">
        <Icono nombre="info" estilo={{ width: 16 }} />
        <span>{corrida.error}</span>
      </div>
    );
  const d = corrida.datos!;
  const r = d.resumen;
  return (
    <div className="at-resultado">
      <div className="at-res-resumen">
        <div className="at-res-dato">
          <small>Ítems</small>
          <b>{r.items}</b>
        </div>
        <div className="at-res-dato bien">
          <small>Correctos</small>
          <b>{r.correctas}</b>
        </div>
        <div className={`at-res-dato${r.fallidas ? " mal" : ""}`}>
          <small>Fallidos</small>
          <b>{r.fallidas}</b>
        </div>
        <div className="at-res-barra" role="img" aria-label={`${r.correctas} de ${r.items} correctos`}>
          <i style={{ ["--p" as string]: `${r.items ? (r.correctas / r.items) * 100 : 0}%` }} />
        </div>
        {corrida.soloPrimeras && <span className="etiqueta neutra">Prueba: {corrida.soloPrimeras} primeros por bloque</span>}
      </div>

      {d.bloques.map((b, i) => (
        <section key={b.orden} className="bloque at-bloque" style={{ ["--i" as string]: i }}>
          <header className="at-bloque-ver-cab">
            <span className="at-bloque-n">{b.orden}</span>
            <span className={`at-tipo t-${b.tipo}`}>{NOMBRE_TIPO[b.tipo] ?? b.tipo}</span>
            {b.nota && <span className="at-bloque-nota-ver">{b.nota}</span>}
          </header>
          {b.error ? (
            <div className="aviso-linea error">
              <Icono nombre="info" estilo={{ width: 16 }} />
              <span>{b.error}</span>
            </div>
          ) : (
            <ol className="at-res-items">
              {b.items.map((t) => (
                <ItemResultado key={t.orden} t={t} />
              ))}
            </ol>
          )}
        </section>
      ))}
    </div>
  );
}

function ItemResultado({ t }: { t: EjecucionAtajo["bloques"][number]["items"][number] }) {
  const [abierto, setAbierto] = useState(false);
  const r = t.error ? null : resumir(t.resultado);
  return (
    <li className={t.error ? "mal" : "bien"}>
      <span className="at-res-estado" aria-label={t.error ? "Falló" : "Correcto"}>
        <Icono nombre={t.error ? "cerrar" : "check"} />
      </span>
      <div className="at-res-cuerpo">
        <div className="at-res-titulo">
          <span className="at-item-n">{t.orden}</span>
          <b>{t.nota || <span className="tenue">Sin nota</span>}</b>
          {!t.error && t.resultado !== undefined && (
            <button type="button" className="enlace-mini" onClick={() => setAbierto((v) => !v)}>
              {abierto ? "Ocultar datos" : "Ver datos"}
            </button>
          )}
        </div>
        {t.error ? (
          <p className="at-res-error">{t.error}</p>
        ) : esAgendas(t.resultado) ? (
          <Agendas res={t.resultado} />
        ) : esSimulacion(t.resultado) ? (
          <Entregas res={t.resultado} />
        ) : r!.texto ? (
          <p className="at-res-texto">{r!.texto}</p>
        ) : (
          r!.partes.map((p, k) => (
            <p key={k} className="at-res-texto">
              {p.titulo && <span className="at-res-clave">{p.titulo}</span>}
              {p.filas.join("  ·  ")}
              {p.mas > 0 && <span className="tenue"> (+{p.mas})</span>}
            </p>
          ))
        )}
        {abierto && <pre className="at-res-json">{JSON.stringify(t.resultado, null, 2)}</pre>}
      </div>
    </li>
  );
}

/* ───────── Resultados con forma conocida ───────── */

interface DiaAgenda {
  fecha: string;
  activo: boolean;
  asignado: number;
  ocupado: number;
  disponible: number;
  uso: number;
}
interface ResAgendas {
  oficinas: { oficina: string; agendas?: { agenda: string; zona?: string; servicio?: string; dias?: DiaAgenda[]; primerDiaDisponible?: string | null }[] }[];
}
const esAgendas = (r: unknown): r is ResAgendas => !!r && typeof r === "object" && Array.isArray((r as ResAgendas).oficinas) && (r as ResAgendas).oficinas.some((o) => Array.isArray(o.agendas));

const DIAS_SEM = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const diaDe = (iso: string) => {
  const [a, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(a, m - 1, d);
};
const corta = (iso: string) => {
  const d = diaDe(iso);
  return `${DIAS_SEM[d.getDay()]} ${d.getDate()}`;
};

/** Cada agenda con sus días: el uso en una barra y el primer día con cupo */
function Agendas({ res }: { res: ResAgendas }) {
  const agendas = res.oficinas.flatMap((o) => (o.agendas ?? []).map((a) => ({ ...a, oficina: o.oficina })));
  if (!agendas.length) return <p className="at-res-texto tenue">Sin agendas para este ítem.</p>;
  return (
    <div className="at-agendas">
      {agendas.map((a, k) => (
        <div key={k} className="at-agenda">
          <div className="at-agenda-cab">
            <span className="at-agenda-nombre" title={a.zona ?? undefined}>
              {a.agenda}
            </span>
            {a.servicio && <span className="at-agenda-srv">{a.servicio}</span>}
            <span className={`at-agenda-primero${a.primerDiaDisponible ? "" : " sin"}`}>{a.primerDiaDisponible ? `Primer día con cupo: ${corta(a.primerDiaDisponible)}` : "Sin días con cupo"}</span>
          </div>
          <div className="at-dias">
            {(a.dias ?? []).map((d) => {
              const nivel = d.uso >= 100 ? "lleno" : d.uso >= 80 ? "alto" : "";
              return (
                <div key={d.fecha} className={`at-dia ${nivel}${d.activo ? "" : " inactivo"}${d.fecha === a.primerDiaDisponible ? " primero" : ""}`} title={`${corta(d.fecha)}: ${d.ocupado} de ${d.asignado} (${d.disponible} libres)${d.activo ? "" : " · inactivo"}`}>
                  <small>{corta(d.fecha)}</small>
                  <b>{d.uso}%</b>
                  <span className="at-dia-barra">
                    <i style={{ ["--p" as string]: `${Math.min(100, d.uso)}%` }} />
                  </span>
                  <small>
                    {d.disponible} / {d.asignado}
                  </small>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Una entrega por operador, destino y servicio, como la aplana el backend para los atajos (no es la matriz de /simulacion) */
interface EntregaSimulada {
  opl: string;
  destino: string;
  servicio: string;
  /** «24/12/2026» o «24/12/2026 10:00» */
  entrega: string | null;
  dias?: number;
  calculo?: string;
  error?: string;
}
interface ResSimulacion {
  resultados: EntregaSimulada[];
  aviso?: string;
}
const esSimulacion = (r: unknown): r is ResSimulacion => !!r && typeof r === "object" && Array.isArray((r as ResSimulacion).resultados);

const entregaCorta = (entrega: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(entrega);
  return m ? corta(`${m[3]}-${m[2]}-${m[1]}`) : entrega;
};

/** De una simulación, la primera entrega de cada servicio, agrupada por operador y destino */
function Entregas({ res }: { res: ResSimulacion }) {
  if (!res.resultados.length) return <p className="at-res-texto tenue">{res.aviso || "Sin opciones de entrega."}</p>;
  const grupos = new Map<string, EntregaSimulada[]>();
  for (const r of res.resultados) {
    const clave = [r.opl, r.destino].filter(Boolean).join(" → ");
    grupos.set(clave, [...(grupos.get(clave) ?? []), r]);
  }
  return (
    <>
      {[...grupos].map(([clave, filas]) => (
        <div key={clave}>
          <p className="at-res-texto">{clave}</p>
          <div className="at-entregas">
            {filas
              .filter((f) => !f.error)
              .map((f, k) => (
                <span key={k} className={`at-entrega${f.entrega ? "" : " sin"}`} title={f.calculo}>
                  <span className="sim-srv">{f.servicio}</span>
                  {f.entrega ? (
                    <>
                      <b>{entregaCorta(f.entrega)}</b>
                      {f.dias !== undefined && <small>{f.dias} {f.dias === 1 ? "día" : "días"}</small>}
                    </>
                  ) : (
                    <small>sin fecha</small>
                  )}
                </span>
              ))}
          </div>
          {filas
            .filter((f) => f.error)
            .map((f, k) => (
              <p key={k} className="at-res-error">
                {f.error}
              </p>
            ))}
        </div>
      ))}
    </>
  );
}
