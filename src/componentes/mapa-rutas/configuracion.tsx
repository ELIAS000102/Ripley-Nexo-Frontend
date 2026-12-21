"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Buscador, type Sugerencia } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { useNotificar } from "@/componentes/notas";
import { usePreguntar } from "@/componentes/preguntar";
import { NOMBRE_PAIS } from "@/hooks/use-pais";
import { ApiError } from "@/lib/api/cliente";
import { mapaRutas, rutasDespacho, type ConfiguracionMapaRutas, type OplMapaRutas } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { fechaHora } from "@/lib/formato";
import { colorOpl } from "@/lib/mapa-rutas";

/*
 * La configuración del mapa de rutas, con el diseño de la de los reportes: el
 * índice a la izquierda (el resumen y un apartado por OPL) y lo elegido a la
 * derecha. Solo los OPL de aquí se leen al actualizar las rutas; de cada uno,
 * todas sus zonas o solo algunas, y su color en el mapa. Cada país tiene la suya.
 */

type Seccion = "resumen" | `opl:${string}`;
const n = (x: number, uno: string, varios: string) => `${x} ${x === 1 ? uno : varios}`;
const distinto = (a: unknown, c: unknown) => JSON.stringify(a ?? null) !== JSON.stringify(c ?? null);
const MAXIMO = 60;
/** Lo que se guarda de cada OPL (el resto lo resuelve el backend) */
const paraGuardar = (o: OplMapaRutas) => ({ code: o.code, zonas: o.elegidas, color: o.color });
const zonasTexto = (o: OplMapaRutas) => (o.elegidas ? `${o.elegidas.length} de ${n(o.zonas.length, "zona", "zonas")}` : `Todas sus zonas (${o.zonas.length})`);

export function ConfiguracionMapaRutasVista({ pais, ocupado }: { pais: Pais; ocupado: boolean }) {
  const [seccion, setSeccion] = useState<Seccion>("resumen");
  const lectura = useQuery({ queryKey: ["mapa-rutas-config", pais], queryFn: () => mapaRutas.configuracion(pais), staleTime: 0 });
  if (lectura.isError)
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
  return <Editor key={lectura.data.actualizadoEn ?? "nueva"} pais={pais} l={lectura.data} seccion={seccion} setSeccion={setSeccion} ocupado={ocupado} />;
}

function Editor({ pais, l, seccion, setSeccion, ocupado }: { pais: Pais; l: ConfiguracionMapaRutas; seccion: Seccion; setSeccion: (s: Seccion) => void; ocupado: boolean }) {
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const cliente = useQueryClient();
  const [b, setB] = useState<OplMapaRutas[]>(() => structuredClone(l.opls));
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<ReactNode>(null);
  const barra = useRef<HTMLElement>(null);
  const [barraVisible, setBarraVisible] = useState(true);
  const guardadaTexto = useMemo(() => JSON.stringify(l.opls.map(paraGuardar)), [l.opls]);
  const sucia = JSON.stringify(b.map(paraGuardar)) !== guardadaTexto;

  useEffect(() => {
    const el = barra.current;
    if (!el) return;
    const o = new IntersectionObserver(([e]) => setBarraVisible(e.isIntersecting));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  useEffect(() => {
    if (!sucia) return;
    const antes = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", antes);
    return () => removeEventListener("beforeunload", antes);
  }, [sucia]);

  const cambiar = (code: string, fn: (o: OplMapaRutas) => OplMapaRutas) => setB((x) => x.map((o) => (o.code === code ? fn(o) : o)));
  const descartar = () => {
    setB(structuredClone(l.opls));
    setAviso(null);
    if (seccion !== "resumen" && !l.opls.some((o) => `opl:${o.code}` === seccion)) setSeccion("resumen");
  };

  const guardar = async (forzar = false): Promise<void> => {
    setGuardando(true);
    try {
      const r = await mapaRutas.guardar(pais, b.map(paraGuardar), l.actualizadoEn, forzar);
      setAviso(null);
      notificar(`OPL del mapa de ${NOMBRE_PAIS[pais]} guardados`, `${n(r.opls.length, "OPL", "OPL")}. Pulsa «Actualizar rutas» para leer los nuevos.`);
      await cliente.invalidateQueries({ queryKey: ["mapa-rutas-config", pais] });
    } catch (e) {
      const datos = e instanceof ApiError ? (e.datos as { motivo?: string } | null) : null;
      if (e instanceof ApiError && e.status === 409 && datos?.motivo === "version") {
        setGuardando(false);
        if (
          await preguntar(
            "Otra persona guardó la configuración",
            [e.message, "Si guardas la tuya, sus cambios se pierden. Si no, puedes ver su versión (y se pierden los tuyos)."],
            { si: "Guardar la mía encima", no: "Todavía no", peligro: true },
          )
        )
          return guardar(true);
        setAviso(
          <>
            <b>No se guardó:</b> otra persona cambió la configuración. Pulsa «Descartar» y vuelve a abrir la pestaña para ver la suya.
          </>,
        );
        return;
      }
      notificar("No se guardaron los OPL", (e as Error).message, "mal");
    } finally {
      setGuardando(false);
    }
  };

  const agregar = async (s: Sugerencia) => {
    const code = s.cod ?? s.valor;
    if (b.some((o) => o.code === code)) {
      notificar("Ese OPL ya está en el mapa", "", "alerta");
      setSeccion(`opl:${code}`);
      return false;
    }
    const zonas = await rutasDespacho.zonas(s.valor, pais);
    setB((x) => [...x, { code, nombre: s.texto, id: s.valor, zonas, elegidas: null, color: null }]);
    setSeccion(`opl:${code}`);
    if (!zonas.length) notificar("Ese OPL no tiene zonas", "Se guarda igual, pero no tendrá rutas en el mapa.", "alerta");
    return true;
  };
  const quitar = (code: string) => {
    setB((x) => x.filter((o) => o.code !== code));
    setSeccion("resumen");
  };
  const mover = (code: string, d: -1 | 1) =>
    setB((x) => {
      const i = x.findIndex((o) => o.code === code);
      const j = i + d;
      if (i < 0 || j < 0 || j >= x.length) return x;
      const y = [...x];
      [y[i], y[j]] = [y[j], y[i]];
      return y;
    });

  const indice = seccion.startsWith("opl:") ? b.findIndex((o) => `opl:${o.code}` === seccion) : -1;
  const actual = indice >= 0 ? b[indice] : undefined;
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
              `Todavía no hay OPL en el mapa de ${NOMBRE_PAIS[pais]}: agrégalos en «Resumen».`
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
            <Item id="resumen" actual={seccion} onElegir={setSeccion} titulo="Resumen" sub={b.length ? n(b.length, "OPL", "OPL") : "Sin OPL todavía"} sucio={distinto(b.map((o) => o.code), l.opls.map((o) => o.code))} />
          </div>
          {b.length > 0 && (
            <div className="g12-indice-grupo">
              <p>OPL</p>
              {b.map((o, i) => (
                <Item
                  key={o.code}
                  id={`opl:${o.code}`}
                  actual={seccion}
                  onElegir={setSeccion}
                  titulo={o.nombre}
                  sub={`${o.code} · ${zonasTexto(o)}`}
                  color={colorOpl(o.color, i)}
                  sucio={distinto(paraGuardar(o), l.opls.find((x) => x.code === o.code) && paraGuardar(l.opls.find((x) => x.code === o.code)!))}
                />
              ))}
            </div>
          )}
        </nav>
        <div className="g12-config-contenido" key={seccion}>
          {seccion === "resumen" && <Resumen pais={pais} b={b} onElegir={setSeccion} onAgregar={agregar} onQuitar={quitar} />}
          {actual && (
            <SeccionOpl
              o={actual}
              indice={indice}
              guardado={l.opls.find((x) => x.code === actual.code)}
              total={b.length}
              onCambio={(fn) => cambiar(actual.code, fn)}
              onMover={(d) => mover(actual.code, d)}
              onQuitar={() => quitar(actual.code)}
            />
          )}
        </div>
      </div>

      {typeof document !== "undefined" &&
        createPortal(
          <div className={`pendientes${sucia && !barraVisible ? "" : " cerrado"}`} role="region" aria-label="Cambios sin guardar">
            <span>Cambios sin guardar en los OPL del mapa de {NOMBRE_PAIS[pais]}</span>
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

function Item({ id, actual, onElegir, titulo, sub, sucio, color }: { id: Seccion; actual: Seccion; onElegir: (s: Seccion) => void; titulo: string; sub: string; sucio?: boolean; color?: string }) {
  return (
    <button type="button" className="g12-indice-item" aria-current={actual === id ? "true" : undefined} onClick={() => onElegir(id)}>
      {color && <i className="mr-punto" style={{ background: color }} aria-hidden="true" />}
      <span className="g12-indice-texto">
        <b>{titulo}</b>
        <small>{sub}</small>
      </span>
      {sucio && <span className="g12-indice-sucio" title="Cambios sin guardar" />}
    </button>
  );
}

function Resumen({ pais, b, onElegir, onAgregar, onQuitar }: { pais: Pais; b: OplMapaRutas[]; onElegir: (s: Seccion) => void; onAgregar: (s: Sugerencia) => Promise<boolean>; onQuitar: (code: string) => void }) {
  const notificar = useNotificar();
  const [nuevo, setNuevo] = useState<Sugerencia | null>(null);
  const [agregando, setAgregando] = useState(false);
  const lleno = b.length >= MAXIMO;
  const agregar = async () => {
    if (!nuevo) return notificar("Elige un OPL de la lista", "Escribe su código o parte del nombre y elígelo.", "alerta");
    setAgregando(true);
    try {
      if (await onAgregar(nuevo)) setNuevo(null);
    } catch (e) {
      notificar("No se pudieron leer sus zonas", (e as Error).message, "mal");
    } finally {
      setAgregando(false);
    }
  };
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <div className="g12-seccion-titulo">
          <h2>Rutas en el mapa de {NOMBRE_PAIS[pais]}</h2>
          <p>
            Los OPL cuyas rutas se ven en el mapa (el otro país tiene los suyos). Solo estos se leen al pulsar «Actualizar rutas»; de cada uno,
            todas sus zonas o solo las que elijas.
          </p>
        </div>
        <div className="g12-comp-cuentas">
          <span className="etiqueta neutra">{n(b.length, "OPL", "OPL")}</span>
        </div>
      </header>
      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Agregar un OPL</h4>
          <span>Se agrega con todas sus zonas; luego puedes dejar solo algunas.</span>
        </div>
        <div className="cds-cfg-agregar">
          <div style={{ width: 320, maxWidth: "100%" }}>
            <Buscador
              elegido={nuevo}
              onElegir={setNuevo}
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
          <h4>OPL del mapa</h4>
          <span>{b.length ? "Pulsa uno para elegir sus zonas o su color." : "Ninguno todavía: agrega el primero arriba."}</span>
        </div>
        {b.length > 0 && (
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
                {b.map((o, i) => (
                  <tr key={o.code}>
                    <td className="nu tenue">{i + 1}</td>
                    <td>
                      <button type="button" className="g12-enlace" onClick={() => onElegir(`opl:${o.code}`)}>
                        <i className="mr-punto" style={{ background: colorOpl(o.color, i) }} aria-hidden="true" />
                        <span className="st-cod">{o.code}</span> {o.nombre}
                      </button>
                    </td>
                    <td>{zonasTexto(o)}</td>
                    <td className="acciones">
                      <button type="button" className="btn icono fantasma chico quitar" aria-label={`Quitar ${o.nombre}`} onClick={() => onQuitar(o.code)}>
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
  total,
  onCambio,
  onMover,
  onQuitar,
}: {
  o: OplMapaRutas;
  indice: number;
  guardado: OplMapaRutas | undefined;
  total: number;
  onCambio: (fn: (o: OplMapaRutas) => OplMapaRutas) => void;
  onMover: (d: -1 | 1) => void;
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
            OPL {o.code}. {guardado ? "" : "Nuevo: se guarda al pulsar «Guardar» y se lee en la próxima actualización de las rutas."}
          </p>
        </div>
        <div className="g12-comp-cuentas">
          <button type="button" className="btn icono fantasma chico" disabled={indice <= 0} aria-label="Subir" style={{ transform: "rotate(180deg)" }} onClick={() => onMover(-1)}>
            <Icono nombre="abajo" />
          </button>
          <button type="button" className="btn icono fantasma chico" disabled={indice >= total - 1} aria-label="Bajar" onClick={() => onMover(1)}>
            <Icono nombre="abajo" />
          </button>
          <button type="button" className="btn fantasma chico quitar" onClick={onQuitar}>
            <Icono nombre="quitar" />
            Quitar OPL
          </button>
        </div>
      </header>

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
