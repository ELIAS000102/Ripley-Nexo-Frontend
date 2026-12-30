"use client";

import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Buscador, Desplegable, type Sugerencia } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { useNotificar } from "@/componentes/notas";
import { usePreguntar } from "@/componentes/preguntar";
import { NOMBRE_PAIS } from "@/hooks/use-pais";
import { mapaRutas, rutasDespacho, type ConfiguracionMapaRutas, type GrupoMapaRutas, type GrupoParaGuardar, type OplMapaRutas } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { fechaHora } from "@/lib/formato";
import { colorOpl } from "@/lib/mapa-rutas";
import { choqueDeVersion, entraEnEditor, LECTURA_EDITOR, trasGuardar, useAvisarAlSalir, useBarraVisible } from "@/hooks/use-editor";

/*
 * La configuración del mapa de rutas, con el diseño de la de los reportes: el
 * índice a la izquierda (el resumen, cada grupo y, debajo, sus OPL) y lo elegido
 * a la derecha. Los OPL van en grupos que se agregan poco a poco; en «OPL por
 * rutas» cada persona elige qué grupos ve y «Actualizar rutas» puede leer solo
 * esos. De cada OPL, todas sus zonas o solo algunas, y su color en el mapa. Cada
 * país tiene la suya.
 */

type Seccion = "resumen" | `grupo:${string}` | `opl:${string}`;
const n = (x: number, uno: string, varios: string) => `${x} ${x === 1 ? uno : varios}`;
const distinto = (a: unknown, c: unknown) => JSON.stringify(a ?? null) !== JSON.stringify(c ?? null);
const MAXIMO = 60;
/** Un grupo todavía sin guardar: su id lo pone el backend */
const NUEVO = "nuevo:";
/** Lo que se guarda de cada OPL (el resto lo resuelve el backend) */
const paraGuardar = (o: OplMapaRutas) => ({ code: o.code, zonas: o.elegidas, color: o.color });
const grupoParaGuardar = (g: GrupoMapaRutas): GrupoParaGuardar => ({ ...(g.id.startsWith(NUEVO) ? {} : { id: g.id }), nombre: g.nombre.trim(), opls: g.opls.map(paraGuardar) });
const zonasTexto = (o: OplMapaRutas) => (o.elegidas ? `${o.elegidas.length} de ${n(o.zonas.length, "zona", "zonas")}` : `Todas sus zonas (${o.zonas.length})`);

export function ConfiguracionMapaRutasVista({ pais, yo, ocupado }: { pais: Pais; yo: string | null; ocupado: boolean }) {
  const [seccion, setSeccion] = useState<Seccion>("resumen");
  const lectura = useQuery({ queryKey: ["mapa-rutas-config", pais], queryFn: () => mapaRutas.configuracion(pais), ...LECTURA_EDITOR });
  if (lectura.isError && !lectura.data)
    return (
      <div className="aviso-linea error" role="alert">
        <Icono nombre="info" estilo={{ width: 16 }} />
        <span>{(lectura.error as Error).message}</span>
      </div>
    );
  if (!lectura.data)
    return (
      <section className="bloque" style={{ padding: 16, display: "grid", gap: 10 }}>
        {Array.from({ length: 5 }, (_, k) => (
          <div key={k} className="esqueleto" style={{ height: 44 }} />
        ))}
      </section>
    );
  return <Editor key={pais} pais={pais} yo={yo} leida={lectura.data} recargar={() => lectura.refetch().then((r) => (r.isError ? null : (r.data ?? null)))} seccion={seccion} setSeccion={setSeccion} ocupado={ocupado} />;
}

function Editor({ pais, yo, leida, recargar, seccion, setSeccion, ocupado }: { pais: Pais; yo: string | null; leida: ConfiguracionMapaRutas; recargar: () => Promise<ConfiguracionMapaRutas | null>; seccion: Seccion; setSeccion: (s: Seccion) => void; ocupado: boolean }) {
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const cliente = useQueryClient();
  // La lectura que tiene el editor: cambia al guardar y cuando llega una más nueva sin nada pendiente
  const [l, setL] = useState(leida);
  const [b, setB] = useState<GrupoMapaRutas[]>(() => structuredClone(l.grupos));
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<ReactNode>(null);
  const [barra, barraVisible] = useBarraVisible();
  const nuevos = useRef(0);
  const guardadaTexto = useMemo(() => JSON.stringify(l.grupos.map(grupoParaGuardar)), [l.grupos]);
  const sucia = JSON.stringify(b.map(grupoParaGuardar)) !== guardadaTexto;
  const cargar = (x: ConfiguracionMapaRutas) => {
    setL(x);
    setB(structuredClone(x.grupos));
  };
  if (entraEnEditor(leida, l, sucia)) cargar(leida);
  /** Todos los OPL, en orden: su color de la paleta va por este orden */
  const todos = b.flatMap((g) => g.opls);

  useAvisarAlSalir(sucia);

  const cambiarGrupo = (id: string, fn: (g: GrupoMapaRutas) => GrupoMapaRutas) => setB((x) => x.map((g) => (g.id === id ? fn(g) : g)));
  const cambiarOpl = (code: string, fn: (o: OplMapaRutas) => OplMapaRutas) => setB((x) => x.map((g) => ({ ...g, opls: g.opls.map((o) => (o.code === code ? fn(o) : o)) })));
  const descartar = () => {
    setB(structuredClone(l.grupos));
    setAviso(null);
    setSeccion("resumen");
  };

  const guardar = async (forzar = false): Promise<void> => {
    const sinNombre = b.findIndex((g) => !g.nombre.trim());
    if (sinNombre >= 0) {
      setSeccion(`grupo:${b[sinNombre].id}`);
      return notificar("Ponle nombre al grupo", "Cada grupo necesita un nombre para elegirlo en «Rutas › Por ruta».", "alerta");
    }
    setGuardando(true);
    try {
      const r = await mapaRutas.guardar(pais, b.map(grupoParaGuardar), l.actualizadoEn, forzar);
      const nueva: ConfiguracionMapaRutas = { ...l, grupos: r.grupos, opls: r.opls, actualizadoEn: r.actualizadoEn, actualizadoPor: yo };
      setL(nueva);
      // Los grupos nuevos, ya con el id del backend; lo editado mientras se guardaba sigue
      setB((x) => (x === b ? structuredClone(r.grupos) : x.map((g) => (g.id.startsWith(NUEVO) ? { ...g, id: r.grupos.find((y) => y.nombre === g.nombre.trim())?.id ?? g.id } : g))));
      await trasGuardar(cliente, ["mapa-rutas-config", pais], nueva);
      setAviso(null);
      notificar(`Grupos del mapa de ${NOMBRE_PAIS[pais]} guardados`, `${n(r.grupos.length, "grupo", "grupos")} con ${n(r.opls.length, "OPL", "OPL")}. Pulsa «Actualizar rutas» en «Rutas › Por ruta» para leer los nuevos.`);
      if (seccion.startsWith(`grupo:${NUEVO}`)) setSeccion("resumen");
    } catch (e) {
      const choque = choqueDeVersion(e);
      if (choque) {
        setGuardando(false);
        if (await preguntar(choque.titulo, choque.motivos, { si: "Guardar esta encima", no: "Todavía no", peligro: true })) return guardar(true);
        setAviso(
          <>
            <b>No se guardó:</b> {(e as Error).message} Tus cambios siguen aquí.{" "}
            <button
              type="button"
              className="g12-enlace"
              onClick={async () => {
                const x = await recargar();
                if (!x) return notificar("No se pudo leer la configuración guardada", "Vuelve a intentarlo.", "mal");
                cargar(x);
                setAviso(null);
                setSeccion("resumen");
              }}
            >
              Ver la guardada
            </button>
          </>,
        );
        return;
      }
      notificar("No se guardaron los grupos", (e as Error).message, "mal");
    } finally {
      setGuardando(false);
    }
  };

  const agregarGrupo = (nombre: string) => {
    const limpio = nombre.trim();
    if (!limpio) return notificar("Escribe el nombre del grupo", "Por ejemplo: «Lima», «Provincias del sur».", "alerta");
    if (b.some((g) => g.nombre.trim().toLocaleLowerCase("es") === limpio.toLocaleLowerCase("es"))) return notificar("Ya hay un grupo con ese nombre", "", "alerta");
    const id = `${NUEVO}${++nuevos.current}`;
    setB((x) => [...x, { id, nombre: limpio, opls: [] }]);
    setSeccion(`grupo:${id}`);
    return true;
  };
  const quitarGrupo = async (g: GrupoMapaRutas) => {
    if (g.opls.length && !(await preguntar(`Quitar el grupo «${g.nombre}»`, [`Sus ${n(g.opls.length, "OPL", "OPL")} dejan de estar en el mapa.`, "No se borra nada hasta que pulses «Guardar»."], { si: "Quitar grupo", no: "Cancelar", peligro: true }))) return;
    setB((x) => x.filter((y) => y.id !== g.id));
    setSeccion("resumen");
  };
  const moverGrupo = (id: string, d: -1 | 1) =>
    setB((x) => {
      const i = x.findIndex((g) => g.id === id);
      const j = i + d;
      if (i < 0 || j < 0 || j >= x.length) return x;
      const y = [...x];
      [y[i], y[j]] = [y[j], y[i]];
      return y;
    });

  const agregarOpl = async (grupo: string, s: Sugerencia) => {
    const code = s.cod ?? s.valor;
    const ya = b.find((g) => g.opls.some((o) => o.code === code));
    if (ya) {
      notificar("Ese OPL ya está en el mapa", `Está en el grupo «${ya.nombre}». Cada OPL va en un solo grupo: cámbialo desde su apartado.`, "alerta");
      setSeccion(`opl:${code}`);
      return false;
    }
    const zonas = await rutasDespacho.zonas(s.valor, pais);
    cambiarGrupo(grupo, (g) => ({ ...g, opls: [...g.opls, { code, nombre: s.texto, id: s.valor, zonas, elegidas: null, color: null }] }));
    setSeccion(`opl:${code}`);
    if (!zonas.length) notificar("Ese OPL no tiene zonas", "Se guarda igual, pero no tendrá rutas en el mapa.", "alerta");
    return true;
  };
  const quitarOpl = (code: string) => {
    const g = b.find((x) => x.opls.some((o) => o.code === code));
    setB((x) => x.map((y) => ({ ...y, opls: y.opls.filter((o) => o.code !== code) })));
    setSeccion(g ? `grupo:${g.id}` : "resumen");
  };
  const moverOpl = (code: string, d: -1 | 1) =>
    setB((x) =>
      x.map((g) => {
        const i = g.opls.findIndex((o) => o.code === code);
        const j = i + d;
        if (i < 0 || j < 0 || j >= g.opls.length) return g;
        const y = [...g.opls];
        [y[i], y[j]] = [y[j], y[i]];
        return { ...g, opls: y };
      }),
    );
  const cambiarDeGrupo = (code: string, destino: string) =>
    setB((x) => {
      const o = x.flatMap((g) => g.opls).find((y) => y.code === code);
      if (!o) return x;
      return x.map((g) => ({ ...g, opls: g.id === destino ? [...g.opls.filter((y) => y.code !== code), o] : g.opls.filter((y) => y.code !== code) }));
    });

  const grupoActual = seccion.startsWith("grupo:") ? b.find((g) => `grupo:${g.id}` === seccion) : undefined;
  const indice = seccion.startsWith("opl:") ? todos.findIndex((o) => `opl:${o.code}` === seccion) : -1;
  const actual = indice >= 0 ? todos[indice] : undefined;
  const grupoDelActual = actual ? b.find((g) => g.opls.some((o) => o.code === actual.code)) : undefined;
  const guardadoDe = (code: string) => l.opls.find((x) => x.code === code);
  const puedeGuardar = sucia && !guardando && !ocupado;

  return (
    <div className="g12-entra g12-config cds-config">
      <section className="bloque g12-estado-barra" ref={barra}>
        <div className="g12-estado">
          {sucia ? <span className="etiqueta alerta">Cambios sin guardar</span> : <span className="etiqueta neutra">Guardada</span>}
          <span className="g12-estado-texto">
            {ocupado ? (
              "Se están actualizando las rutas: podrás guardar cuando termine."
            ) : l.actualizadoEn ? (
              <>
                por <b>{l.actualizadoPor ?? "—"}</b> · {fechaHora(new Date(l.actualizadoEn))}
              </>
            ) : (
              `Todavía no hay grupos en el mapa de ${NOMBRE_PAIS[pais]}: agrega el primero en «Resumen».`
            )}
          </span>
        </div>
        <div className="g12-herramientas">
          <button className="btn fantasma" disabled={!sucia} onClick={descartar}>
            Descartar
          </button>
          <button className="btn primario" disabled={!puedeGuardar} onClick={() => guardar()}>
            {guardando ? <span className="giro-chico" /> : <Icono nombre="check" />}
            {guardando ? "Guardando…" : "Guardar"}
          </button>
        </div>
      </section>

      {aviso && (
        <div className="aviso-linea error" role="alert">
          <Icono nombre="info" estilo={{ width: 16, flexShrink: 0 }} />
          <div>{aviso}</div>
        </div>
      )}

      <div className="g12-config-rejilla">
        <nav className="bloque g12-indice" aria-label="Secciones de la configuración">
          <div className="g12-indice-grupo">
            <Item
              id="resumen"
              actual={seccion}
              onElegir={setSeccion}
              titulo="Resumen"
              sub={b.length ? `${n(b.length, "grupo", "grupos")} · ${n(todos.length, "OPL", "OPL")}` : "Sin grupos todavía"}
              sucio={distinto(b.map((g) => [g.id, g.nombre]), l.grupos.map((g) => [g.id, g.nombre]))}
            />
          </div>
          {b.map((g) => {
            const guardado = l.grupos.find((x) => x.id === g.id);
            return (
              <div key={g.id} className="g12-indice-grupo">
                <Item
                  id={`grupo:${g.id}`}
                  actual={seccion}
                  onElegir={setSeccion}
                  titulo={g.nombre || "Grupo sin nombre"}
                  sub={g.opls.length ? n(g.opls.length, "OPL", "OPL") : "Sin OPL todavía"}
                  icono="grupo"
                  sucio={!guardado || distinto(grupoParaGuardar(g), grupoParaGuardar(guardado))}
                />
                {g.opls.map((o) => (
                  <Item
                    key={o.code}
                    id={`opl:${o.code}`}
                    actual={seccion}
                    onElegir={setSeccion}
                    titulo={o.nombre}
                    sub={`${o.code} · ${zonasTexto(o)}`}
                    color={colorOpl(o.color, todos.indexOf(o))}
                    sangria
                    sucio={distinto(paraGuardar(o), guardadoDe(o.code) && paraGuardar(guardadoDe(o.code)!)) || guardadoDe(o.code)?.grupo !== g.id}
                  />
                ))}
              </div>
            );
          })}
        </nav>
        <div className="g12-config-contenido" key={seccion}>
          {grupoActual ? (
            <SeccionGrupo
              pais={pais}
              g={grupoActual}
              todos={todos}
              posicion={b.indexOf(grupoActual)}
              total={b.length}
              lleno={todos.length >= MAXIMO}
              nuevo={!l.grupos.some((x) => x.id === grupoActual.id)}
              onNombre={(nombre) => cambiarGrupo(grupoActual.id, (g) => ({ ...g, nombre }))}
              onAgregar={(s) => agregarOpl(grupoActual.id, s)}
              onElegir={setSeccion}
              onQuitarOpl={quitarOpl}
              onMover={(d) => moverGrupo(grupoActual.id, d)}
              onQuitar={() => void quitarGrupo(grupoActual)}
            />
          ) : actual && grupoDelActual ? (
            <SeccionOpl
              o={actual}
              indice={indice}
              guardado={guardadoDe(actual.code)}
              grupo={grupoDelActual}
              grupos={b}
              posicion={grupoDelActual.opls.indexOf(actual)}
              onCambio={(fn) => cambiarOpl(actual.code, fn)}
              onMover={(d) => moverOpl(actual.code, d)}
              onGrupo={(destino) => cambiarDeGrupo(actual.code, destino)}
              onQuitar={() => quitarOpl(actual.code)}
            />
          ) : (
            <Resumen pais={pais} b={b} todos={todos} onElegir={setSeccion} onAgregar={agregarGrupo} onQuitar={(g) => void quitarGrupo(g)} />
          )}
        </div>
      </div>

      {typeof document !== "undefined" &&
        createPortal(
          <div className={`pendientes${sucia && !barraVisible ? "" : " cerrado"}`} role="region" aria-label="Cambios sin guardar">
            <span>Cambios sin guardar en los grupos del mapa de {NOMBRE_PAIS[pais]}</span>
            <button className="btn fantasma chico" onClick={descartar}>
              Descartar
            </button>
            <button className="btn primario chico" disabled={!puedeGuardar} onClick={() => guardar()}>
              Guardar
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}

function Item({
  id,
  actual,
  onElegir,
  titulo,
  sub,
  sucio,
  color,
  icono,
  sangria,
}: {
  id: Seccion;
  actual: Seccion;
  onElegir: (s: Seccion) => void;
  titulo: string;
  sub: string;
  sucio?: boolean;
  color?: string;
  icono?: "grupo";
  sangria?: boolean;
}) {
  return (
    <button type="button" className={`g12-indice-item${sangria ? " mr-indice-opl" : ""}`} aria-current={actual === id ? "true" : undefined} onClick={() => onElegir(id)}>
      {color && <i className="mr-punto" style={{ background: color }} aria-hidden="true" />}
      {icono && <Icono nombre={icono} estilo={{ width: 15, flexShrink: 0 }} />}
      <span className="g12-indice-texto">
        <b>{titulo}</b>
        <small>{sub}</small>
      </span>
      {sucio && <span className="g12-indice-sucio" title="Cambios sin guardar" />}
    </button>
  );
}

function Resumen({ pais, b, todos, onElegir, onAgregar, onQuitar }: { pais: Pais; b: GrupoMapaRutas[]; todos: OplMapaRutas[]; onElegir: (s: Seccion) => void; onAgregar: (nombre: string) => true | void; onQuitar: (g: GrupoMapaRutas) => void }) {
  const [nombre, setNombre] = useState("");
  const agregar = (ev: FormEvent) => {
    ev.preventDefault();
    if (onAgregar(nombre)) setNombre("");
  };
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <div className="g12-seccion-titulo">
          <h2>Rutas en el mapa de {NOMBRE_PAIS[pais]}</h2>
          <p>
            Los OPL cuyas rutas se guardan para el mapa, en grupos que puedes ir agregando (el otro país tiene los suyos). En «Rutas › Por ruta» cada persona elige qué grupos
            ve, y «Actualizar rutas» lee los de los grupos elegidos.
          </p>
        </div>
        <div className="g12-comp-cuentas">
          <span className="etiqueta neutra">{n(b.length, "grupo", "grupos")}</span>
          <span className="etiqueta neutra">{n(todos.length, "OPL", "OPL")}</span>
        </div>
      </header>
      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Agregar un grupo</h4>
          <span>Por zona o como trabajen: «Lima», «Provincias del sur»… Luego le agregas sus OPL.</span>
        </div>
        <form className="cds-cfg-agregar" onSubmit={agregar}>
          <div className="mr-nombre-grupo">
            <input className="g12-input" value={nombre} maxLength={60} placeholder="Nombre del grupo" aria-label="Nombre del grupo nuevo" onChange={(e) => setNombre(e.target.value)} />
          </div>
          <button type="submit" className="btn secundario">
            <Icono nombre="mas" />
            Agregar grupo
          </button>
        </form>
      </div>
      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Grupos del mapa</h4>
          <span>{b.length ? "Pulsa uno para ponerle nombre o agregarle OPL." : "Ninguno todavía: agrega el primero arriba."}</span>
        </div>
        {b.length > 0 && (
          <div className="g12-desliza">
            <table className="g12-editor">
              <thead>
                <tr>
                  <th className="nu">#</th>
                  <th>Grupo</th>
                  <th>OPL</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {b.map((g, i) => (
                  <tr key={g.id}>
                    <td className="nu tenue">{i + 1}</td>
                    <td>
                      <button type="button" className="g12-enlace" onClick={() => onElegir(`grupo:${g.id}`)}>
                        {g.nombre || "Grupo sin nombre"}
                      </button>
                    </td>
                    <td>
                      {g.opls.length ? (
                        <span className="mr-grupo-opls">
                          {g.opls.map((o) => (
                            <span key={o.code} title={o.nombre}>
                              <i className="mr-punto" style={{ background: colorOpl(o.color, todos.indexOf(o)) }} aria-hidden="true" />
                              {o.code}
                            </span>
                          ))}
                        </span>
                      ) : (
                        <span className="tenue">Sin OPL todavía</span>
                      )}
                    </td>
                    <td className="acciones">
                      <button type="button" className="btn icono fantasma chico quitar" aria-label={`Quitar el grupo ${g.nombre}`} onClick={() => onQuitar(g)}>
                        <Icono nombre="cerrar" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function SeccionGrupo({
  pais,
  g,
  todos,
  posicion,
  total,
  lleno,
  nuevo,
  onNombre,
  onAgregar,
  onElegir,
  onQuitarOpl,
  onMover,
  onQuitar,
}: {
  pais: Pais;
  g: GrupoMapaRutas;
  todos: OplMapaRutas[];
  posicion: number;
  total: number;
  lleno: boolean;
  nuevo: boolean;
  onNombre: (nombre: string) => void;
  onAgregar: (s: Sugerencia) => Promise<boolean>;
  onElegir: (s: Seccion) => void;
  onQuitarOpl: (code: string) => void;
  onMover: (d: -1 | 1) => void;
  onQuitar: () => void;
}) {
  const notificar = useNotificar();
  const [opl, setOpl] = useState<Sugerencia | null>(null);
  const [agregando, setAgregando] = useState(false);
  const agregar = async () => {
    if (!opl) return notificar("Elige un OPL de la lista", "Escribe su código o parte del nombre y elígelo.", "alerta");
    setAgregando(true);
    try {
      if (await onAgregar(opl)) setOpl(null);
    } catch (e) {
      notificar("No se pudieron leer sus zonas", (e as Error).message, "mal");
    } finally {
      setAgregando(false);
    }
  };
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <span className="g12-comp-marca" aria-hidden="true" />
        <div className="g12-seccion-titulo">
          <h2>{g.nombre || "Grupo sin nombre"}</h2>
          <p>{nuevo ? "Grupo nuevo: se guarda al pulsar «Guardar»." : `Grupo con ${n(g.opls.length, "OPL", "OPL")}. En «Rutas › Por ruta» se elige por su nombre.`}</p>
        </div>
        <div className="g12-comp-cuentas">
          <button type="button" className="btn icono fantasma chico" disabled={posicion <= 0} aria-label="Subir el grupo" style={{ transform: "rotate(180deg)" }} onClick={() => onMover(-1)}>
            <Icono nombre="abajo" />
          </button>
          <button type="button" className="btn icono fantasma chico" disabled={posicion >= total - 1} aria-label="Bajar el grupo" onClick={() => onMover(1)}>
            <Icono nombre="abajo" />
          </button>
          <button type="button" className="btn fantasma chico quitar" onClick={onQuitar}>
            <Icono nombre="quitar" />
            Quitar grupo
          </button>
        </div>
      </header>

      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Nombre</h4>
          <span>Así sale en el filtro de «Rutas › Por ruta».</span>
        </div>
        <div className="mr-nombre-grupo">
          <input className="g12-input" value={g.nombre} maxLength={60} placeholder="Nombre del grupo" aria-label="Nombre del grupo" onChange={(e) => onNombre(e.target.value)} />
        </div>
      </div>

      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Agregar un OPL</h4>
          <span>Se agrega con todas sus zonas; luego puedes dejar solo algunas. Cada OPL va en un solo grupo.</span>
        </div>
        <div className="cds-cfg-agregar">
          <div style={{ width: 320, maxWidth: "100%" }}>
            <Buscador
              elegido={opl}
              onElegir={setOpl}
              minimo={2}
              buscar={async (q) => (await rutasDespacho.buscar(q, pais)).opls.map((o) => ({ valor: o.id, cod: o.code, texto: o.nombre }))}
              placeholder="Busca el OPL: código o nombre"
            />
          </div>
          <button type="button" className="btn secundario" onClick={agregar} disabled={agregando || lleno}>
            {agregando ? <span className="giro-chico" /> : <Icono nombre="mas" />}
            Agregar OPL
          </button>
          {lleno && <span className="tenue">Como mucho {MAXIMO} OPL por país.</span>}
        </div>
      </div>

      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>OPL del grupo</h4>
          <span>{g.opls.length ? "Pulsa uno para elegir sus zonas, su color o cambiarlo de grupo." : "Ninguno todavía: agrega el primero arriba."}</span>
        </div>
        {g.opls.length > 0 && (
          <div className="g12-desliza">
            <table className="g12-editor">
              <thead>
                <tr>
                  <th className="nu">#</th>
                  <th>OPL</th>
                  <th>Zonas</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {g.opls.map((o, i) => (
                  <tr key={o.code}>
                    <td className="nu tenue">{i + 1}</td>
                    <td>
                      <button type="button" className="g12-enlace" onClick={() => onElegir(`opl:${o.code}`)}>
                        <i className="mr-punto" style={{ background: colorOpl(o.color, todos.indexOf(o)) }} aria-hidden="true" />
                        <span className="st-cod">{o.code}</span> {o.nombre}
                      </button>
                    </td>
                    <td>{zonasTexto(o)}</td>
                    <td className="acciones">
                      <button type="button" className="btn icono fantasma chico quitar" aria-label={`Quitar ${o.nombre}`} onClick={() => onQuitarOpl(o.code)}>
                        <Icono nombre="cerrar" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function SeccionOpl({
  o,
  indice,
  guardado,
  grupo,
  grupos,
  posicion,
  onCambio,
  onMover,
  onGrupo,
  onQuitar,
}: {
  o: OplMapaRutas;
  indice: number;
  guardado: OplMapaRutas | undefined;
  grupo: GrupoMapaRutas;
  grupos: GrupoMapaRutas[];
  /** Su lugar dentro del grupo */
  posicion: number;
  onCambio: (fn: (o: OplMapaRutas) => OplMapaRutas) => void;
  onMover: (d: -1 | 1) => void;
  onGrupo: (destino: string) => void;
  onQuitar: () => void;
}) {
  const notificar = useNotificar();
  const color = colorOpl(o.color, indice);
  const alternar = (z: string) =>
    onCambio((x) => {
      const elegidas = x.elegidas ?? x.zonas.map((y) => y.mainZone);
      const nuevas = elegidas.includes(z) ? elegidas.filter((y) => y !== z) : [...elegidas, z];
      if (!nuevas.length) {
        notificar("Deja al menos una zona", "Si no quieres ver este OPL, quítalo del mapa.", "alerta");
        return x;
      }
      return { ...x, elegidas: nuevas.length === x.zonas.length ? null : x.zonas.map((y) => y.mainZone).filter((y) => nuevas.includes(y)) };
    });
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <span className="g12-comp-marca" aria-hidden="true" style={{ background: color }} />
        <div className="g12-seccion-titulo">
          <h2>{o.nombre}</h2>
          <p>
            OPL {o.code}, en el grupo «{grupo.nombre}». {guardado ? "" : "Nuevo: se guarda al pulsar «Guardar» y se lee en la próxima actualización de las rutas."}
          </p>
        </div>
        <div className="g12-comp-cuentas">
          <button type="button" className="btn icono fantasma chico" disabled={posicion <= 0} aria-label="Subir" style={{ transform: "rotate(180deg)" }} onClick={() => onMover(-1)}>
            <Icono nombre="abajo" />
          </button>
          <button type="button" className="btn icono fantasma chico" disabled={posicion >= grupo.opls.length - 1} aria-label="Bajar" onClick={() => onMover(1)}>
            <Icono nombre="abajo" />
          </button>
          <button type="button" className="btn fantasma chico quitar" onClick={onQuitar}>
            <Icono nombre="quitar" />
            Quitar OPL
          </button>
        </div>
      </header>

      {grupos.length > 1 && (
        <div className="g12-c-seccion">
          <div className="g12-c-seccion-cab">
            <h4>Grupo</h4>
            <span>Cada OPL va en un solo grupo; al cambiarlo pasa al final del otro.</span>
          </div>
          <div style={{ width: 320, maxWidth: "100%" }}>
            <Desplegable etiqueta="Grupo del OPL" valor={grupo.id} opciones={grupos.map((g) => ({ valor: g.id, texto: g.nombre || "Grupo sin nombre" }))} onCambio={(v) => v !== grupo.id && onGrupo(v)} />
          </div>
        </div>
      )}

      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Color en el mapa</h4>
          <span>Sin uno propio, toma el de la paleta según su orden.</span>
        </div>
        <div className="mr-color">
          <input type="color" aria-label={`Color de ${o.nombre}`} value={color} onChange={(e) => onCambio((x) => ({ ...x, color: e.target.value }))} />
          <span className="st-cod">{color}</span>
          {o.color && (
            <button type="button" className="btn fantasma chico" onClick={() => onCambio((x) => ({ ...x, color: null }))}>
              Usar el de la paleta
            </button>
          )}
        </div>
      </div>

      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Zonas</h4>
          <span>{o.elegidas ? `Solo se leen las marcadas (${o.elegidas.length} de ${o.zonas.length}).` : "Se leen todas; quita las que no quieras ver."}</span>
        </div>
        {o.zonas.length ? (
          <div className="config-jornadas cds-cfg-chips" role="group" aria-label={`Zonas de ${o.nombre}`}>
            {o.zonas.map((z) => (
              <button type="button" key={z.mainZone} className="jornada" aria-pressed={!o.elegidas || o.elegidas.includes(z.mainZone)} onClick={() => alternar(z.mainZone)}>
                {z.nombre}
              </button>
            ))}
            {o.elegidas && (
              <button type="button" className="btn fantasma chico" onClick={() => onCambio((x) => ({ ...x, elegidas: null }))}>
                Todas
              </button>
            )}
          </div>
        ) : (
          <p className="tenue">Este OPL no tiene zonas en Ripley.</p>
        )}
      </div>
    </div>
  );
}
