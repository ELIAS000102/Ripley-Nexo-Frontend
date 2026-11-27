"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Flotante, navegarConFlechas, useFlotante } from "../flotante";
import { Contador, Desplegable, Interruptor, Segmento } from "../controles";
import { Icono } from "../icono";
import { useNotificar } from "../notas";
import { fechaCorta, fechaDia, hoy, mayuscula, nf, nivelUso, semanaIso } from "@/lib/formato";
import { pctDe, type Cambio, type Dia } from "./tipos";

/*
 * La lista de días. Cada fila se lee de un vistazo y se edita en paneles
 * flotantes: el chip de estado abre un menú para activar o cerrar el día, el
 * asignado abre un panel con deslizador y vista previa, y «⋯» reúne el resto.
 * Con las casillas se eligen varios días y se editan juntos desde la barra de
 * abajo; se escriben uno por uno y cada fila se actualiza en cascada.
 */

interface Props {
  dias: Dia[];
  unidad: string;
  titulo: string;
  /** Escribe un día en Ripley; true si se guardó */
  aplicar: (i: number, cambio: Cambio) => Promise<boolean>;
}

type Modo = "fijar" | "sumar" | "restar" | "porcentaje";
type EstadoGrupo = "igual" | "activar" | "cerrar";

export function TablaDias({ dias, unidad, titulo, aplicar }: Props) {
  const notificar = useNotificar();
  const [elegidos, setElegidos] = useState<Set<number>>(new Set());
  const ancla = useRef<number | null>(null);
  const [pagina, setPagina] = useState(1);
  const [porPagina, setPorPagina] = useState(14);
  const editorGrupo = useFlotante();
  const [grupo, setGrupo] = useState<{ modo: Modo; valor: string; estado: EstadoGrupo }>({ modo: "fijar", valor: "", estado: "igual" });

  const total = Math.max(1, Math.ceil(dias.length / porPagina));
  const desde = (pagina - 1) * porPagina;
  const visibles = dias.slice(desde, desde + porPagina).map((d, k) => [d, desde + k] as const);

  // Esc suelta la selección (si no hay un panel abierto: ese se cierra primero)
  useEffect(() => {
    if (!elegidos.size) return;
    const alTeclado = (e: KeyboardEvent) => {
      if (e.key === "Escape") soltar();
    };
    document.addEventListener("keydown", alTeclado);
    return () => document.removeEventListener("keydown", alTeclado);
  }, [elegidos.size]); // eslint-disable-line react-hooks/exhaustive-deps

  const soltar = () => {
    setElegidos(new Set());
    editorGrupo.cerrar();
    setGrupo({ modo: "fijar", valor: "", estado: "igual" });
  };

  const alternarDia = (i: number, rango: boolean) => {
    setElegidos((s) => {
      const n = new Set(s);
      if (rango && ancla.current !== null) {
        const [a, z] = [Math.min(ancla.current, i), Math.max(ancla.current, i)];
        for (let k = a; k <= z; k++) n.add(k);
      } else if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });
    ancla.current = i;
  };

  const enPagina = visibles.map(([, i]) => i);
  const marcadosEnPagina = enPagina.filter((i) => elegidos.has(i)).length;
  const casillaTodas = marcadosEnPagina === 0 ? "false" : marcadosEnPagina === enPagina.length ? "true" : "mixed";

  const aplicarVarios = async (cambios: [number, Cambio][], alAvanzar?: (k: number) => void) => {
    let fallos = 0;
    for (const [k, [i, c]] of cambios.entries()) {
      alAvanzar?.(k);
      if (!(await aplicar(i, c))) fallos++;
    }
    alAvanzar?.(cambios.length);
    return fallos;
  };

  const resumenDias = (indices: number[]) => `${indices.map((i) => fechaCorta(dias[i].fecha)).slice(0, 5).join(", ")}${indices.length > 5 ? "…" : ""}`;

  const estadoGrupo = async (activo: boolean) => {
    const cambios = [...elegidos]
      .sort((a, b) => a - b)
      .filter((i) => dias[i].activo !== activo)
      .map((i) => [i, { asignado: dias[i].asignado, activo }] as [number, Cambio]);
    if (!cambios.length) return notificar(activo ? "Ya estaban activos" : "Ya estaban cerrados", "No hubo nada que cambiar.", "primario");
    const fallos = await aplicarVarios(cambios);
    const hechos = cambios.length - fallos;
    if (hechos) notificar(`${hechos} ${hechos === 1 ? "día" : "días"} ${activo ? "activados" : "cerrados"}`, `${titulo}: ${resumenDias(cambios.map(([i]) => i))}.`, activo ? "bien" : "alerta");
    soltar();
  };

  const usarCupo = (i: number) => {
    const d = dias[i];
    const n = new Set(elegidos);
    dias.forEach((x, k) => x.fecha.getDay() === d.fecha.getDay() && x.fecha >= d.fecha && n.add(k));
    setElegidos(n);
    setGrupo({ modo: "fijar", valor: String(d.asignado), estado: "igual" });
    setTimeout(editorGrupo.abrir, 60);
  };

  return (
    <div className="lista-dias">
      <div className="sin-desplazar">
        <table className="dias">
          <thead>
            <tr>
              <th className="col-check">
                <button
                  className="casilla"
                  role="checkbox"
                  aria-checked={casillaTodas}
                  aria-label="Elegir todos los días de la página"
                  onClick={() => {
                    const todas = enPagina.every((i) => elegidos.has(i));
                    const n = new Set(elegidos);
                    enPagina.forEach((i) => (todas ? n.delete(i) : n.add(i)));
                    setElegidos(n);
                  }}
                />
              </th>
              <th>Fecha</th>
              <th>Estado</th>
              <th className="der">Asignado</th>
              <th className="der">Ocupado</th>
              <th className="der">Disponible</th>
              <th>Uso</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {visibles.map(([d, i], k) => (
              <FilaDia
                key={d.clave}
                d={d}
                i={i}
                orden={k}
                elegida={elegidos.has(i)}
                unidad={unidad}
                titulo={titulo}
                onElegir={(rango) => alternarDia(i, rango)}
                onGuardar={(c) => aplicar(i, c)}
                onUsarCupo={() => usarCupo(i)}
              />
            ))}
          </tbody>
        </table>
      </div>
      <div className="paginas">
        <label htmlFor="por-pagina">Filas</label>
        <Desplegable
          id="por-pagina"
          mini
          valor={String(porPagina)}
          ancho={90}
          onCambio={(v) => {
            setPorPagina(+v);
            setPagina(1);
          }}
          opciones={[7, 14, 28, 42].map((n) => ({ valor: String(n), texto: String(n) }))}
        />
        <span>
          {dias.length ? desde + 1 : 0} a {Math.min(desde + porPagina, dias.length)} de {dias.length} días
        </span>
        <span className="espacio" />
        <Paginacion pagina={pagina} total={total} onIr={setPagina} />
      </div>

      {typeof document !== "undefined" &&
        createPortal(
          <div className={`barra-grupo${elegidos.size ? "" : " cerrado"}`} role="region" aria-label="Días elegidos">
            <span className="bg-cuenta">
              <b>{elegidos.size}</b> {elegidos.size === 1 ? "día elegido" : "días elegidos"}
            </span>
            <button className="btn chico" ref={editorGrupo.ancla} onClick={editorGrupo.alternar} aria-haspopup="dialog">
              <Icono nombre="lapiz" />
              Editar capacidad
            </button>
            <button className="btn chico" onClick={() => estadoGrupo(true)}>
              <Icono nombre="activo" />
              Activar
            </button>
            <button className="btn chico" onClick={() => estadoGrupo(false)}>
              <Icono nombre="candado" />
              Cerrar
            </button>
            <button className="btn icono chico" aria-label="Soltar la selección" onClick={soltar}>
              <Icono nombre="cerrar" />
            </button>
          </div>,
          document.body,
        )}
      <Flotante abierto={editorGrupo.abierto && elegidos.size > 0} onCerrar={editorGrupo.cerrar} ancla={editorGrupo.ancla} clase="panel-grupo editor" alinear="centro" ancho={380} lado="arriba">
        <EditorGrupo
          dias={dias}
          elegidos={[...elegidos].sort((a, b) => a - b)}
          grupo={grupo}
          setGrupo={setGrupo}
          onSoltar={soltar}
          onAplicar={async (cambios, alAvanzar) => {
            const fallos = await aplicarVarios(cambios, alAvanzar);
            const hechos = cambios.length - fallos;
            if (hechos) notificar(`${hechos} ${hechos === 1 ? "día guardado" : "días guardados"} en Ripley`, `${titulo}: ${resumenDias(cambios.map(([i]) => i))}.`);
            soltar();
          }}
        />
      </Flotante>
    </div>
  );
}

export function Paginacion({ pagina, total, onIr }: { pagina: number; total: number; onIr: (p: number) => void }) {
  const nums = [...new Set([1, total, pagina - 1, pagina, pagina + 1])].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const botones: React.ReactNode[] = [];
  let previo = 0;
  for (const n of nums) {
    if (n - previo > 1)
      botones.push(
        <button key={`h${n}`} className="pag" disabled>
          …
        </button>,
      );
    botones.push(
      <button key={n} className="pag" aria-current={n === pagina ? "true" : undefined} onClick={() => onIr(n)}>
        {n}
      </button>,
    );
    previo = n;
  }
  return (
    <div style={{ display: "flex", gap: 2 }}>
      <button className="pag" disabled={pagina <= 1} onClick={() => onIr(pagina - 1)} aria-label="Página anterior">
        ‹
      </button>
      {botones}
      <button className="pag" disabled={pagina >= total} onClick={() => onIr(pagina + 1)} aria-label="Página siguiente">
        ›
      </button>
    </div>
  );
}

/* ───────── Una fila ───────── */
function FilaDia({
  d,
  i,
  orden,
  elegida,
  unidad,
  titulo,
  onElegir,
  onGuardar,
  onUsarCupo,
}: {
  d: Dia;
  i: number;
  orden: number;
  elegida: boolean;
  unidad: string;
  titulo: string;
  onElegir: (rango: boolean) => void;
  onGuardar: (c: Cambio) => Promise<boolean>;
  onUsarCupo: () => void;
}) {
  const notificar = useNotificar();
  const editor = useFlotante();
  const menuEstado = useFlotante();
  const menuAcciones = useFlotante();
  const [guardandoEstado, setGuardandoEstado] = useState(false);
  // Tras guardar, la fila destella (el asignado cuenta hasta su valor nuevo con <Contador>)
  const [destello, setDestello] = useState(false);
  useEffect(() => {
    if (!destello) return;
    const t = setTimeout(() => setDestello(false), 1200);
    return () => clearTimeout(t);
  }, [destello]);
  const pct = pctDe(d);
  const disp = d.asignado - d.ocupado;
  const esHoy = +d.fecha === +hoy();
  const mes = d.fecha.toLocaleDateString("es-PE", { month: "short" }).replace(".", "");
  const nombreDia = d.fecha.toLocaleDateString("es-PE", { weekday: "long" });

  const guardar = async (c: Cambio) => {
    const ok = await onGuardar(c);
    if (ok) setDestello(true);
    return ok;
  };

  const cambiarEstado = async (activo: boolean) => {
    menuEstado.cerrar();
    setGuardandoEstado(true);
    const ok = await guardar({ asignado: d.asignado, activo });
    setGuardandoEstado(false);
    if (ok) notificar(activo ? "Día activado" : "Día cerrado", `${titulo}, ${fechaCorta(d.fecha)}.`, activo ? "bien" : "alerta");
  };

  return (
    <tr className={`${d.activo ? "" : "inactiva"} ${elegida ? "elegida" : ""} ${destello ? "destello" : ""}`} style={{ animationDelay: destello ? undefined : `${orden * 18}ms` }}>
      <td className="col-check">
        <button className="casilla" role="checkbox" aria-checked={elegida} aria-label={`Elegir el día ${d.fecha.getDate()}`} onClick={(e) => onElegir(e.shiftKey)} />
      </td>
      <td>
        <div className="fecha-ins">
          <span className={`fecha-cuadro${esHoy ? " hoy" : ""}`}>
            <small>{mes}</small>
            <b>{d.fecha.getDate()}</b>
          </span>
          <span className="fecha-txt">
            <b>{mayuscula(nombreDia)}</b>
            <small>{esHoy ? "Hoy" : `Semana ${semanaIso(d.fecha)}`}</small>
          </span>
        </div>
      </td>
      <td>
        <button
          ref={menuEstado.ancla}
          className={`chip-estado ${guardandoEstado ? "guardando" : d.activo ? "si" : "no"}`}
          aria-haspopup="menu"
          aria-expanded="false"
          disabled={guardandoEstado}
          onClick={menuEstado.alternar}
        >
          {guardandoEstado ? (
            <>
              <span className="giro-chico" />
              Guardando
            </>
          ) : d.activo ? (
            <>
              <i />
              Activo
              <Icono nombre="abajo" />
            </>
          ) : (
            <>
              <Icono nombre="candado" />
              Inactivo
              <Icono nombre="abajo" />
            </>
          )}
        </button>
        <Flotante abierto={menuEstado.abierto} onCerrar={menuEstado.cerrar} ancla={menuEstado.ancla} clase="panel-menu" ancho={260}>
          <MenuItems>
            <button role="menuitem" className="item" disabled={d.activo} onClick={() => cambiarEstado(true)}>
              <Icono nombre="activo" />
              <span>
                <b>Activar día</b>
                <small>Acepta pedidos hasta su capacidad</small>
              </span>
            </button>
            <button role="menuitem" className="item" disabled={!d.activo} onClick={() => cambiarEstado(false)}>
              <Icono nombre="candado" />
              <span>
                <b>Cerrar día</b>
                <small>No acepta pedidos nuevos</small>
              </span>
            </button>
          </MenuItems>
        </Flotante>
      </td>
      <td className="der">
        <button ref={editor.ancla} className="valor-editable" aria-haspopup="dialog" aria-expanded="false" aria-label={`Editar la capacidad asignada, ahora ${nf(d.asignado)}`} onClick={editor.alternar}>
          <span className="v">
            <Contador valor={d.asignado} formato={nf} />
          </span>
          <Icono nombre="lapiz" />
        </button>
        <Flotante abierto={editor.abierto} onCerrar={editor.cerrar} ancla={editor.ancla} clase="panel-dia" alinear="fin" ancho={340}>
          <EditorDia
            d={d}
            unidad={unidad}
            onCerrar={editor.cerrar}
            onGuardar={async (c) => {
              const ok = await guardar(c);
              if (ok) {
                editor.cerrar();
                notificar("Día guardado en Ripley", `${titulo}, ${fechaCorta(d.fecha)}: ${nf(c.asignado)} asignado${c.activo ? "" : ", inactivo"}.`);
              }
            }}
          />
        </Flotante>
      </td>
      <td className="der">{nf(d.ocupado)}</td>
      <td className="der">
        <span className={`disp${disp < 0 ? " neg" : ""}`}>{nf(disp)}</span>
      </td>
      <td>
        <div className="uso">
          <div className="pista">
            <i className={nivelUso(pct)} style={{ width: `${d.activo ? Math.min(pct, 100) : 0}%` }} />
          </div>
          <span className="pct">{d.activo ? `${pct}%` : "—"}</span>
        </div>
      </td>
      <td className="acc">
        <button ref={menuAcciones.ancla} className="btn icono fantasma chico mas-acciones" aria-label="Más acciones del día" aria-haspopup="menu" aria-expanded="false" onClick={menuAcciones.alternar}>
          <Icono nombre="puntos" />
        </button>
        <Flotante abierto={menuAcciones.abierto} onCerrar={menuAcciones.cerrar} ancla={menuAcciones.ancla} clase="panel-menu" alinear="fin" ancho={290}>
          <MenuItems>
            <button
              role="menuitem"
              className="item"
              onClick={() => {
                menuAcciones.cerrar();
                setTimeout(editor.abrir, 10);
              }}
            >
              <Icono nombre="lapiz" />
              <span>
                <b>Editar capacidad</b>
              </span>
            </button>
            <button
              role="menuitem"
              className="item"
              onClick={() => {
                menuAcciones.cerrar();
                setTimeout(menuEstado.abrir, 10);
              }}
            >
              <Icono nombre={d.activo ? "candado" : "activo"} />
              <span>
                <b>{d.activo ? "Cerrar día" : "Activar día"}</b>
              </span>
            </button>
            <span className="separador" />
            <button
              role="menuitem"
              className="item"
              onClick={() => {
                menuAcciones.cerrar();
                onElegir(false);
              }}
            >
              <Icono nombre="grupo" />
              <span>
                <b>{elegida ? "Quitar del grupo" : "Añadir al grupo"}</b>
                <small>Para editar varios días juntos</small>
              </span>
            </button>
            <button
              role="menuitem"
              className="item"
              onClick={() => {
                menuAcciones.cerrar();
                onUsarCupo();
              }}
            >
              <Icono nombre="copiar" />
              <span>
                <b>Usar este cupo los {/s$/.test(nombreDia) ? nombreDia : `${nombreDia}s`}</b>
                <small>Elige todos y abre el editor con {nf(d.asignado)}</small>
              </span>
            </button>
          </MenuItems>
        </Flotante>
      </td>
    </tr>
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

/* ───────── Panel flotante para editar un día ───────── */
function EditorDia({ d, unidad, onCerrar, onGuardar }: { d: Dia; unidad: string; onCerrar: () => void; onGuardar: (c: Cambio) => Promise<void> }) {
  const [texto, setTexto] = useState(String(d.asignado));
  const [activo, setActivo] = useState(d.activo);
  const [guardando, setGuardando] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const maximo = Math.max(Math.ceil((d.asignado * 1.8) / 100) * 100, 500);
  const valor = Math.max(0, parseInt(texto.replace(/\D/g, ""), 10) || 0);
  const p = valor ? Math.round((d.ocupado / valor) * 100) : 100;
  const cambia = valor !== d.asignado || activo !== d.activo;

  useEffect(() => {
    const t = setTimeout(() => {
      input.current?.focus();
      input.current?.select();
    }, 60);
    return () => clearTimeout(t);
  }, []);

  const fijar = (v: number) => setTexto(String(Math.max(0, v)));
  const guardar = async () => {
    if (!cambia || guardando) return;
    setGuardando(true);
    await onGuardar({ asignado: valor, activo });
    setGuardando(false);
  };

  return (
    <>
      <div className="pf-cab">
        <div>
          <b>{fechaDia(d.fecha)}</b>
          <small>
            Ocupado {nf(d.ocupado)} de {nf(d.asignado)} {unidad}
          </small>
        </div>
        <button className="btn icono fantasma chico" onClick={onCerrar} aria-label="Cerrar">
          <Icono nombre="cerrar" />
        </button>
      </div>
      <div className="pf-cuerpo">
        <label className="pf-etq" htmlFor="pf-valor">
          Capacidad asignada
        </label>
        <div className="stepper">
          <button className="btn icono secundario" onClick={() => fijar(valor - 10)} aria-label="Restar 10">
            −
          </button>
          <input ref={input} id="pf-valor" inputMode="numeric" value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => e.key === "Enter" && guardar()} />
          <button className="btn icono secundario" onClick={() => fijar(valor + 10)} aria-label="Sumar 10">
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
            onChange={(e) => setTexto(e.target.value)}
          />
          <span className="ocupado" style={{ left: `calc(${(d.ocupado / maximo) * 100}% - 1px)` }}>
            <span>Ocupado {nf(d.ocupado)}</span>
          </span>
        </div>
        <div className="rapidos">
          {[-100, -50, 50, 100].map((v) => (
            <button key={v} type="button" onClick={() => fijar(valor + v)}>
              {v > 0 ? "+" : "−"}
              {Math.abs(v)}
            </button>
          ))}
          <button type="button" onClick={() => fijar(d.ocupado)}>
            Igual a lo ocupado
          </button>
        </div>
        <div className="pf-resultado">
          <div>
            <span>Disponible</span>
            <b className={valor - d.ocupado < 0 ? "neg" : ""}>{nf(valor - d.ocupado)}</b>
          </div>
          <div>
            <span>Uso</span>
            <b>{activo ? `${p}%` : "Inactivo"}</b>
          </div>
          <div className="pf-barra">
            <i className={nivelUso(p)} style={{ width: `${activo ? Math.min(p, 100) : 0}%` }} />
          </div>
        </div>
        {activo && valor < d.ocupado && (
          <div className="pf-aviso">
            <Icono nombre="info" estilo={{ width: 15, height: 15 }} />
            Queda por debajo de lo ocupado: el día pasará a lleno.
          </div>
        )}
        <div className="pf-fila">
          <div>
            <b>Día activo</b>
            <small>Apagado, no acepta pedidos.</small>
          </div>
          <Interruptor activo={activo} onCambio={setActivo} etiqueta="Día activo" />
        </div>
      </div>
      <div className="pf-pie">
        <button className="btn fantasma" onClick={onCerrar}>
          Cancelar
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

/* ───────── El editor de varios días (sobre la barra de abajo) ───────── */
const RAPIDOS: Record<Modo, number[]> = { fijar: [800, 1000, 1200, 1400], sumar: [50, 100, 200, 500], restar: [50, 100, 200, 500], porcentaje: [5, 10, 20, 30] };

function nuevoDia(d: Dia, g: { modo: Modo; valor: string; estado: EstadoGrupo }): Cambio {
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

function EditorGrupo({
  dias,
  elegidos,
  grupo,
  setGrupo,
  onSoltar,
  onAplicar,
}: {
  dias: Dia[];
  elegidos: number[];
  grupo: { modo: Modo; valor: string; estado: EstadoGrupo };
  setGrupo: (g: { modo: Modo; valor: string; estado: EstadoGrupo }) => void;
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

  const cambiar = (parcial: Partial<typeof grupo>) => setGrupo({ ...g, ...parcial });
  const paso = (signo: number) => cambiar({ valor: String(Math.max(0, (parseInt(valor, 10) || 0) + (grupo.modo === "porcentaje" ? 5 : 10) * signo)) });

  return (
    <>
      <div className="editor-cab">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <h3>{uno ? fechaDia(uno.fecha) : `${elegidos.length} días elegidos`}</h3>
          <button className="btn fantasma chico" onClick={onSoltar}>
            <Icono nombre="cerrar" estilo={{ width: 14, height: 14 }} />
            Soltar
          </button>
        </div>
        {uno ? (
          <div className="apagado" style={{ fontSize: 12.5, marginTop: 2 }}>
            {uno.activo ? `${nf(uno.ocupado)} ocupado de ${nf(uno.asignado)} (${pctDe(uno)}%)` : "Día inactivo"}
          </div>
        ) : (
          <div className="chips-dias">
            {elegidos.map((i) => (
              <span key={i}>{fechaCorta(dias[i].fecha)}</span>
            ))}
          </div>
        )}
      </div>
      <div className="editor-cuerpo">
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
          <div className="rapidos">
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
      <div className="editor-pie">
        <button className="btn fantasma" onClick={onSoltar}>
          Descartar
        </button>
        <button
          className="btn primario"
          style={{ flex: 1 }}
          disabled={!cambios.length || avance !== null}
          onClick={async () => {
            setAvance(0);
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
