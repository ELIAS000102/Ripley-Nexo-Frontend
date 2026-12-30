"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Contador } from "../controles";
import { Icono } from "../icono";
import { useNotificar } from "../notas";
import { usePreguntar } from "../preguntar";
import { fechaCorta, fechaDia, hoy, mayuscula, MESES, nf, nivelUso } from "@/lib/formato";
import { EditorDia, EditorGrupo, GRUPO_VACIO, ResumenAgenda, type Grupo } from "./panel-dias";
import { pctDe, type Borrador, type Cambio, type DatoResumen, type Dia } from "./tipos";

/*
 * Los días de una agenda: arriba, una tira con todos de un vistazo; debajo, la
 * lista; a la derecha, el panel del día elegido. Con las casillas se eligen
 * varios y el panel los cambia juntos. Se escriben en Ripley uno por uno y cada
 * fila se actualiza en cuanto se guarda.
 */

interface Props {
  dias: Dia[];
  titulo: string;
  /** Qué agenda es: va bajo el día elegido */
  agenda: ReactNode;
  /** La línea de datos de la agenda, sobre la tira */
  datos: ReactNode;
  semanas: DatoResumen[];
  /** Escribe un día en Ripley; true si se guardó */
  aplicar: (i: number, cambio: Cambio) => Promise<boolean>;
}

/** Igual que en estilos/capacidad.css: desde aquí el panel se abre encima de la lista */
const ANGOSTA = "(max-width: 1200px)";
const plural = (n: number) => `${n} ${n === 1 ? "día" : "días"}`;

export function AgendaDias({ dias, titulo, agenda, datos, semanas, aplicar }: Props) {
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  // El día abierto; «foco» sube cuando se pide escribir su capacidad
  const [dia, setDia] = useState<{ i: number; foco: number } | null>(null);
  const [borradores, setBorradores] = useState<ReadonlyMap<number, Borrador>>(new Map());
  const [elegidos, setElegidos] = useState<ReadonlySet<number>>(new Set());
  const [grupo, setGrupo] = useState<Grupo>(GRUPO_VACIO);
  // En pantallas angostas el grupo se edita al pedirlo en la barra de abajo
  const [verGrupo, setVerGrupo] = useState(false);
  const ancla = useRef<number | null>(null);
  const filas = useRef<HTMLTableSectionElement>(null);

  const lista = [...elegidos].sort((a, b) => a - b);
  const hayGrupo = lista.length > 0;

  const soltar = () => {
    setElegidos(new Set());
    setGrupo(GRUPO_VACIO);
    setVerGrupo(false);
    ancla.current = null;
  };
  const cerrarPanel = () => {
    if (!hayGrupo) setDia(null);
    else if (matchMedia(ANGOSTA).matches) setVerGrupo(false);
    else soltar();
  };

  // Esc cierra el día o suelta el grupo (un menú o una pregunta abiertos van primero)
  useEffect(() => {
    if (!hayGrupo && !dia) return;
    const alTeclado = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape" || document.querySelector(".pregunta-velo")) return;
      setDia(null);
      setElegidos(new Set());
      setGrupo(GRUPO_VACIO);
      setVerGrupo(false);
    };
    document.addEventListener("keydown", alTeclado);
    return () => document.removeEventListener("keydown", alTeclado);
  }, [hayGrupo, dia]);

  const marcar = (i: number, rango: boolean) => {
    const desde = ancla.current;
    setElegidos((s) => {
      const n = new Set(s);
      if (rango && desde !== null) for (let k = Math.min(desde, i); k <= Math.max(desde, i); k++) n.add(k);
      else if (!n.delete(i)) n.add(i);
      return n;
    });
    ancla.current = i;
    setDia(null);
  };

  /** Con un grupo empezado, pulsar un día lo suma o lo quita; si no, lo abre */
  const abrir = (i: number, escribir = false) => {
    if (hayGrupo) return marcar(i, false);
    setDia((d) => ({ i, foco: escribir ? (d?.foco ?? 0) + 1 : 0 }));
  };

  const ponerBorrador = (i: number, b: Borrador | null) =>
    setBorradores((m) => {
      const n = new Map(m);
      if (b) n.set(i, b);
      else n.delete(i);
      return n;
    });

  const guardarDia = async (i: number, c: Cambio) => {
    const ok = await aplicar(i, c);
    if (ok) {
      ponerBorrador(i, null);
      notificar("Día guardado en Ripley", `${titulo}, ${fechaCorta(dias[i].fecha)}: ${nf(c.asignado)} asignado${c.activo ? "" : ", cerrado"}.`);
    }
    return ok;
  };

  const aplicarVarios = async (cambios: [number, Cambio][], alAvanzar?: (k: number) => void) => {
    const cierran = cambios.filter(([i, c]) => dias[i].activo && !c.activo).length;
    if (cierran > 1 && !(await preguntar(`¿Cerrar ${plural(cierran)}?`, ["No aceptarán pedidos nuevos hasta que los actives."], { si: `Cerrar ${plural(cierran)}`, peligro: true }))) return;
    let hechos = 0;
    for (const [k, [i, c]] of cambios.entries()) {
      alAvanzar?.(k);
      if (await aplicar(i, c)) {
        hechos++;
        ponerBorrador(i, null);
      }
    }
    alAvanzar?.(cambios.length);
    if (hechos) {
      const cuales = cambios.map(([i]) => fechaCorta(dias[i].fecha));
      notificar(`${plural(hechos)} ${hechos === 1 ? "guardado" : "guardados"} en Ripley`, `${titulo}: ${cuales.slice(0, 5).join(", ")}${cuales.length > 5 ? "…" : ""}.`);
    }
    soltar();
  };

  const estadoGrupo = (activo: boolean) => {
    const cambios = lista.filter((i) => dias[i].activo !== activo).map((i) => [i, { asignado: dias[i].asignado, activo }] as [number, Cambio]);
    if (!cambios.length) return notificar(activo ? "Ya estaban activos" : "Ya estaban cerrados", "No hubo nada que cambiar.", "primario");
    return aplicarVarios(cambios);
  };

  const usarCupo = (i: number) => {
    const d = dias[i];
    setElegidos(new Set(dias.flatMap((x, k) => (x.fecha.getDay() === d.fecha.getDay() && x.fecha >= d.fecha ? [k] : []))));
    setGrupo({ ...GRUPO_VACIO, valor: String(d.asignado) });
    setVerGrupo(true);
    setDia(null);
  };

  const todas = lista.length === dias.length;
  const resaltado = (i: number) => (hayGrupo ? elegidos.has(i) : dia?.i === i);

  /** Desde la tira o el resumen: además, la lista baja hasta ese día */
  const irA = (i: number) => {
    abrir(i);
    const suave = !matchMedia("(prefers-reduced-motion: reduce)").matches && document.documentElement.dataset.efectos !== "ligeros";
    filas.current?.rows[i]?.scrollIntoView({ block: "nearest", behavior: suave ? "smooth" : "auto" });
  };
  const resumen = <ResumenAgenda dias={dias} semanas={semanas} onVer={irA} />;

  return (
    <div className="cap">
      {/* En pantallas angostas el resumen queda siempre arriba y el panel se abre encima */}
      <section className="bloque cap-resumen" aria-label="Resumen de la agenda">
        {resumen}
      </section>
      <section className="bloque cap-lista" aria-label="Días de la agenda">
        {datos}
        <Tira dias={dias} resaltado={resaltado} onAbrir={irA} />
        <table className="cap-tabla">
          <thead>
            <tr>
              <th className="cap-check">
                <button className="casilla" role="checkbox" aria-checked={hayGrupo ? (todas ? "true" : "mixed") : "false"} aria-label="Elegir todos los días" onClick={() => (todas ? soltar() : (setElegidos(new Set(dias.keys())), setDia(null)))} />
              </th>
              <th>Día</th>
              <th className="der">Asignado</th>
              <th className="der cap-ocupado">Ocupado</th>
              <th className="der">Libre</th>
              <th className="cap-uso">Uso</th>
            </tr>
          </thead>
          <tbody ref={filas}>
            {dias.map((d, i) => (
              <FilaDia
                key={d.clave}
                d={d}
                orden={i}
                marcada={elegidos.has(i)}
                resaltada={resaltado(i)}
                sinGuardar={borradores.has(i)}
                onMarcar={(rango) => marcar(i, rango)}
                onAbrir={(escribir) => abrir(i, escribir)}
              />
            ))}
          </tbody>
        </table>
      </section>

      <aside className={`bloque cap-panel${hayGrupo ? (verGrupo ? " abierto" : " esperando") : dia ? " abierto" : " reposo"}`} aria-label={hayGrupo ? "Días elegidos" : dia ? "Día elegido" : "Resumen de la agenda"}>
        {hayGrupo ? (
          <EditorGrupo dias={dias} elegidos={lista} grupo={grupo} setGrupo={setGrupo} onCerrar={cerrarPanel} onSoltar={soltar} onAplicar={aplicarVarios} />
        ) : dia ? (
          <EditorDia
            key={dias[dia.i].clave}
            d={dias[dia.i]}
            borrador={borradores.get(dia.i)}
            onBorrador={(b) => ponerBorrador(dia.i, b)}
            foco={dia.foco}
            agenda={agenda}
            onCerrar={cerrarPanel}
            onGuardar={(c) => guardarDia(dia.i, c)}
            onAlGrupo={() => marcar(dia.i, false)}
            onUsarCupo={() => usarCupo(dia.i)}
          />
        ) : (
          resumen
        )}
      </aside>

      {typeof document !== "undefined" &&
        createPortal(
          <div className={`barra-grupo cap-barra${hayGrupo && !verGrupo ? "" : " cerrado"}`} role="region" aria-label="Días elegidos">
            <span className="bg-cuenta">
              <b>{lista.length}</b> {lista.length === 1 ? "día elegido" : "días elegidos"}
            </span>
            <button className="btn chico" onClick={() => setVerGrupo(true)}>
              <Icono nombre="lapiz" />
              Editar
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
    </div>
  );
}

/* ───────── La tira: todos los días de un vistazo, por meses ───────── */
function Tira({ dias, resaltado, onAbrir }: { dias: Dia[]; resaltado: (i: number) => boolean | undefined; onAbrir: (i: number) => void }) {
  const meses: { mes: number; clave: string; dias: [Dia, number][] }[] = [];
  dias.forEach((d, i) => {
    const mes = d.fecha.getMonth();
    if (meses.at(-1)?.mes === mes) meses.at(-1)!.dias.push([d, i]);
    else meses.push({ mes, clave: d.clave, dias: [[d, i]] });
  });
  return (
    <div className="cap-tira" role="group" aria-label="Todos los días, por meses">
      {meses.map((m) => (
        <div key={m.clave} className="cap-mes" style={{ ["--n" as string]: m.dias.length }}>
          <span>{m.dias.length > 4 ? mayuscula(MESES[m.mes]) : m.dias.length > 1 ? mayuscula(MESES[m.mes].slice(0, 3)) : "\u00a0"}</span>
          <div>
            {m.dias.map(([d, i]) => {
              const p = pctDe(d);
              const marca = d.fecha.getDay() === 1 || i === 0;
              return (
                // La lista de abajo es el camino con el teclado: aquí serían sesenta paradas más
                <button
                  key={d.clave}
                  type="button"
                  tabIndex={-1}
                  className={`${d.activo ? nivelUso(p) : "cerrado"}${resaltado(i) ? " sel" : ""}${marca ? " marca" : ""}${+d.fecha === +hoy() ? " hoy" : ""}`}
                  title={`${fechaDia(d.fecha)}: ${d.activo ? `${p}%` : "cerrado"}`}
                  onClick={() => onAbrir(i)}
                >
                  <i>
                    <b style={{ height: `${d.activo ? Math.min(p, 100) : 0}%`, animationDelay: `${i * 7}ms` }} />
                  </i>
                  <span>{d.fecha.getDate()}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ───────── Una fila ───────── */
function FilaDia({
  d,
  orden,
  marcada,
  resaltada,
  sinGuardar,
  onMarcar,
  onAbrir,
}: {
  d: Dia;
  orden: number;
  marcada: boolean;
  resaltada: boolean | undefined;
  sinGuardar: boolean;
  onMarcar: (rango: boolean) => void;
  onAbrir: (escribir: boolean) => void;
}) {
  // Un día solo cambia cuando Ripley lo guardó: la fila destella (y el asignado cuenta hasta su valor nuevo)
  const [previo, setPrevio] = useState(d);
  const [destello, setDestello] = useState(false);
  if (d !== previo) {
    setPrevio(d);
    setDestello(true);
  }
  useEffect(() => {
    if (!destello) return;
    const t = setTimeout(() => setDestello(false), 1200);
    return () => clearTimeout(t);
  }, [destello]);

  const pct = pctDe(d);
  const libre = d.asignado - d.ocupado;
  const esHoy = +d.fecha === +hoy();
  const semana = d.fecha.toLocaleDateString("es-PE", { weekday: "long" });

  // Flechas: de un día a otro
  const mover = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const fila = e.currentTarget.closest("tr");
    (e.key === "ArrowDown" ? fila?.nextElementSibling : fila?.previousElementSibling)?.querySelector<HTMLElement>(".cap-dia")?.focus();
  };

  return (
    <tr
      className={`${d.activo ? "" : "cerrado"}${resaltada ? " sel" : ""}${destello ? " destello" : ""}${d.fecha.getDay() === 1 && orden ? " semana" : ""}`}
      style={{ animationDelay: destello ? undefined : `${Math.min(orden, 16) * 16}ms` }}
      onClick={(e) => (e.shiftKey ? onMarcar(true) : onAbrir(false))}
    >
      <td className="cap-check" onClick={(e) => e.stopPropagation()}>
        <button className="casilla" role="checkbox" aria-checked={marcada} aria-label={`Elegir el ${fechaDia(d.fecha).toLowerCase()}`} onClick={(e) => onMarcar(e.shiftKey)} />
      </td>
      <td>
        <button type="button" className="cap-dia" aria-current={resaltada ? "true" : undefined} onKeyDown={mover}>
          {esHoy ? (
            <>
              <b>Hoy</b>, {semana}
            </>
          ) : (
            mayuscula(semana)
          )}{" "}
          {d.fecha.getDate()} <small>{MESES[d.fecha.getMonth()].slice(0, 3)}</small>
        </button>
        {sinGuardar && <span className="etiqueta alerta">Sin guardar</span>}
      </td>
      <td
        className="der cap-asignado"
        title="Cambiar la capacidad"
        onClick={(e) => {
          if (e.shiftKey) return;
          e.stopPropagation();
          onAbrir(true);
        }}
      >
        <Contador valor={d.asignado} formato={nf} />
      </td>
      <td className="der cap-ocupado">{nf(d.ocupado)}</td>
      <td className={`der${libre < 0 ? " neg" : ""}`}>{nf(libre)}</td>
      <td className="cap-uso">
        {d.activo ? (
          <span className={`cap-barra-uso ${nivelUso(pct)}`}>
            <i style={{ width: `${Math.min(pct, 100)}%` }} />
            <b>{pct}%</b>
          </span>
        ) : (
          "Cerrado"
        )}
      </td>
    </tr>
  );
}
