"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Buscador, Desplegable, DesplegableVarios, type Sugerencia } from "@/componentes/controles";
import { Flotante, navegarConFlechas, useFlotante } from "@/componentes/flotante";
import { Icono } from "@/componentes/icono";
import { SeccionIds, useActualizarIds } from "@/componentes/mapa-rutas/ids";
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
 * índice a la izquierda (el resumen y cada grupo) y lo elegido a la derecha. Los
 * OPL son las filas de su grupo y se editan ahí mismo: todas sus zonas o solo
 * algunas, su color en el mapa y su grupo. En «Por ruta» cada persona elige qué
 * grupos ve y «Actualizar rutas» puede leer solo esos. Cada país tiene la suya.
 * Se exporta e importa en un Excel, y los ids de Ripley guardados tienen su apartado.
 */

type Seccion = "resumen" | "ids" | `grupo:${string}`;
/** Un OPL recién elegido cuyas zonas se están leyendo */
type OplEnCamino = { grupo: string; code: string; nombre: string };
const n = (x: number, uno: string, varios: string) => `${x} ${x === 1 ? uno : varios}`;
const distinto = (a: unknown, c: unknown) => JSON.stringify(a ?? null) !== JSON.stringify(c ?? null);
const MAXIMO = 60;
/** Un grupo todavía sin guardar: su id lo pone el backend */
const NUEVO = "nuevo:";
/** Lo que se guarda de cada OPL (el resto lo resuelve el backend) */
const paraGuardar = (o: OplMapaRutas) => ({ code: o.code, zonas: o.elegidas, color: o.color });
const grupoParaGuardar = (g: GrupoMapaRutas): GrupoParaGuardar => ({ ...(g.id.startsWith(NUEVO) ? {} : { id: g.id }), nombre: g.nombre.trim(), opls: g.opls.map(paraGuardar) });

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
  const [aviso, setAviso] = useState<{ texto: ReactNode; error?: boolean } | null>(null);
  const [barra, barraVisible] = useBarraVisible();
  const nuevos = useRef(0);
  const [leyendo, setLeyendo] = useState<OplEnCamino[]>([]);
  /** Cambia al descartar o cargar otra: lo que se estaba leyendo ya no se agrega */
  const vuelta = useRef(0);
  const guardadaTexto = useMemo(() => JSON.stringify(l.grupos.map(grupoParaGuardar)), [l.grupos]);
  const sucia = JSON.stringify(b.map(grupoParaGuardar)) !== guardadaTexto;
  const olvidarLecturas = () => {
    vuelta.current++;
    setLeyendo([]);
  };
  const cargar = (x: ConfiguracionMapaRutas) => {
    setL(x);
    setB(structuredClone(x.grupos));
  };
  if (entraEnEditor(leida, l, sucia)) cargar(leida);
  /** Todos los OPL, en orden: su color de la paleta va por este orden */
  const todos = b.flatMap((g) => g.opls);

  useAvisarAlSalir(sucia);

  const ids = useQuery({ queryKey: ["mapa-rutas-ids", pais, l.actualizadoEn, ocupado], queryFn: () => mapaRutas.ids(pais) });
  // Lo que cambió en Ripley entra en el editor sin perder lo que se estaba editando
  const lecturaIds = useActualizarIds(pais, async () => {
    const [x] = await Promise.all([recargar(), ids.refetch()]);
    if (!x) return;
    const alDia = (o: OplMapaRutas): OplMapaRutas => {
      const y = x.opls.find((z) => z.code === o.code);
      if (!y) return o;
      const elegidas = o.elegidas?.filter((e) => y.zonas.some((z) => z.mainZone === e)) ?? [];
      return { ...o, id: y.id, nombre: y.nombre, zonas: y.zonas, elegidas: elegidas.length ? elegidas : null };
    };
    const enGrupos = (grupos: GrupoMapaRutas[]) => grupos.map((g) => ({ ...g, opls: g.opls.map(alDia) }));
    setL((v) => ({ ...v, grupos: enGrupos(v.grupos), opls: v.opls.map(alDia) }));
    setB(enGrupos);
  });

  const cambiarGrupo = (id: string, fn: (g: GrupoMapaRutas) => GrupoMapaRutas) => setB((x) => x.map((g) => (g.id === id ? fn(g) : g)));
  const cambiarOpl = (code: string, fn: (o: OplMapaRutas) => OplMapaRutas) => setB((x) => x.map((g) => ({ ...g, opls: g.opls.map((o) => (o.code === code ? fn(o) : o)) })));
  const descartar = () => {
    olvidarLecturas();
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
      // El grupo nuevo que se está viendo sigue abierto, con su id
      const abierto = b.find((g) => g.id.startsWith(NUEVO) && `grupo:${g.id}` === seccion);
      if (abierto) {
        const id = r.grupos.find((g) => g.nombre === abierto.nombre.trim())?.id;
        setSeccion(id ? `grupo:${id}` : "resumen");
      }
    } catch (e) {
      const choque = choqueDeVersion(e);
      if (choque) {
        setGuardando(false);
        if (await preguntar(choque.titulo, choque.motivos, { si: "Guardar esta encima", no: "Todavía no", peligro: true })) return guardar(true);
        setAviso({
          error: true,
          texto: (
            <>
              <b>No se guardó:</b> {(e as Error).message} Tus cambios siguen aquí.{" "}
              <button
                type="button"
                className="g12-enlace"
                onClick={async () => {
                  const x = await recargar();
                  if (!x) return notificar("No se pudo leer la configuración guardada", "Vuelve a intentarlo.", "mal");
                  olvidarLecturas();
                  cargar(x);
                  setAviso(null);
                  setSeccion("resumen");
                }}
              >
                Ver la guardada
              </button>
            </>
          ),
        });
        return;
      }
      notificar("No se guardaron los grupos", (e as Error).message, "mal");
    } finally {
      setGuardando(false);
    }
  };

  const importar = async (f: File) => {
    if (!/\.xlsx$/i.test(f.name)) return setAviso({ texto: `«${f.name}» no es un Excel .xlsx: exporta la configuración y edita ese archivo.`, error: true });
    const motivos: ReactNode[] = [`Se carga «${f.name}» en el editor de ${NOMBRE_PAIS[pais]} y sustituye los grupos que hay. No se guarda hasta que pulses «Guardar».`];
    const otro = /configuracion-mapa-rutas-(PE|CL)/.exec(f.name)?.[1] as Pais | undefined;
    const ajeno = !!otro && otro !== pais;
    if (ajeno) motivos.push(`Parece exportada de ${NOMBRE_PAIS[otro]}: sus OPL se buscarán en ${NOMBRE_PAIS[pais]}.`);
    if (sucia) motivos.push("Hay cambios sin guardar en el editor y se perderían.");
    if (!(await preguntar("Importar configuración", motivos, { si: "Importar", peligro: ajeno }))) return;
    setAviso({ texto: `Leyendo «${f.name}»… Los OPL que no están en el mapa se buscan en Ripley.` });
    try {
      const r = await mapaRutas.importar(pais, f);
      const problemas = (titulo: string) => (
        <>
          <b>{titulo}</b>
          <ul style={{ paddingLeft: 18, marginTop: 4 }}>
            {r.errores.map((x, k) => (
              <li key={k}>{x}</li>
            ))}
          </ul>
        </>
      );
      if (!r.grupos.length) return setAviso({ error: true, texto: r.errores.length ? problemas(`No se importó «${f.name}»`) : `No se importó: «${f.name}» no tiene grupos.` });
      olvidarLecturas();
      setB(r.grupos.map((g) => (g.id ? g : { ...g, id: `${NUEVO}${++nuevos.current}` })));
      setSeccion("resumen");
      setAviso(
        r.errores.length
          ? { error: true, texto: problemas(`Importada «${f.name}», con ${n(r.errores.length, "problema", "problemas")}: revísalos antes de guardar`) }
          : { texto: `Importada «${f.name}». Revísala y pulsa «Guardar».` },
      );
    } catch (e) {
      setAviso({ texto: `No se importó: ${(e as Error).message}`, error: true });
    }
  };
  const exportar = async () => {
    try {
      await mapaRutas.exportar(pais, b);
      notificar(sucia ? "Exportada la del editor" : "Configuración exportada", sucia ? "Lleva cambios que todavía no están guardados." : undefined);
    } catch (e) {
      setAviso({ texto: (e as Error).message, error: true });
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

  /** Lee sus zonas y lo pone en el grupo, sin salir de él: mientras tanto se puede agregar el siguiente */
  const agregarOpl = async (grupo: string, s: Sugerencia) => {
    const code = s.cod ?? s.valor;
    const ya = b.find((g) => g.opls.some((o) => o.code === code));
    if (ya)
      return notificar(
        ya.id === grupo ? "Ese OPL ya está en este grupo" : "Ese OPL ya está en el mapa",
        ya.id === grupo ? "" : `Está en el grupo «${ya.nombre}». Cada OPL va en un solo grupo: ábrelo y cámbialo en su fila.`,
        "alerta",
      );
    if (leyendo.some((x) => x.code === code)) return;
    const nombre = s.texto;
    const mia = vuelta.current;
    setLeyendo((x) => [...x, { grupo, code, nombre }]);
    try {
      const zonas = await rutasDespacho.zonas(s.valor, pais);
      if (vuelta.current !== mia) return;
      cambiarGrupo(grupo, (g) => (g.opls.some((o) => o.code === code) ? g : { ...g, opls: [...g.opls, { code, nombre, id: s.valor, zonas, elegidas: null, color: null }] }));
      if (!zonas.length) notificar(`${nombre} no tiene zonas`, "Se guarda igual, pero no tendrá rutas en el mapa.", "alerta");
    } catch (e) {
      if (vuelta.current === mia) notificar(`No se agregó ${nombre}`, `No se pudieron leer sus zonas: ${(e as Error).message}`, "mal");
    } finally {
      if (vuelta.current === mia) setLeyendo((x) => x.filter((y) => y.code !== code));
    }
  };
  const quitarOpl = (code: string) => setB((x) => x.map((y) => ({ ...y, opls: y.opls.filter((o) => o.code !== code) })));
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
  const cambiarDeGrupo = (code: string, destino: string) => {
    setB((x) => {
      const o = x.flatMap((g) => g.opls).find((y) => y.code === code);
      if (!o) return x;
      return x.map((g) => ({ ...g, opls: g.id === destino ? [...g.opls.filter((y) => y.code !== code), o] : g.opls.filter((y) => y.code !== code) }));
    });
    notificar(`El OPL ${code} pasó a «${b.find((g) => g.id === destino)?.nombre ?? ""}»`, "Quedó al final de ese grupo.");
  };

  const grupoActual = seccion.startsWith("grupo:") ? b.find((g) => `grupo:${g.id}` === seccion) : undefined;
  const guardadoDe = (code: string) => l.opls.find((x) => x.code === code);
  const puedeGuardar = sucia && !guardando && !ocupado && !leyendo.length;

  return (
    <div className="g12-entra g12-config cds-config mr-config">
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
              `Todavía no hay grupos en el mapa de ${NOMBRE_PAIS[pais]}: agrega el primero en «Resumen» o importa un Excel.`
            )}
          </span>
        </div>
        <div className="g12-herramientas">
          <MenuExcel vacia={!b.length} onImportar={(f) => void importar(f)} onExportar={() => void exportar()} />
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
        <div className={`aviso-linea${aviso.error ? " error" : ""}`} role={aviso.error ? "alert" : "status"}>
          <Icono nombre="info" estilo={{ width: 16, flexShrink: 0 }} />
          <div>{aviso.texto}</div>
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
            <Item
              id="ids"
              actual={seccion}
              onElegir={setSeccion}
              titulo="Ids de Ripley"
              sub={lecturaIds.lectura?.estado === "leyendo" ? "Actualizando…" : ids.data?.opls.length ? `${ids.data.opls.filter((o) => o.leidoEn).length} de ${ids.data.opls.length} OPL guardados` : "Sin OPL todavía"}
            />
          </div>
          {b.length > 0 && (
            <div className="g12-indice-grupo">
              <p>Grupos</p>
              {b.map((g) => {
                const guardado = l.grupos.find((x) => x.id === g.id);
                return (
                  <Item
                    key={g.id}
                    id={`grupo:${g.id}`}
                    actual={seccion}
                    onElegir={setSeccion}
                    titulo={g.nombre || "Grupo sin nombre"}
                    sub={g.opls.length ? n(g.opls.length, "OPL", "OPL") : "Sin OPL todavía"}
                    icono="grupo"
                    sucio={!guardado || distinto(grupoParaGuardar(g), grupoParaGuardar(guardado))}
                  />
                );
              })}
            </div>
          )}
        </nav>
        <div className="g12-config-contenido" key={seccion}>
          {grupoActual ? (
            <SeccionGrupo
              pais={pais}
              g={grupoActual}
              grupos={b}
              todos={todos}
              leyendo={leyendo.filter((x) => x.grupo === grupoActual.id)}
              posicion={b.indexOf(grupoActual)}
              lleno={todos.length + leyendo.length >= MAXIMO}
              nuevo={!l.grupos.some((x) => x.id === grupoActual.id)}
              esNuevo={(code) => !guardadoDe(code)}
              onNombre={(nombre) => cambiarGrupo(grupoActual.id, (g) => ({ ...g, nombre }))}
              onAgregar={(s) => void agregarOpl(grupoActual.id, s)}
              onCambio={cambiarOpl}
              onMoverOpl={moverOpl}
              onGrupo={cambiarDeGrupo}
              onQuitarOpl={quitarOpl}
              onMover={(d) => moverGrupo(grupoActual.id, d)}
              onQuitar={() => void quitarGrupo(grupoActual)}
            />
          ) : seccion === "ids" ? (
            <SeccionIds ids={ids.data} error={ids.isError ? (ids.error as Error).message : null} lectura={lecturaIds.lectura} ocupado={ocupado} onActualizar={(opl) => void lecturaIds.actualizar(opl)} />
          ) : (
            <Resumen pais={pais} b={b} todos={todos} onElegir={setSeccion} onAgregar={agregarGrupo} onMover={moverGrupo} onQuitar={(g) => void quitarGrupo(g)} />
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

/** Exportar e importar la configuración, como en la de los reportes */
function MenuExcel({ vacia, onImportar, onExportar }: { vacia: boolean; onImportar: (f: File) => void; onExportar: () => void }) {
  const { abierto, alternar, cerrar, ancla } = useFlotante();
  const archivo = useRef<HTMLInputElement>(null);
  return (
    <>
      <button ref={ancla} className="btn secundario" aria-haspopup="menu" aria-expanded={abierto} onClick={alternar}>
        <Icono nombre="hoja" />
        Excel
        <Icono nombre="abajo" estilo={{ width: 15, height: 15 }} />
      </button>
      <Flotante abierto={abierto} onCerrar={cerrar} ancla={ancla} clase="panel-menu" alinear="fin" ancho={300}>
        <div role="menu" className="menu-flotante" onKeyDown={(e) => navegarConFlechas(e, ".item")}>
          <button role="menuitem" className="item" onClick={() => (cerrar(), archivo.current?.click())}>
            <Icono nombre="revertir" />
            <span>
              <b>Importar xlsx</b>
              <small>Carga en el editor una configuración exportada; no se guarda hasta pulsar «Guardar»</small>
            </span>
          </button>
          <button role="menuitem" className="item" disabled={vacia} onClick={() => (cerrar(), onExportar())}>
            <Icono nombre="bajar" />
            <span>
              <b>Exportar xlsx</b>
              <small>La configuración del editor, con las rutas leídas y todos los ids guardados</small>
            </span>
          </button>
        </div>
      </Flotante>
      <input
        ref={archivo}
        type="file"
        hidden
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onImportar(f);
        }}
      />
    </>
  );
}

function Item({ id, actual, onElegir, titulo, sub, sucio, icono }: { id: Seccion; actual: Seccion; onElegir: (s: Seccion) => void; titulo: string; sub: string; sucio?: boolean; icono?: "grupo" }) {
  return (
    <button type="button" className="g12-indice-item" aria-current={actual === id ? "true" : undefined} onClick={() => onElegir(id)}>
      {icono && <Icono nombre={icono} estilo={{ width: 15, flexShrink: 0 }} />}
      <span className="g12-indice-texto">
        <b>{titulo}</b>
        <small>{sub}</small>
      </span>
      {sucio && <span className="g12-indice-sucio" title="Cambios sin guardar" />}
    </button>
  );
}

function Mover({ que, arriba, abajo, onMover }: { que: string; arriba: boolean; abajo: boolean; onMover: (d: -1 | 1) => void }) {
  return (
    <>
      <button type="button" className="btn icono fantasma chico" disabled={!arriba} aria-label={`Subir ${que}`} style={{ transform: "rotate(180deg)" }} onClick={() => onMover(-1)}>
        <Icono nombre="abajo" />
      </button>
      <button type="button" className="btn icono fantasma chico" disabled={!abajo} aria-label={`Bajar ${que}`} onClick={() => onMover(1)}>
        <Icono nombre="abajo" />
      </button>
    </>
  );
}

function Resumen({
  pais,
  b,
  todos,
  onElegir,
  onAgregar,
  onMover,
  onQuitar,
}: {
  pais: Pais;
  b: GrupoMapaRutas[];
  todos: OplMapaRutas[];
  onElegir: (s: Seccion) => void;
  onAgregar: (nombre: string) => true | void;
  onMover: (id: string, d: -1 | 1) => void;
  onQuitar: (g: GrupoMapaRutas) => void;
}) {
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
          <p>Los OPL cuyas rutas se guardan para el mapa, por grupos. En «Rutas › Por ruta» cada persona elige qué grupos ve, y «Actualizar rutas» lee los de los grupos elegidos.</p>
        </div>
        <div className="g12-comp-cuentas">
          <span className="etiqueta neutra">{n(b.length, "grupo", "grupos")}</span>
          <span className="etiqueta neutra">{n(todos.length, "OPL", "OPL")}</span>
        </div>
      </header>
      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Grupos</h4>
          <span>{b.length ? "Abre uno para agregarle OPL o cambiar los que tiene." : "Ninguno todavía: ponle nombre al primero, por zona o como trabajen."}</span>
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
                      <button type="button" className="mr-abrir" onClick={() => onElegir(`grupo:${g.id}`)}>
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
                      <Mover que={`el grupo ${g.nombre}`} arriba={i > 0} abajo={i < b.length - 1} onMover={(d) => onMover(g.id, d)} />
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
        <form className="cds-cfg-agregar" onSubmit={agregar}>
          <div className="control mr-nombre-grupo">
            <input value={nombre} maxLength={60} placeholder="Nombre del grupo nuevo" aria-label="Nombre del grupo nuevo" onChange={(e) => setNombre(e.target.value)} />
          </div>
          <button type="submit" className="btn secundario">
            <Icono nombre="mas" />
            Agregar grupo
          </button>
        </form>
      </div>
    </div>
  );
}

function SeccionGrupo({
  pais,
  g,
  grupos,
  todos,
  leyendo,
  posicion,
  lleno,
  nuevo,
  esNuevo,
  onNombre,
  onAgregar,
  onCambio,
  onMoverOpl,
  onGrupo,
  onQuitarOpl,
  onMover,
  onQuitar,
}: {
  pais: Pais;
  g: GrupoMapaRutas;
  grupos: GrupoMapaRutas[];
  /** Los OPL de todos los grupos: el color de la paleta va por este orden */
  todos: OplMapaRutas[];
  leyendo: OplEnCamino[];
  posicion: number;
  lleno: boolean;
  nuevo: boolean;
  esNuevo: (code: string) => boolean;
  onNombre: (nombre: string) => void;
  onAgregar: (s: Sugerencia) => void;
  onCambio: (code: string, fn: (o: OplMapaRutas) => OplMapaRutas) => void;
  onMoverOpl: (code: string, d: -1 | 1) => void;
  onGrupo: (code: string, destino: string) => void;
  onQuitarOpl: (code: string) => void;
  onMover: (d: -1 | 1) => void;
  onQuitar: () => void;
}) {
  const buscar = useCallback(async (q: string) => (await rutasDespacho.buscar(q, pais)).opls.map((o) => ({ valor: o.id, cod: o.code, texto: o.nombre })), [pais]);
  // Un grupo recién creado espera sus OPL: el cursor va directo al buscador
  const [vacioAlAbrir] = useState(nuevo && !g.opls.length);
  useEffect(() => {
    if (vacioAlAbrir) document.getElementById("mr-cfg-opl")?.focus({ preventScroll: true });
  }, [vacioAlAbrir]);
  const otros = grupos.length > 1;
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <span className="g12-comp-marca" aria-hidden="true" />
        <div className="g12-seccion-titulo">
          <h2>{g.nombre || "Grupo sin nombre"}</h2>
          <p>{nuevo ? "Grupo nuevo: se guarda al pulsar «Guardar»." : "Con este nombre se elige en «Rutas › Por ruta»."}</p>
        </div>
        <div className="g12-comp-cuentas">
          <span className="etiqueta neutra">{n(g.opls.length, "OPL", "OPL")}</span>
          <Mover que="el grupo" arriba={posicion > 0} abajo={posicion < grupos.length - 1} onMover={onMover} />
          <button type="button" className="btn fantasma chico quitar" onClick={onQuitar}>
            <Icono nombre="quitar" />
            Quitar grupo
          </button>
        </div>
      </header>

      <div className="g12-c-seccion">
        <div className="cds-cfg-campos">
          <div className="campo">
            <label htmlFor="mr-cfg-nombre">Nombre del grupo</label>
            <div className="control">
              <input id="mr-cfg-nombre" value={g.nombre} maxLength={60} placeholder="Lima" onChange={(e) => onNombre(e.target.value)} />
            </div>
          </div>
          <div className="campo">
            <label htmlFor="mr-cfg-opl">
              Agregar OPL <small className="tenue">(al elegirlo queda en el grupo; sigue con el siguiente)</small>
            </label>
            {lleno ? <p className="tenue">Como mucho {MAXIMO} OPL por país.</p> : <Buscador id="mr-cfg-opl" elegido={null} onElegir={onAgregar} minimo={2} seguir buscar={buscar} placeholder="Código o nombre del OPL" />}
          </div>
        </div>
      </div>

      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>OPL del grupo</h4>
          <span>{g.opls.length || leyendo.length ? "Se leen las zonas elegidas. Cada OPL va en un solo grupo." : "Ninguno todavía: búscalo arriba por su código o su nombre."}</span>
        </div>
        {(g.opls.length > 0 || leyendo.length > 0) && (
          <div className="g12-desliza">
            <table className="g12-editor g12-items mr-opls">
              <thead>
                <tr>
                  <th className="nu">#</th>
                  <th>Color</th>
                  <th>OPL</th>
                  <th>Zonas</th>
                  {otros && <th>Grupo</th>}
                  <th />
                </tr>
              </thead>
              <tbody>
                {g.opls.map((o, i) => (
                  <FilaOpl
                    key={o.code}
                    o={o}
                    i={i}
                    total={g.opls.length}
                    color={colorOpl(o.color, todos.indexOf(o))}
                    nuevo={esNuevo(o.code)}
                    grupo={g.id}
                    grupos={otros ? grupos : null}
                    onCambio={(fn) => onCambio(o.code, fn)}
                    onMover={(d) => onMoverOpl(o.code, d)}
                    onGrupo={(destino) => onGrupo(o.code, destino)}
                    onQuitar={() => onQuitarOpl(o.code)}
                  />
                ))}
                {leyendo.map((x, i) => (
                  <tr key={x.code} aria-busy="true">
                    <td className="nu tenue">{g.opls.length + i + 1}</td>
                    <td>
                      <span className="giro-chico tenue" />
                    </td>
                    <td className="tenue">
                      <span className="st-cod">{x.code}</span> {x.nombre}
                    </td>
                    <td className="tenue" colSpan={otros ? 3 : 2}>
                      Leyendo sus zonas…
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

function FilaOpl({
  o,
  i,
  total,
  color,
  nuevo,
  grupo,
  grupos,
  onCambio,
  onMover,
  onGrupo,
  onQuitar,
}: {
  o: OplMapaRutas;
  i: number;
  total: number;
  color: string;
  nuevo: boolean;
  grupo: string;
  /** null: no hay otro grupo al que pasarlo */
  grupos: GrupoMapaRutas[] | null;
  onCambio: (fn: (o: OplMapaRutas) => OplMapaRutas) => void;
  onMover: (d: -1 | 1) => void;
  onGrupo: (destino: string) => void;
  onQuitar: () => void;
}) {
  const notificar = useNotificar();
  const elegir = (zonas: string[]) => {
    if (!zonas.length) return notificar("Deja al menos una zona", "Si no quieres ver este OPL, quítalo del grupo.", "alerta");
    onCambio((x) => ({ ...x, elegidas: zonas.length === x.zonas.length ? null : x.zonas.map((z) => z.mainZone).filter((z) => zonas.includes(z)) }));
  };
  return (
    <tr>
      <td className="nu tenue">{i + 1}</td>
      <td>
        <span className="mr-color">
          <input type="color" title="Su color en el mapa" aria-label={`Color de ${o.nombre}`} value={color} onChange={(e) => onCambio((x) => ({ ...x, color: e.target.value }))} />
          {o.color && (
            <button type="button" className="btn icono fantasma chico" title="Volver al color de la paleta" aria-label={`Volver al color de la paleta en ${o.nombre}`} onClick={() => onCambio((x) => ({ ...x, color: null }))}>
              <Icono nombre="revertir" />
            </button>
          )}
        </span>
      </td>
      <td>
        <span className="st-cod">{o.code}</span> {o.nombre}{" "}
        {nuevo && (
          <span className="etiqueta neutra" title="Se guarda al pulsar «Guardar» y se lee en la próxima actualización de las rutas">
            Nuevo
          </span>
        )}
      </td>
      <td className="mr-opl-zonas" title={o.elegidas ? o.zonas.filter((z) => o.elegidas?.includes(z.mainZone)).map((z) => z.nombre).join("\n") : undefined}>
        {o.zonas.length > 1 ? (
          <DesplegableVarios ancho={380} algunaSiempre etiqueta={`Zonas de ${o.nombre}`} opciones={o.zonas.map((z) => ({ valor: z.mainZone, texto: z.nombre }))} valores={o.elegidas ?? o.zonas.map((z) => z.mainZone)} onCambio={elegir} />
        ) : (
          <span className="tenue">{o.zonas[0]?.nombre ?? "Sin zonas en Ripley"}</span>
        )}
      </td>
      {grupos && (
        <td className="mr-opl-grupo">
          <Desplegable etiqueta={`Grupo de ${o.nombre}`} valor={grupo} opciones={grupos.map((g) => ({ valor: g.id, texto: g.nombre || "Grupo sin nombre" }))} onCambio={(v) => v !== grupo && onGrupo(v)} />
        </td>
      )}
      <td className="acciones">
        <Mover que={o.nombre} arriba={i > 0} abajo={i < total - 1} onMover={onMover} />
        <button type="button" className="btn icono fantasma chico quitar" aria-label={`Quitar ${o.nombre}`} onClick={onQuitar}>
          <Icono nombre="cerrar" />
        </button>
      </td>
    </tr>
  );
}
