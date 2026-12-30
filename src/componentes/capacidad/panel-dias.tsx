"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Flotante, navegarConFlechas, useFlotante } from "../flotante";
import { Interruptor, Segmento } from "../controles";
import { Icono } from "../icono";
import { fechaCorta, fechaDia, nf, nivelUso } from "@/lib/formato";
import { pctDe, type Borrador, type Cambio, type DatoResumen, type Dia } from "./tipos";

/*
 * El panel de la derecha de una capacidad. Sin nada elegido, resume la agenda;
 * con un día, lo edita; con varios, los cambia juntos.
 */

export type Modo = "fijar" | "sumar" | "restar" | "porcentaje";
export type EstadoGrupo = "igual" | "activar" | "cerrar";
export interface Grupo {
  modo: Modo;
  valor: string;
  estado: EstadoGrupo;
}
export const GRUPO_VACIO: Grupo = { modo: "fijar", valor: "", estado: "igual" };

const COMO_VA: Record<string, string> = { "": "Con holgura", alto: "Casi lleno", lleno: "Lleno" };

/** Cuánto está ocupado, como un depósito que se llena, con sus tres cifras al lado */
function Medidor({ ocupado, asignado, pie, etiqueta = "Asignado", cerrado = false }: { ocupado: number; asignado: number; pie?: string; etiqueta?: string; cerrado?: boolean }) {
  const p = asignado ? Math.round((ocupado / asignado) * 100) : ocupado ? 100 : 0;
  const libre = asignado - ocupado;
  return (
    <div className="cap-medidor">
      <div className={`cap-deposito ${cerrado ? "cerrado" : nivelUso(p)}`}>
        <i style={{ height: `${cerrado ? 0 : Math.min(p, 100)}%` }} />
        <span>
          <b>{cerrado ? "—" : `${p}%`}</b>
          {cerrado ? "Cerrado" : (pie ?? COMO_VA[nivelUso(p)])}
        </span>
      </div>
      <dl className="cap-pares">
        <div>
          <dt>Ocupado</dt>
          <dd>{nf(ocupado)}</dd>
        </div>
        <div>
          <dt>{etiqueta}</dt>
          <dd>{nf(asignado)}</dd>
        </div>
        <div>
          <dt>Libre</dt>
          <dd className={libre < 0 ? "neg" : ""}>{nf(libre)}</dd>
        </div>
      </dl>
    </div>
  );
}

/* ───────── Sin nada elegido: la agenda entera ───────── */
export function ResumenAgenda({ dias, semanas, onVer }: { dias: Dia[]; semanas: DatoResumen[]; onVer: (i: number) => void }) {
  const activos = dias.filter((d) => d.activo);
  // Con las mini semanas debajo, menos días para que todo quepa a la vista
  const tope = semanas.length ? 3 : 5;
  const llenos = dias.map((d, i) => [d, i] as const).filter(([d]) => d.activo && d.asignado > 0 && d.ocupado >= d.asignado);
  return (
    <>
      <div className="cap-panel-cab">
        <div>
          <h3>Resumen de la agenda</h3>
          <p>Elige un día para ver y cambiar su capacidad, o marca varios para cambiarlos juntos.</p>
        </div>
      </div>
      <div className="cap-panel-cuerpo">
        <Medidor ocupado={activos.reduce((t, d) => t + d.ocupado, 0)} asignado={activos.reduce((t, d) => t + d.asignado, 0)} pie={`en ${activos.length} ${activos.length === 1 ? "día" : "días"}`} />
        <div className="cap-llenos">
          <h4>{llenos.length ? `${llenos.length} ${llenos.length === 1 ? "día lleno" : "días llenos"}` : "Ningún día lleno"}</h4>
          {llenos.slice(0, tope).map(([d, i]) => (
            <button key={d.clave} type="button" onClick={() => onVer(i)}>
              <span>
                <b>{fechaDia(d.fecha)}</b>
                <small>
                  {nf(d.ocupado)} de {nf(d.asignado)}
                </small>
              </span>
              <em>{pctDe(d)}%</em>
            </button>
          ))}
          {llenos.length > tope && <p>y {llenos.length - tope} más en la lista</p>}
        </div>
        <div className="cap-cerrados">
          <span>Días cerrados</span>
          <b>
            {dias.length - activos.length} de {dias.length}
          </b>
        </div>
        {semanas.map((r) => (
          <div key={r.titulo} className="cap-semana">
            <h4>{r.titulo}</h4>
            {r.valor}
          </div>
        ))}
      </div>
    </>
  );
}

/** Un menú: flechas entre sus opciones y el foco en la primera al abrir */
function MenuItems({ children }: { children: React.ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => caja.current?.querySelector<HTMLElement>(".item:not(:disabled)")?.focus(), 30);
    return () => clearTimeout(t);
  }, []);
  return (
    <div role="menu" className="menu-flotante" ref={caja} onKeyDown={(e) => navegarConFlechas(e, ".item")}>
      {children}
    </div>
  );
}

/* ───────── Un día ───────── */
export function EditorDia({
  d,
  borrador,
  onBorrador,
  foco,
  agenda,
  onCerrar,
  onGuardar,
  onAlGrupo,
  onUsarCupo,
}: {
  d: Dia;
  /** Lo cambiado sin guardar: se conserva al mirar otro día */
  borrador: Borrador | undefined;
  onBorrador: (b: Borrador | null) => void;
  /** Cambia cada vez que se pide escribir la capacidad; 0 si solo se mira */
  foco: number;
  agenda: ReactNode;
  onCerrar: () => void;
  onGuardar: (c: Cambio) => Promise<boolean>;
  onAlGrupo: () => void;
  onUsarCupo: () => void;
}) {
  const [guardando, setGuardando] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const { abierto: menuAbierto, alternar: alternarMenu, cerrar: cerrarMenu, ancla: anclaMenu } = useFlotante();
  const texto = borrador?.texto ?? String(d.asignado);
  const activo = borrador?.activo ?? d.activo;
  const maximo = Math.max(Math.ceil((Math.max(d.asignado * 1.8, d.ocupado * 1.2) / 100)) * 100, 500);
  const valor = Math.max(0, parseInt(texto.replace(/\D/g, ""), 10) || 0);
  const cambia = valor !== d.asignado || activo !== d.activo;
  const nombreDia = d.fecha.toLocaleDateString("es-PE", { weekday: "long" });

  useEffect(() => {
    if (!foco) return;
    const t = setTimeout(() => {
      input.current?.focus({ preventScroll: true });
      input.current?.select();
    }, 40);
    return () => clearTimeout(t);
  }, [foco]);

  const poner = (parcial: Partial<Borrador>) => {
    const b = { texto, activo, ...parcial };
    // De vuelta a como estaba: no queda nada por guardar
    onBorrador(b.texto === String(d.asignado) && b.activo === d.activo ? null : b);
  };
  const fijar = (v: number) => poner({ texto: String(Math.max(0, v)) });
  const guardar = async () => {
    if (!cambia || guardando) return;
    setGuardando(true);
    await onGuardar({ asignado: valor, activo });
    setGuardando(false);
  };

  return (
    <>
      <div className="cap-panel-cab">
        <div>
          <h3>{fechaDia(d.fecha)}</h3>
          <p>{agenda}</p>
        </div>
        <span className="cap-panel-acc">
          <button ref={anclaMenu} className="btn icono fantasma chico" aria-label="Más acciones del día" aria-haspopup="menu" aria-expanded="false" onClick={alternarMenu}>
            <Icono nombre="puntos" />
          </button>
          <button className="btn icono fantasma chico" onClick={onCerrar} aria-label="Cerrar">
            <Icono nombre="cerrar" />
          </button>
        </span>
        <Flotante abierto={menuAbierto} onCerrar={cerrarMenu} ancla={anclaMenu} clase="panel-menu" alinear="fin" ancho={290}>
          <MenuItems>
            <button
              role="menuitem"
              className="item"
              onClick={() => {
                cerrarMenu();
                onAlGrupo();
              }}
            >
              <Icono nombre="grupo" />
              <span>
                <b>Añadir al grupo</b>
                <small>Para cambiar varios días juntos</small>
              </span>
            </button>
            <button
              role="menuitem"
              className="item"
              onClick={() => {
                cerrarMenu();
                onUsarCupo();
              }}
            >
              <Icono nombre="copiar" />
              <span>
                <b>Usar este cupo los {/s$/.test(nombreDia) ? nombreDia : `${nombreDia}s`}</b>
                <small>Elige los que siguen, con {nf(d.asignado)}</small>
              </span>
            </button>
          </MenuItems>
        </Flotante>
      </div>
      <div className="cap-panel-cuerpo">
        <Medidor ocupado={d.ocupado} asignado={valor} cerrado={!activo} />
        <div>
          <label className="pf-etq" htmlFor="cap-valor">
            Capacidad asignada
          </label>
          <div className="stepper">
            <button type="button" className="btn icono secundario" onClick={() => fijar(valor - 10)} aria-label="Restar 10">
              −
            </button>
            <input ref={input} id="cap-valor" inputMode="numeric" value={texto} onChange={(e) => poner({ texto: e.target.value })} onKeyDown={(e) => e.key === "Enter" && guardar()} />
            <button type="button" className="btn icono secundario" onClick={() => fijar(valor + 10)} aria-label="Sumar 10">
              +
            </button>
          </div>
          <div className="deslizador">
            <input
              type="range"
              min={0}
              max={maximo}
              step={10}
              value={Math.min(valor, maximo)}
              aria-label="Capacidad asignada"
              style={{ ["--v" as string]: `${(Math.min(valor, maximo) / maximo) * 100}%` }}
              onChange={(e) => poner({ texto: e.target.value })}
            />
            <span className="ocupado" style={{ left: `calc(${(d.ocupado / maximo) * 100}% - 1px)` }} />
          </div>
          <div className="rapidos cap-saltos">
            {[-100, -50, 50, 100].map((v) => (
              <button key={v} type="button" onClick={() => fijar(valor + v)}>
                {v > 0 ? "+" : "−"}
                {Math.abs(v)}
              </button>
            ))}
            <button type="button" className="todo" onClick={() => fijar(d.ocupado)}>
              Igual a lo ocupado, {nf(d.ocupado)}
            </button>
          </div>
        </div>
        {cambia && activo && valor < d.ocupado && (
          <div className="pf-aviso">
            <Icono nombre="info" estilo={{ width: 15, height: 15 }} />
            Queda por debajo de lo ocupado: el día quedará lleno.
          </div>
        )}
        <div className="pf-fila">
          <div>
            <b>Día activo</b>
            <small>Apagado, no acepta pedidos.</small>
          </div>
          <Interruptor activo={activo} onCambio={(a) => poner({ activo: a })} etiqueta="Día activo" />
        </div>
      </div>
      <div className="cap-panel-pie">
        <button className="btn fantasma" disabled={!cambia || guardando} onClick={() => onBorrador(null)}>
          Deshacer
        </button>
        <button className="btn primario" style={{ flex: 1 }} disabled={!cambia || guardando} onClick={guardar}>
          {guardando ? (
            <>
              <span className="giro-chico" />
              Guardando…
            </>
          ) : cambia ? (
            "Guardar día"
          ) : (
            "Sin cambios"
          )}
        </button>
      </div>
    </>
  );
}

/* ───────── Varios días a la vez ───────── */
const RAPIDOS: Record<Modo, number[]> = { fijar: [800, 1000, 1200, 1400], sumar: [50, 100, 200, 500], restar: [50, 100, 200, 500], porcentaje: [5, 10, 20, 30] };

function nuevoDia(d: Dia, g: Grupo): Cambio {
  const v = parseInt(g.valor.replace(/\D/g, ""), 10);
  let asignado = d.asignado;
  if (!Number.isNaN(v)) {
    if (g.modo === "fijar") asignado = v;
    else if (g.modo === "sumar") asignado = d.asignado + v;
    else if (g.modo === "restar") asignado = Math.max(0, d.asignado - v);
    else asignado = Math.round((d.asignado * (100 + v)) / 100);
  }
  const activo = g.estado === "activar" ? true : g.estado === "cerrar" ? false : d.activo;
  return { asignado, activo };
}

export function EditorGrupo({
  dias,
  elegidos,
  grupo,
  setGrupo,
  onCerrar,
  onSoltar,
  onAplicar,
}: {
  dias: Dia[];
  elegidos: number[];
  grupo: Grupo;
  setGrupo: (g: Grupo) => void;
  onCerrar: () => void;
  /** Suelta los días sin cambiar nada */
  onSoltar: () => void;
  onAplicar: (cambios: [number, Cambio][], alAvanzar: (k: number) => void) => Promise<void>;
}) {
  const [avance, setAvance] = useState<number | null>(null);
  const uno = elegidos.length === 1 ? dias[elegidos[0]] : null;
  const valor = uno && grupo.modo === "fijar" && grupo.valor === "" ? String(uno.asignado) : grupo.valor;
  const g = { ...grupo, valor };
  const maximo = uno ? Math.max(Math.ceil((uno.asignado * 1.8) / 100) * 100, 500) : 0;

  const filas = useMemo(() => elegidos.map((i) => [i, dias[i], nuevoDia(dias[i], g)] as const), [elegidos, dias, g.modo, g.valor, g.estado]); // eslint-disable-line react-hooks/exhaustive-deps
  const cambios = filas.filter(([, d, n]) => n.asignado !== d.asignado || n.activo !== d.activo).map(([i, , n]) => [i, n] as [number, Cambio]);
  const max = Math.max(...filas.map(([, d, n]) => Math.max(d.asignado, n.asignado)), 1);

  // Los que quedan activos: así se ve el efecto antes de aplicar
  const activos = filas.filter(([, , n]) => n.activo);
  const ocupado = activos.reduce((t, [, d]) => t + d.ocupado, 0);
  const asignado = activos.reduce((t, [, , n]) => t + n.asignado, 0);

  const cambiar = (parcial: Partial<Grupo>) => setGrupo({ ...g, ...parcial });
  const paso = (signo: number) => cambiar({ valor: String(Math.max(0, (parseInt(valor, 10) || 0) + (grupo.modo === "porcentaje" ? 5 : 10) * signo)) });

  return (
    <>
      <div className="cap-panel-cab">
        <div>
          <h3>{uno ? fechaDia(uno.fecha) : `${elegidos.length} días elegidos`}</h3>
          <p>{uno ? "Marca más días para cambiarlos juntos." : `Del ${fechaCorta(dias[elegidos[0]].fecha)} al ${fechaCorta(dias[elegidos.at(-1)!].fecha)}`}</p>
        </div>
        <button className="btn icono fantasma chico" onClick={onCerrar} aria-label="Cerrar">
          <Icono nombre="cerrar" />
        </button>
      </div>
      <div className="cap-panel-cuerpo">
        <Medidor ocupado={ocupado} asignado={asignado} pie="entre todos" etiqueta="Quedan con" />
        <div>
          <h4>Capacidad asignada</h4>
          <Segmento
            ancho
            etiqueta="Cómo cambiar la capacidad"
            valor={grupo.modo}
            onCambio={(modo) => setGrupo({ ...grupo, modo, valor: "" })}
            opciones={[
              { valor: "fijar", texto: "Fijar en" },
              { valor: "sumar", texto: "Sumar" },
              { valor: "restar", texto: "Restar" },
              { valor: "porcentaje", texto: "%" },
            ]}
          />
          <div className="stepper" style={{ marginTop: 10 }}>
            <button className="btn icono secundario" onClick={() => paso(-1)} aria-label="Menos">
              −
            </button>
            <input inputMode="numeric" value={valor} placeholder={grupo.modo === "fijar" ? "Sin cambio" : "0"} aria-label="Valor" onChange={(e) => cambiar({ valor: e.target.value })} />
            <button className="btn icono secundario" onClick={() => paso(1)} aria-label="Más">
              +
            </button>
          </div>
          <div className="rapidos cap-saltos">
            {RAPIDOS[grupo.modo].map((v) => (
              <button key={v} type="button" onClick={() => cambiar({ valor: String(v) })}>
                {grupo.modo === "porcentaje" ? `+${v}%` : grupo.modo === "sumar" ? `+${nf(v)}` : grupo.modo === "restar" ? `−${nf(v)}` : nf(v)}
              </button>
            ))}
          </div>
          {uno && grupo.modo === "fijar" && (
            <div className="deslizador">
              <input
                type="range"
                min={0}
                max={maximo}
                step={10}
                value={Math.min(parseInt(valor, 10) || 0, maximo)}
                aria-label="Capacidad"
                style={{ ["--v" as string]: `${(Math.min(parseInt(valor, 10) || 0, maximo) / maximo) * 100}%` }}
                onChange={(e) => cambiar({ valor: e.target.value })}
              />
              <span className="ocupado" style={{ left: `calc(${(uno.ocupado / maximo) * 100}% - 1px)` }}>
                <span>Ocupado {nf(uno.ocupado)}</span>
              </span>
            </div>
          )}
        </div>
        <div>
          <h4>Estado</h4>
          <Segmento
            ancho
            etiqueta="Estado de los días"
            valor={grupo.estado}
            onCambio={(estado) => cambiar({ estado })}
            opciones={[
              { valor: "igual", texto: "Sin cambio" },
              { valor: "activar", texto: "Activar" },
              { valor: "cerrar", texto: "Cerrar" },
            ]}
          />
        </div>
        <div>
          <h4>Cómo quedan</h4>
          <div className="previa">
            {filas.slice(0, 8).map(([i, d, n]) => {
              const aviso = n.activo && n.asignado < d.ocupado;
              const cambia = n.asignado !== d.asignado || n.activo !== d.activo;
              return (
                <div key={i} className={`previa-fila${aviso ? " aviso" : ""}`}>
                  <span>{fechaCorta(d.fecha)}</span>
                  <span className="barras">
                    <i className="antes" style={{ width: `${(d.asignado / max) * 100}%` }} />
                    <i className={`despues${aviso ? " lleno" : ""}`} style={{ width: `${(n.asignado / max) * 100}%` }} />
                  </span>
                  <span className="cifras">
                    {cambia ? (
                      <>
                        <s>{nf(d.asignado)}</s>
                        <b>{nf(n.asignado)}</b>
                        {n.activo !== d.activo ? (n.activo ? " activo" : " cerrado") : ""}
                      </>
                    ) : (
                      <span className="tenue">{nf(d.asignado)} sin cambio</span>
                    )}
                  </span>
                </div>
              );
            })}
            {filas.length > 8 && (
              <div className="tenue" style={{ fontSize: 12, padding: "4px 8px" }}>
                y {filas.length - 8} días más
              </div>
            )}
          </div>
        </div>
      </div>
      {avance !== null && (
        <div className="progreso-aplicar">
          <i style={{ width: `${(avance / Math.max(cambios.length, 1)) * 100}%` }} />
        </div>
      )}
      <div className="cap-panel-pie">
        <button className="btn fantasma" onClick={onSoltar}>
          Descartar
        </button>
        <button
          className="btn primario"
          style={{ flex: 1 }}
          disabled={!cambios.length || avance !== null}
          onClick={async () => {
            await onAplicar(cambios, setAvance);
            setAvance(null);
          }}
        >
          {avance !== null
            ? `Guardando ${Math.min(avance + 1, cambios.length)} de ${cambios.length}…`
            : cambios.length
              ? `Aplicar a ${cambios.length} ${cambios.length === 1 ? "día" : "días"}`
              : "Sin cambios que aplicar"}
        </button>
      </div>
    </>
  );
}
