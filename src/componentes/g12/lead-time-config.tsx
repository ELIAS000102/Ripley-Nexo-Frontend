"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Icono } from "../icono";
import { useNotificar } from "../notas";
import { usePreguntar } from "../preguntar";
import { ApiError } from "@/lib/api/cliente";
import { g12, type ClaveG12, type ConfigLeadTimeG12, type LecturaConfigLeadTimeG12 } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { fechaHora } from "@/lib/formato";
import { LAYOUT_LT } from "./lead-time";
import { cuadroG12 } from "./plantilla";

/*
 * La configuración propia de Lead Time (2026-12-18): la hora de corte con la
 * que se cuenta el día de venta de la fecha teórica, por cuadro (todas sus
 * filas) o por fila (manda sobre la del cuadro). Sin ninguna, la del
 * simulador. Se guarda aparte de la del G12: no deja tablas en blanco ni pide
 * volver a Ripley; la comparación la usa al momento.
 *
 * El mismo diseño que «Configuración»: la barra de guardar, el índice de los
 * cuadros a la izquierda y el cuadro elegido a la derecha.
 */

/** Lo que se edita: por cuadro, su hora y la de cada fila que tenga la suya */
type Borrador = Record<string, { corte: string | null; filas: Record<string, string> }>;
type Cuadros = LecturaConfigLeadTimeG12["cuadros"];

const aBorrador = (c: ConfigLeadTimeG12, cuadros: Cuadros): Borrador =>
  Object.fromEntries(
    cuadros.map((cu) => {
      const g = c.cuadros.find((x) => x.clave === cu.clave);
      // Solo las filas que siguen en el cuadro: una que se renombró en Configuración se olvida al guardar
      return [cu.clave, { corte: g?.corte ?? null, filas: Object.fromEntries((g?.filas ?? []).filter((f) => cu.filas.includes(f.fila)).map((f) => [f.fila, f.corte])) }];
    }),
  );

/** Lo que se guarda, en el orden de los cuadros y sus filas: dos borradores iguales dan el mismo texto */
const aConfig = (b: Borrador, cuadros: Cuadros): ConfigLeadTimeG12 => ({
  cuadros: cuadros
    .map((cu) => ({ clave: cu.clave, corte: b[cu.clave]?.corte ?? null, filas: cu.filas.filter((f) => b[cu.clave]?.filas[f]).map((f) => ({ fila: f, corte: b[cu.clave].filas[f] })) }))
    .filter((c) => c.corte || c.filas.length),
});

/** "19", "1900", "19:00", "9:30", "19.00", "19h" → "19:00", "09:30"; lo demás, null */
export function leerHora(t: string): string | null {
  const m = /^(\d{1,2})(?:\s*[:.h]?\s*(\d{2}))?\s*h?$/i.exec(t.trim());
  if (!m) return null;
  const h = Number(m[1]),
    mi = Number(m[2] ?? 0);
  return h > 23 || mi > 59 ? null : `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
}

function CampoHora({ valor, placeholder, etiqueta, onCambio, onError }: { valor: string | null; placeholder: string; etiqueta: string; onCambio: (h: string | null) => void; onError: (texto: string) => void }) {
  return (
    <input
      key={valor ?? ""}
      className="g12-input g12-lt-hora"
      inputMode="numeric"
      maxLength={6}
      placeholder={placeholder}
      defaultValue={valor ?? ""}
      aria-label={etiqueta}
      onBlur={(e) => {
        const t = e.target.value.trim();
        if (!t) return valor !== null && onCambio(null);
        const h = leerHora(t);
        if (!h) {
          e.target.value = valor ?? "";
          return onError(`«${t}» no es una hora: escríbela como HH:MM (por ejemplo 19:00).`);
        }
        e.target.value = h;
        if (h !== valor) onCambio(h);
      }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    />
  );
}

export function ConfigLeadTime({ pais, version, yo, onVolver }: { pais: Pais; version: string | undefined; yo?: string; onVolver: () => void }) {
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const cliente = useQueryClient();
  const lectura = useQuery({ queryKey: ["g12-lt-config", pais], queryFn: () => g12.configLeadTime(pais), staleTime: 0 });
  // La comparación (la misma que pinta los cuadros): da la hora de corte del simulador de cada fila
  const comparacion = useQuery({ queryKey: ["g12-leadtime", pais, version], queryFn: () => g12.leadTime(pais), staleTime: 30_000 });
  const [borrador, setBorrador] = useState<Borrador | null>(null);
  const [guardada, setGuardada] = useState<{ texto: string; version: string | null; por: string | null; en: string | null } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: React.ReactNode; error?: boolean } | null>(null);
  const [seccion, setSeccion] = useState<ClaveG12 | null>(null);
  const barra = useRef<HTMLElement>(null);
  const [barraVisible, setBarraVisible] = useState(true);
  const cuadros = useMemo(() => lectura.data?.cuadros ?? [], [lectura.data]);

  const cargar = (r: LecturaConfigLeadTimeG12) => {
    setBorrador(aBorrador(r.configuracion, r.cuadros));
    setGuardada({ texto: JSON.stringify(aConfig(aBorrador(r.configuracion, r.cuadros), r.cuadros)), version: r.actualizadoEn, por: r.actualizadoPor, en: r.actualizadoEn });
    setSeccion((s) => s ?? r.cuadros.find((c) => c.filas.length)?.clave ?? r.cuadros[0]?.clave ?? null);
  };
  // La primera lectura entra en el editor (al renderizar, sin efecto: no pinta dos veces)
  if (lectura.data && !borrador) cargar(lectura.data);

  // La barra de guardar sale abajo cuando la de arriba ya no se ve
  useEffect(() => {
    const el = barra.current;
    if (!el) return;
    const o = new IntersectionObserver(([e]) => setBarraVisible(e.isIntersecting));
    o.observe(el);
    return () => o.disconnect();
  }, [borrador != null]); // eslint-disable-line react-hooks/exhaustive-deps

  const texto = borrador ? JSON.stringify(aConfig(borrador, cuadros)) : null;
  const sucia = !!texto && !!guardada && texto !== guardada.texto;

  useEffect(() => {
    if (!sucia) return;
    const antes = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", antes);
    return () => removeEventListener("beforeunload", antes);
  }, [sucia]);

  const cambiar = (clave: string, fn: (c: Borrador[string]) => void) =>
    setBorrador((b) => {
      if (!b) return b;
      const n = structuredClone(b);
      n[clave] ??= { corte: null, filas: {} };
      fn(n[clave]);
      return n;
    });

  const guardar = async (encima = false): Promise<void> => {
    if (!borrador) return;
    setGuardando(true);
    try {
      const config = aConfig(borrador, cuadros);
      const r = await g12.guardarConfigLeadTime(pais, config, encima ? null : (guardada?.version ?? null));
      setGuardada({ texto: JSON.stringify(config), version: r.actualizadoEn, por: yo ?? null, en: r.actualizadoEn });
      setAviso(null);
      notificar("Hora de corte guardada", "La comparación de Lead Time ya la usa.");
      cliente.invalidateQueries({ queryKey: ["g12-leadtime", pais] });
      cliente.invalidateQueries({ queryKey: ["g12-lt-config", pais] });
    } catch (e) {
      const datos = e instanceof ApiError ? (e.datos as { motivo?: string } | null) : null;
      if (e instanceof ApiError && e.status === 409 && datos?.motivo === "version") {
        setGuardando(false);
        const si = await preguntar("Otra persona guardó la hora de corte", [e.message, "Si guardas la tuya, sus cambios se pierden."], { si: "Guardar la mía encima", no: "Todavía no", peligro: true });
        if (si) return guardar(true);
        setAviso({
          error: true,
          texto: (
            <>
              {e.message} Tus cambios siguen aquí, sin guardar.{" "}
              <button
                className="g12-enlace"
                onClick={async () => {
                  const r = await lectura.refetch();
                  if (r.data) cargar(r.data);
                  setAviso(null);
                }}
              >
                Ver su versión
              </button>
            </>
          ),
        });
        return;
      }
      setAviso({ texto: (e as Error).message, error: true });
    } finally {
      setGuardando(false);
    }
  };

  const descartar = async () => {
    if (!(await preguntar("Descartar los cambios", ["Se vuelve a la hora de corte guardada."], { si: "Descartar", no: "Seguir editando", peligro: true }))) return;
    const r = await lectura.refetch();
    if (r.data) cargar(r.data);
  };

  const volver = async () => {
    if (sucia && !(await preguntar("Salir sin guardar", ["Los cambios de la hora de corte se pierden."], { si: "Salir sin guardar", no: "Seguir editando", peligro: true }))) return;
    onVolver();
  };

  if (lectura.isError) return <div className="aviso-linea error">{(lectura.error as Error).message}</div>;
  if (!borrador || !guardada)
    return (
      <section className="bloque" style={{ padding: 16, display: "grid", gap: 10 }}>
        {Array.from({ length: 5 }, (_, k) => (
          <div key={k} className="esqueleto" style={{ height: 44 }} />
        ))}
      </section>
    );

  // La hora del simulador de cada fila, de la última comparación
  const delSimulador = (clave: string, fila: string) => {
    const f = comparacion.data?.cuadros.find((c) => c.clave === clave)?.filas.find((x) => x.fila === fila);
    return f ? (f.corteSimulador ?? (f.corteOrigen === "simulador" ? f.corte : null)) : null;
  };
  const cu = cuadros.find((c) => c.clave === seccion) ?? cuadros[0];
  const guardadaObj = aBorrador(JSON.parse(guardada.texto) as ConfigLeadTimeG12, cuadros);
  const error = (t: string) => setAviso({ texto: t, error: true });

  return (
    <div className="g12-entra g12-config">
      <section className="bloque g12-estado-barra" ref={barra}>
        <div className="g12-estado">
          {sucia ? <span className="etiqueta alerta">Cambios sin guardar</span> : <span className="etiqueta neutra">Guardada</span>}
          <span className="g12-estado-texto">
            {guardada.en ? (
              guardada.por ? (
                <>
                  por <b>{guardada.por}</b> · {fechaHora(new Date(guardada.en))}
                </>
              ) : (
                <>Guardada {fechaHora(new Date(guardada.en))}</>
              )
            ) : (
              "Hora de corte de Lead Time: sin ninguna puesta a mano, cada fila usa la del simulador."
            )}
          </span>
        </div>
        <div className="g12-herramientas">
          <button className="btn fantasma" onClick={volver}>
            <Icono nombre="izquierda" />
            Volver a la comparación
          </button>
          <button className="btn fantasma" disabled={!sucia} onClick={descartar}>
            Descartar
          </button>
          <button className="btn primario" disabled={!sucia || guardando} onClick={() => guardar()}>
            {guardando ? <span className="giro-chico" /> : <Icono nombre="check" />}
            Guardar
          </button>
        </div>
      </section>

      {aviso && (
        <div className={`aviso-linea${aviso.error ? " error" : ""}`} role={aviso.error ? "alert" : "status"}>
          <Icono nombre="info" estilo={{ width: 16, flexShrink: 0 }} />
          <div>{aviso.texto}</div>
        </div>
      )}

      <div className="g12-config-rejilla">
        <nav className="bloque g12-indice" aria-label="Cuadros con simulación">
          {LAYOUT_LT.flat().map((g) => {
            const enGrupo = g.claves.map((k) => cuadros.find((c) => c.clave === k)).filter((c): c is Cuadros[number] => !!c);
            if (!enGrupo.length) return null;
            return (
              <div className="g12-indice-grupo" key={g.titulo}>
                <p>{g.titulo}</p>
                {enGrupo.map((c) => {
                  const b = borrador[c.clave];
                  const propias = Object.keys(b?.filas ?? {}).length;
                  const sub = [b?.corte ? `Corte ${b.corte}` : "Corte del simulador", propias ? `${propias} ${propias === 1 ? "fila" : "filas"} con la suya` : null].filter(Boolean).join(" · ");
                  return (
                    <button key={c.clave} type="button" className={`g12-indice-item g12-${cuadroG12(c.clave)?.color ?? "azul"}`} aria-current={cu?.clave === c.clave ? "true" : undefined} onClick={() => setSeccion(c.clave)}>
                      <span className="g12-indice-color" aria-hidden="true" />
                      <span className="g12-indice-texto">
                        <b>{c.titulo}</b>
                        <small>{c.filas.length ? sub : "Sin filas con simulación"}</small>
                      </span>
                      {JSON.stringify(b ?? null) !== JSON.stringify(guardadaObj[c.clave] ?? null) && <span className="g12-indice-sucio" title="Cambios sin guardar" />}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>

        {cu && (
          <div className="g12-config-contenido" key={cu.clave}>
            <CuadroCorte cu={cu} b={borrador[cu.clave] ?? { corte: null, filas: {} }} delSimulador={(f) => delSimulador(cu.clave, f)} cambiar={(fn) => cambiar(cu.clave, fn)} onError={error} />
          </div>
        )}
      </div>

      {typeof document !== "undefined" &&
        createPortal(
          <div className={`pendientes${sucia && !barraVisible ? "" : " cerrado"}`} role="region" aria-label="Cambios sin guardar">
            <span>Cambios sin guardar en la hora de corte de Lead Time</span>
            <button className="btn fantasma chico" onClick={descartar}>
              Descartar
            </button>
            <button className="btn primario chico" disabled={guardando} onClick={() => guardar()}>
              Guardar
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}

function CuadroCorte({
  cu,
  b,
  delSimulador,
  cambiar,
  onError,
}: {
  cu: Cuadros[number];
  b: Borrador[string];
  delSimulador: (fila: string) => string | null;
  cambiar: (fn: (c: Borrador[string]) => void) => void;
  onError: (texto: string) => void;
}) {
  const color = cuadroG12(cu.clave)?.color ?? "azul";
  const propias = cu.filas.filter((f) => b.filas[f]).length;
  return (
    <div className={`g12-seccion g12-${color}`}>
      <header className="g12-seccion-cab">
        <span className="g12-comp-marca" aria-hidden="true" />
        <div className="g12-seccion-titulo">
          <h2>{cu.titulo}</h2>
          <p>La hora de corte con la que se cuenta el día de venta de la fecha teórica: una venta a esa hora o después cuenta para el día siguiente. La de una fila manda sobre la del cuadro; sin ninguna, la del simulador.</p>
        </div>
        <div className="g12-comp-cuentas">
          <span className="etiqueta neutra">{cu.filas.length} filas</span>
          {b.corte && <span className="etiqueta primaria">Cuadro {b.corte}</span>}
          {propias > 0 && <span className="etiqueta primaria">{propias} con la suya</span>}
        </div>
      </header>

      <div className="g12-lt-vinculo">
        <span className="g12-lt-vinculo-texto">
          <b>Hora de corte del cuadro</b>
          <small>{b.corte ? `Todas sus filas cuentan la venta con el corte de las ${b.corte}, salvo las que tengan la suya.` : "Vacía: cada fila usa la hora de corte del simulador."}</small>
        </span>
        <CampoHora valor={b.corte} placeholder="Del simulador" etiqueta={`Hora de corte de ${cu.titulo}`} onCambio={(h) => cambiar((c) => (c.corte = h))} onError={onError} />
      </div>

      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Filas</h4>
          <span>Las que se simulan. Una hora aquí manda sobre la del cuadro; vacía, la del cuadro o la del simulador.</span>
        </div>
        {cu.filas.length ? (
          <table className="g12-editor">
            <thead>
              <tr>
                <th className="nu">#</th>
                <th>Sucursal</th>
                <th className="centro">Del simulador</th>
                <th>Hora propia</th>
                <th className="centro">Se usa</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {cu.filas.map((f, i) => {
                const propia = b.filas[f] ?? null;
                const sim = delSimulador(f);
                const usa = propia ?? b.corte ?? sim;
                const origen = propia ? "fila" : b.corte ? "cuadro" : "simulador";
                return (
                  <tr key={f}>
                    <td className="nu tenue">{i + 1}</td>
                    <td>{f}</td>
                    <td className="centro tenue">{sim ?? "—"}</td>
                    <td>
                      <CampoHora valor={propia} placeholder={b.corte ? `Cuadro ${b.corte}` : "Vacía"} etiqueta={`Hora de corte de ${f}`} onCambio={(h) => cambiar((c) => (h ? (c.filas[f] = h) : delete c.filas[f]))} onError={onError} />
                    </td>
                    <td className="centro">
                      {usa ? (
                        <span className={`etiqueta ${origen === "simulador" ? "neutra" : "primaria"}`} title={origen === "fila" ? "La de la fila" : origen === "cuadro" ? "La del cuadro" : "La del simulador"}>
                          {usa} · {origen}
                        </span>
                      ) : (
                        <span className="tenue">—</span>
                      )}
                    </td>
                    <td className="acciones">
                      {propia && (
                        <button className="btn icono fantasma chico" aria-label={`Quitar la hora de ${f}`} title="Quitar la hora de la fila" onClick={() => cambiar((c) => delete c.filas[f])}>
                          <Icono nombre="revertir" />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="tenue" style={{ fontSize: 13 }}>
            Este cuadro no tiene filas con ítems de simulación en la configuración del G12.
          </p>
        )}
      </div>
    </div>
  );
}
