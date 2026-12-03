"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Buscador } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { useNotificar } from "@/componentes/notas";
import { usePreguntar } from "@/componentes/preguntar";
import {
  picking,
  reporteCds,
  type CdReporte,
  type ConfiguracionCdsLeida,
  type IdsCdVista,
} from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { fechaHora, nf } from "@/lib/formato";

/*
 * La configuración del Reporte de CDs, con el diseño del G12: el índice a la
 * izquierda (el resumen, los ids de Ripley y un apartado por CD) y la parte
 * elegida a la derecha. Cada país tiene la suya. Al guardar, el backend busca
 * los ids de Ripley de los CDs que no los tengan (su almacén y sus agendas), y
 * las actualizaciones ya piden directo los días de cada agenda.
 */

type Seccion = "resumen" | "ids" | `cd:${string}`;
const NOMBRE_PAIS: Record<Pais, string> = { PE: "Perú", CL: "Chile" };
const nombreCd = (cd: CdReporte) => cd.alias[0] || cd.nombre || cd.code;
const n = (x: number, uno: string, varios: string) => `${x} ${x === 1 ? uno : varios}`;
const distinto = (a: unknown, c: unknown) => JSON.stringify(a ?? null) !== JSON.stringify(c ?? null);
type Aviso = { texto: ReactNode; error?: boolean };

export function ConfiguracionCdsVista({ pais }: { pais: Pais }) {
  // Aquí y no en el editor: al guardar, el editor se vuelve a montar con lo
  // guardado, y el apartado abierto y el aviso de los ids deben seguir.
  const [seccion, setSeccion] = useState<Seccion>("resumen");
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const lectura = useQuery({
    queryKey: ["cds-config", pais],
    queryFn: () => reporteCds.configuracion(pais),
    staleTime: 0,
  });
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
  return (
    <Editor
      key={lectura.data.actualizadoEn ?? "nueva"}
      pais={pais}
      l={lectura.data}
      seccion={seccion}
      setSeccion={setSeccion}
      aviso={aviso}
      setAviso={setAviso}
    />
  );
}

type EditorProps = {
  pais: Pais;
  l: ConfiguracionCdsLeida;
  seccion: Seccion;
  setSeccion: (s: Seccion) => void;
  aviso: Aviso | null;
  setAviso: (a: Aviso | null) => void;
};

function Editor({ pais, l, seccion, setSeccion, aviso, setAviso }: EditorProps) {
  const notificar = useNotificar();
  const cliente = useQueryClient();
  const [b, setB] = useState<CdReporte[]>(() => structuredClone(l.cds));
  const [guardando, setGuardando] = useState(false);
  const barra = useRef<HTMLElement>(null);
  const [barraVisible, setBarraVisible] = useState(true);
  const guardadaTexto = useMemo(() => JSON.stringify(l.cds), [l.cds]);
  const sucia = JSON.stringify(b) !== guardadaTexto;

  const ids = useQuery({ queryKey: ["cds-ids", pais], queryFn: () => reporteCds.ids(pais), staleTime: 0 });
  const idsDe = useMemo(() => new Map((ids.data?.cds ?? []).map((x) => [x.code, x])), [ids.data]);
  // Las jornadas que tiene cada CD en Ripley: las de sus ids guardados o, si no, las de sus agendas
  const [leidas, setLeidas] = useState<Record<string, string[]>>({});
  const jornadasDe = useCallback(
    async (code: string) => {
      const agendas = await cliente.fetchQuery({
        queryKey: ["picking-agendas", pais, code],
        queryFn: () => picking.agendas(code, pais),
      });
      return [...new Set(agendas.map((a) => a.typeOfService?.toUpperCase()).filter((x): x is string => !!x))];
    },
    [cliente, pais],
  );
  const conocidas = (cd: CdReporte) => [
    ...new Set([...cd.jornadas, ...(idsDe.get(cd.code)?.todas ?? []), ...(leidas[cd.code] ?? [])]),
  ];
  const leer = (code: string) => {
    if (leidas[code] || idsDe.get(code)?.todas.length) return;
    setLeidas((t) => ({ ...t, [code]: [] }));
    jornadasDe(code)
      .then((j) => setLeidas((t) => ({ ...t, [code]: j })))
      .catch(() => null);
  };

  const cambiar = (code: string, fn: (cd: CdReporte) => CdReporte) =>
    setB((x) => x.map((cd) => (cd.code === code ? fn(cd) : cd)));

  // La barra de guardar sale abajo cuando la de arriba ya no se ve
  useEffect(() => {
    const el = barra.current;
    if (!el) return;
    const o = new IntersectionObserver(([e]) => setBarraVisible(e.isIntersecting));
    o.observe(el);
    return () => o.disconnect();
  }, []);

  // Avisa antes de salir con cambios sin guardar
  useEffect(() => {
    if (!sucia) return;
    const antes = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", antes);
    return () => removeEventListener("beforeunload", antes);
  }, [sucia]);

  const elegir = (s: Seccion) => {
    setSeccion(s);
    if (s.startsWith("cd:")) leer(s.slice(3));
  };

  const descartar = () => {
    setB(structuredClone(l.cds));
    setAviso(null);
    if (seccion.startsWith("cd:") && !l.cds.some((cd) => `cd:${cd.code}` === seccion)) setSeccion("resumen");
  };

  const guardar = async () => {
    setGuardando(true);
    try {
      const r = await reporteCds.guardar(pais, b);
      const errores = r.ids.errores;
      setAviso(
        errores.length
          ? {
              error: true,
              texto: (
                <>
                  <b>La configuración se guardó, pero no se encontraron los ids de {n(errores.length, "CD", "CDs")}:</b>
                  <ul style={{ paddingLeft: 18, marginTop: 4 }}>
                    {errores.slice(0, 10).map((x, k) => (
                      <li key={k}>{x}</li>
                    ))}
                  </ul>
                  Se vuelven a buscar en la próxima actualización.
                </>
              ),
            }
          : null,
      );
      notificar(
        `CDs de ${NOMBRE_PAIS[pais]} guardados`,
        `${n(r.cds, "CD", "CDs")}${r.ids.buscados ? `; se buscaron los ids de ${n(r.ids.buscados, "CD", "CDs")}` : ""}. La próxima actualización ya la usa.`,
      );
      await Promise.all([
        cliente.invalidateQueries({ queryKey: ["cds-ids", pais] }),
        cliente.invalidateQueries({ queryKey: ["cds-config", pais] }),
      ]);
    } catch (e) {
      notificar("No se guardaron los CDs", (e as Error).message, "mal");
    } finally {
      setGuardando(false);
    }
  };

  const agregar = async (code: string, nombre: string) => {
    if (b.some((cd) => cd.code === code)) {
      notificar("Ese CD ya está en el reporte", "", "alerta");
      setSeccion(`cd:${code}`);
      return false;
    }
    const jornadas = await jornadasDe(code);
    if (!jornadas.length) {
      notificar("Ese almacén no tiene agendas de picking", "Sin agendas no hay nada que mostrar en el reporte.", "alerta");
      return false;
    }
    setLeidas((t) => ({ ...t, [code]: jornadas }));
    setB((x) => [...x, { code, nombre, alias: [], jornadas, libres: [], cruzanFecha: [] }]);
    setSeccion(`cd:${code}`);
    return true;
  };
  const quitar = (code: string) => {
    setB((x) => x.filter((cd) => cd.code !== code));
    setSeccion("resumen");
  };
  const mover = (code: string, d: -1 | 1) =>
    setB((x) => {
      const i = x.findIndex((cd) => cd.code === code);
      const j = i + d;
      if (i < 0 || j < 0 || j >= x.length) return x;
      const y = [...x];
      [y[i], y[j]] = [y[j], y[i]];
      return y;
    });

  const actual = seccion.startsWith("cd:") ? b.find((cd) => `cd:${cd.code}` === seccion) : undefined;

  return (
    <div className="g12-entra g12-config cds-config">
      <section className="bloque g12-estado-barra" ref={barra}>
        <div className="g12-estado">
          {sucia ? <span className="etiqueta alerta">Cambios sin guardar</span> : <span className="etiqueta neutra">Guardada</span>}
          <span className="g12-estado-texto">
            {l.actualizadoEn ? (
              <>
                por <b>{l.actualizadoPor ?? "—"}</b> · {fechaHora(new Date(l.actualizadoEn))}
              </>
            ) : (
              `Todavía no hay CDs configurados en ${NOMBRE_PAIS[pais]}: agrégalos en «Resumen».`
            )}
          </span>
        </div>
        <div className="g12-herramientas">
          <button className="btn fantasma" disabled={!sucia} onClick={descartar}>
            Descartar
          </button>
          <button className="btn primario" disabled={!sucia || guardando} onClick={guardar}>
            {guardando ? <span className="giro-chico" /> : <Icono nombre="check" />}
            {guardando ? "Guardando y buscando ids…" : "Guardar"}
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
        <Indice seccion={seccion} onElegir={elegir} b={b} l={l} idsDe={idsDe} />
        <div className="g12-config-contenido" key={seccion}>
          {seccion === "resumen" && (
            <Resumen pais={pais} b={b} idsDe={idsDe} onElegir={elegir} onAgregar={agregar} onQuitar={quitar} />
          )}
          {seccion === "ids" && (
            <Ids pais={pais} b={b} l={l} idsDe={idsDe} cargando={ids.isLoading} sucia={sucia} />
          )}
          {actual && (
            <SeccionCd
              pais={pais}
              cd={actual}
              guardado={l.cds.find((x) => x.code === actual.code)}
              ids={idsDe.get(actual.code)}
              conocidas={conocidas(actual)}
              leyendo={!!leidas[actual.code] && !leidas[actual.code].length && !idsDe.get(actual.code)?.todas.length}
              posicion={b.indexOf(actual)}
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
            <span>Cambios sin guardar en los CDs de {NOMBRE_PAIS[pais]}</span>
            <button className="btn fantasma chico" onClick={descartar}>
              Descartar
            </button>
            <button className="btn primario chico" disabled={guardando} onClick={guardar}>
              Guardar
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}

/* ───────── El índice, como en el G12 ───────── */
function Item({
  id,
  actual,
  onElegir,
  titulo,
  sub,
  alerta,
  alertaTexto,
  sucio,
}: {
  id: Seccion;
  actual: Seccion;
  onElegir: (s: Seccion) => void;
  titulo: string;
  sub: string;
  alerta?: number;
  alertaTexto?: string;
  sucio?: boolean;
}) {
  return (
    <button type="button" className="g12-indice-item" aria-current={actual === id ? "true" : undefined} onClick={() => onElegir(id)}>
      <span className="g12-indice-texto">
        <b>{titulo}</b>
        <small>{sub}</small>
      </span>
      {alerta ? (
        <span className="g12-indice-alerta" title={alertaTexto}>
          {alerta}
        </span>
      ) : null}
      {sucio && <span className="g12-indice-sucio" title="Cambios sin guardar" />}
    </button>
  );
}

function Indice({
  seccion,
  onElegir,
  b,
  l,
  idsDe,
}: {
  seccion: Seccion;
  onElegir: (s: Seccion) => void;
  b: CdReporte[];
  l: ConfiguracionCdsLeida;
  idsDe: Map<string, IdsCdVista>;
}) {
  const item = { actual: seccion, onElegir };
  const jornadas = b.reduce((s, cd) => s + cd.jornadas.length, 0);
  const conIds = b.filter((cd) => idsDe.get(cd.code)?.vigentes).length;
  return (
    <nav className="bloque g12-indice" aria-label="Secciones de la configuración">
      <div className="g12-indice-grupo">
        <Item
          {...item}
          id="resumen"
          titulo="Resumen"
          sub={b.length ? `${n(b.length, "CD", "CDs")} · ${n(jornadas, "jornada", "jornadas")}` : "Sin CDs todavía"}
          sucio={distinto(
            b.map((cd) => cd.code),
            l.cds.map((cd) => cd.code),
          )}
        />
        <Item
          {...item}
          id="ids"
          titulo="Ids de Ripley"
          sub={b.length ? `${conIds} de ${b.length} con sus ids guardados` : "Sin CDs todavía"}
          alerta={b.length - conIds}
          alertaTexto="CDs sin ids guardados (o de otras jornadas): se buscan al guardar o en la próxima actualización"
        />
      </div>
      {b.length > 0 && (
        <div className="g12-indice-grupo">
          <p>Centros de distribución</p>
          {b.map((cd) => (
            <Item
              key={cd.code}
              {...item}
              id={`cd:${cd.code}`}
              titulo={nombreCd(cd)}
              sub={`${cd.code} · ${n(cd.jornadas.length, "jornada", "jornadas")}`}
              sucio={distinto(
                cd,
                l.cds.find((x) => x.code === cd.code),
              )}
            />
          ))}
        </div>
      )}
    </nav>
  );
}

/* ───────── Los ids de un CD, en una etiqueta ───────── */
function EtiquetaIds({ ids }: { cd?: CdReporte; ids: IdsCdVista | undefined }) {
  if (!ids?.guardados)
    return (
      <span className="etiqueta neutra" title="Se buscan al guardar o en la próxima actualización">
        Sin ids
      </span>
    );
  if (!ids.vigentes)
    return (
      <span className="etiqueta alerta" title="Son de otras jornadas o de hace más de una semana: se vuelven a buscar">
        Por renovar
      </span>
    );
  return (
    <span
      className="etiqueta bien"
      title={`${n(ids.agendas.length, "agenda", "agendas")} · buscados el ${ids.consultadoEn ? fechaHora(new Date(ids.consultadoEn)) : "—"}`}
    >
      Ids guardados
    </span>
  );
}

/* ───────── Resumen: todos los CDs, y agregar uno ───────── */
function Resumen({
  pais,
  b,
  idsDe,
  onElegir,
  onAgregar,
  onQuitar,
}: {
  pais: Pais;
  b: CdReporte[];
  idsDe: Map<string, IdsCdVista>;
  onElegir: (s: Seccion) => void;
  onAgregar: (code: string, nombre: string) => Promise<boolean>;
  onQuitar: (code: string) => void;
}) {
  const notificar = useNotificar();
  const almacenes = useQuery({ queryKey: ["picking-almacenes", pais], queryFn: () => picking.almacenes(pais) });
  const [nuevo, setNuevo] = useState<{ valor: string; cod?: string; texto: string } | null>(null);
  const [agregando, setAgregando] = useState(false);
  const agregar = async () => {
    if (!nuevo) return notificar("Elige un almacén de la lista", "Escribe su código o parte del nombre y elígelo.", "alerta");
    setAgregando(true);
    try {
      if (await onAgregar(nuevo.valor, nuevo.texto)) setNuevo(null);
    } catch (e) {
      notificar("No se pudieron leer sus agendas", (e as Error).message, "mal");
    } finally {
      setAgregando(false);
    }
  };
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <div className="g12-seccion-titulo">
          <h2>Reporte de CDs de {NOMBRE_PAIS[pais]}</h2>
          <p>
            Qué almacenes y qué jornadas de picking forman el reporte de este país (el otro país tiene los suyos). El primer alias es el
            nombre del CD en el reporte; Nora usa todos para reconocerlo. Al guardar se buscan los ids de Ripley de cada CD, para que la
            actualización pida directo los días de cada agenda.
          </p>
        </div>
        <div className="g12-comp-cuentas">
          <span className="etiqueta neutra">{n(b.length, "CD", "CDs")}</span>
        </div>
      </header>
      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Agregar un CD</h4>
          <span>Se agrega con todas las jornadas que tiene en Ripley; luego quitas las que no van.</span>
        </div>
        <div className="cds-cfg-agregar">
          <div style={{ width: 320, maxWidth: "100%" }}>
            <Buscador
              elegido={nuevo}
              onElegir={setNuevo}
              opciones={(almacenes.data ?? []).map((a) => ({ valor: a.code, cod: a.code, texto: a.name }))}
              placeholder="Busca el almacén: 20026 o fulfillment"
            />
          </div>
          <button type="button" className="btn secundario" onClick={agregar} disabled={agregando || b.length >= 10}>
            {agregando ? <span className="giro-chico" /> : <Icono nombre="mas" />}
            Agregar CD
          </button>
          {b.length >= 10 && <span className="tenue">Como mucho 10 CDs por país.</span>}
        </div>
      </div>
      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Centros de distribución</h4>
          <span>{b.length ? "En el orden del reporte. Pulsa uno para editarlo." : "Ninguno todavía: agrega el primero arriba."}</span>
        </div>
        {b.length > 0 && (
          <div className="g12-desliza">
            <table className="g12-editor">
              <thead>
                <tr>
                  <th className="nu">#</th>
                  <th>CD</th>
                  <th>Jornadas del reporte</th>
                  <th>Alias</th>
                  <th>Ids</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {b.map((cd, i) => (
                  <tr key={cd.code}>
                    <td className="nu tenue">{i + 1}</td>
                    <td>
                      <button type="button" className="g12-enlace" onClick={() => onElegir(`cd:${cd.code}`)}>
                        <span className="st-cod">{cd.code}</span> {nombreCd(cd)}
                      </button>
                    </td>
                    <td>{cd.jornadas.join(", ")}</td>
                    <td className="tenue">{cd.alias.join(", ") || "—"}</td>
                    <td>
                      <EtiquetaIds cd={cd} ids={idsDe.get(cd.code)} />
                    </td>
                    <td className="acciones">
                      <button type="button" className="btn icono fantasma chico quitar" aria-label={`Quitar ${nombreCd(cd)}`} onClick={() => onQuitar(cd.code)}>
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

/* ───────── Un CD: nombre y alias, jornadas, reglas de Nora y sus ids ───────── */
function SeccionCd({
  pais,
  cd,
  guardado,
  ids,
  conocidas,
  leyendo,
  posicion,
  total,
  onCambio,
  onMover,
  onQuitar,
}: {
  pais: Pais;
  cd: CdReporte;
  guardado: CdReporte | undefined;
  ids: IdsCdVista | undefined;
  conocidas: string[];
  leyendo: boolean;
  posicion: number;
  total: number;
  onCambio: (fn: (cd: CdReporte) => CdReporte) => void;
  onMover: (d: -1 | 1) => void;
  onQuitar: () => void;
}) {
  const notificar = useNotificar();
  const cliente = useQueryClient();
  const [alias, setAlias] = useState("");
  const [olvidando, setOlvidando] = useState(false);

  const alternarJornada = (j: string) =>
    onCambio((x) => {
      const tiene = x.jornadas.includes(j);
      if (tiene && x.jornadas.length === 1) {
        notificar("Cada CD necesita al menos una jornada", "Si no quieres verlo, quítalo del reporte.", "alerta");
        return x;
      }
      const jornadas = tiene ? x.jornadas.filter((y) => y !== j) : [...x.jornadas, j];
      return { ...x, jornadas, libres: x.libres.filter((y) => jornadas.includes(y)), cruzanFecha: x.cruzanFecha.filter((y) => jornadas.includes(y)) };
    });
  const alternarEn = (campo: "libres" | "cruzanFecha", j: string) =>
    onCambio((x) => ({ ...x, [campo]: x[campo].includes(j) ? x[campo].filter((y) => y !== j) : [...x[campo], j] }));
  const agregarAlias = () => {
    const v = alias.trim();
    if (!v) return;
    if (!cd.alias.some((a) => a.toLowerCase() === v.toLowerCase())) onCambio((x) => ({ ...x, alias: [...x.alias, v] }));
    setAlias("");
  };
  const otrasJornadas = !!guardado && distinto([...guardado.jornadas].sort(), [...cd.jornadas].sort());

  const olvidar = async () => {
    setOlvidando(true);
    try {
      await reporteCds.olvidarIds(pais, [cd.code]);
      notificar("Ids olvidados", `Los de ${nombreCd(cd)} se buscan otra vez al guardar o en la próxima actualización.`);
      await cliente.invalidateQueries({ queryKey: ["cds-ids", pais] });
    } catch (e) {
      notificar("No se pudieron olvidar", (e as Error).message, "mal");
    } finally {
      setOlvidando(false);
    }
  };

  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <span className="g12-comp-marca" aria-hidden="true" />
        <div className="g12-seccion-titulo">
          <h2>{nombreCd(cd)}</h2>
          <p>
            Almacén {cd.code}
            {cd.nombre && cd.nombre !== nombreCd(cd) ? ` · ${cd.nombre}` : ""}. {guardado ? "" : "Nuevo: se guarda al pulsar «Guardar»."}
          </p>
        </div>
        <div className="g12-comp-cuentas">
          <EtiquetaIds cd={cd} ids={ids} />
          <button type="button" className="btn icono fantasma chico" disabled={posicion <= 0} aria-label="Subir en el reporte" style={{ transform: "rotate(180deg)" }} onClick={() => onMover(-1)}>
            <Icono nombre="abajo" />
          </button>
          <button type="button" className="btn icono fantasma chico" disabled={posicion >= total - 1} aria-label="Bajar en el reporte" onClick={() => onMover(1)}>
            <Icono nombre="abajo" />
          </button>
          <button type="button" className="btn fantasma chico quitar" onClick={onQuitar}>
            <Icono nombre="quitar" />
            Quitar CD
          </button>
        </div>
      </header>

      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Nombre y alias</h4>
          <span>El primer alias es su nombre en el reporte (columna CEDI). Nora reconoce el CD por cualquiera, sin distinguir mayúsculas.</span>
        </div>
        <div className="cds-cfg-campos">
          <div className="campo">
            <label htmlFor="cds-nombre">Nombre</label>
            <div className="control">
              <input id="cds-nombre" value={cd.nombre} maxLength={80} onChange={(e) => onCambio((x) => ({ ...x, nombre: e.target.value }))} />
            </div>
          </div>
          <div className="campo">
            <label htmlFor="cds-alias">Alias</label>
            <div className="config-alias">
              {cd.alias.map((a, k) => (
                <span className="alias" key={a}>
                  {k === 0 && <Icono nombre="check" estilo={{ width: 11, height: 11 }} />}
                  {a}
                  <button type="button" aria-label={`Quitar el alias ${a}`} onClick={() => onCambio((x) => ({ ...x, alias: x.alias.filter((_, i) => i !== k) }))}>
                    <Icono nombre="cerrar" estilo={{ width: 11, height: 11 }} />
                  </button>
                </span>
              ))}
              <input
                id="cds-alias"
                className="alias-nuevo"
                placeholder="Agregar alias"
                value={alias}
                onChange={(e) => setAlias(e.target.value)}
                onBlur={agregarAlias}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  agregarAlias();
                }}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Jornadas del reporte</h4>
          <span>
            Las de sus agendas de picking en Ripley. Solo las marcadas se consultan; las demás se nombran en el aviso del reporte.
            {otrasJornadas ? " Cambiaste las jornadas: sus ids se vuelven a buscar al guardar." : ""}
          </span>
        </div>
        <div className="config-jornadas cds-cfg-chips" role="group" aria-label={`Jornadas de ${nombreCd(cd)}`}>
          {conocidas.map((j) => (
            <button type="button" key={j} className="jornada" aria-pressed={cd.jornadas.includes(j)} onClick={() => alternarJornada(j)}>
              {cd.jornadas.includes(j) && <Icono nombre="check" estilo={{ width: 13, height: 13 }} />}
              {j}
            </button>
          ))}
          {leyendo && <span className="giro-chico" aria-label="Leyendo sus jornadas en Ripley" />}
        </div>
      </div>

      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Reglas de Nora</h4>
          <span>Entre qué jornadas reasigna capacidad sin pedir permiso, y cuáles pueden pasar de un día a otro.</span>
        </div>
        <div className="cds-cfg-reglas">
          <div className="campo">
            <label>Reasigna sin permiso</label>
            <div className="config-jornadas cds-cfg-chips" role="group" aria-label="Jornadas que se reasignan sin permiso">
              {cd.jornadas.map((j) => (
                <button type="button" key={j} className="jornada" aria-pressed={cd.libres.includes(j)} onClick={() => alternarEn("libres", j)}>
                  {cd.libres.includes(j) && <Icono nombre="check" estilo={{ width: 13, height: 13 }} />}
                  {j}
                </button>
              ))}
            </div>
          </div>
          <div className="campo">
            <label>Cruzan de fecha</label>
            <div className="config-jornadas cds-cfg-chips" role="group" aria-label="Jornadas que pueden cruzar de fecha">
              {cd.jornadas.map((j) => (
                <button type="button" key={j} className="jornada" aria-pressed={cd.cruzanFecha.includes(j)} onClick={() => alternarEn("cruzanFecha", j)}>
                  {cd.cruzanFecha.includes(j) && <Icono nombre="check" estilo={{ width: 13, height: 13 }} />}
                  {j}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Ids de Ripley</h4>
          <span>
            {ids?.guardados
              ? `Buscados el ${ids.consultadoEn ? fechaHora(new Date(ids.consultadoEn)) : "—"}: la actualización pide directo los días de cada agenda.`
              : "Todavía no: se buscan al guardar la configuración (o en la próxima actualización)."}
          </span>
        </div>
        {ids?.guardados ? (
          <div className="g12-desliza">
            <table className="g12-editor">
              <thead>
                <tr>
                  <th>Jornada</th>
                  <th>Agenda de picking</th>
                  <th>Estado</th>
                </tr>
              </thead>
              <tbody>
                {ids.agendas.map((a) => (
                  <tr key={`${a.jornada}-${a.nombre}`}>
                    <td>
                      <b>{a.jornada}</b>
                    </td>
                    <td>{a.nombre}</td>
                    <td>{a.activa ? <span className="etiqueta bien">Activa</span> : <span className="etiqueta neutra">Inactiva</span>}</td>
                  </tr>
                ))}
                {ids.sinCapacidad.map((a) => (
                  <tr key={`sc-${a.agenda}`}>
                    <td>{a.jornada ?? "—"}</td>
                    <td>{a.agenda}</td>
                    <td>
                      <span className="etiqueta mal" title="Sin capacidad en este almacén o sin servicio: no se consulta">
                        Sin capacidad
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {ids.excluidas.length > 0 && (
              <p className="tenue" style={{ padding: "8px 16px", fontSize: 12.5 }}>
                Fuera del reporte (no se consultan): {ids.excluidas.join(", ")}.
              </p>
            )}
          </div>
        ) : null}
        {ids?.guardados && (
          <div className="cds-cfg-agregar">
            <button type="button" className="btn fantasma chico" disabled={olvidando} onClick={olvidar}>
              <Icono nombre="recargar" />
              Volver a buscarlos
            </button>
            <span className="tenue">Si en Ripley se creó o se rehízo una agenda de este CD.</span>
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────── Ids de Ripley: cuántos CDs los tienen, y olvidarlos ───────── */
function Ids({
  pais,
  b,
  l,
  idsDe,
  cargando,
  sucia,
}: {
  pais: Pais;
  b: CdReporte[];
  l: ConfiguracionCdsLeida;
  idsDe: Map<string, IdsCdVista>;
  cargando: boolean;
  sucia: boolean;
}) {
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const cliente = useQueryClient();
  const [trabajando, setTrabajando] = useState(false);
  const guardados = l.cds.filter((cd) => idsDe.get(cd.code)?.vigentes).length;
  const pct = l.cds.length ? Math.round((guardados / l.cds.length) * 100) : 0;
  const agendas = l.cds.reduce((s, cd) => s + (idsDe.get(cd.code)?.agendas.length ?? 0), 0);
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <div className="g12-seccion-titulo">
          <h2>Ids de Ripley</h2>
          <p>
            El almacén de cada CD, sus agendas de picking y la capacidad de cada una se buscan una vez y se guardan: la actualización
            pide directo los días de cada agenda, sin el catálogo de servicios ni dos búsquedas por CD.
          </p>
        </div>
      </header>
      <div className="g12-conexiones">
        <section className="bloque g12-conexion">
          <div className="g12-conexion-cab">
            <span className="g12-conexion-icono" aria-hidden="true">
              #
            </span>
            <div>
              <b>Ids guardados</b>
              <small>{NOMBRE_PAIS[pais]}: los del otro país van aparte</small>
            </div>
          </div>
          {cargando ? (
            <div className="esqueleto" style={{ height: 20 }} />
          ) : l.cds.length ? (
            <>
              <div className="g12-ids-barra" role="img" aria-label={`${pct}% con ids`}>
                <span style={{ width: `${pct}%` }} />
              </div>
              <div className="g12-conexion-sub">
                <b>{guardados}</b> de {n(l.cds.length, "CD guardado", "CDs guardados")} con sus ids · <b>{nf(agendas)}</b> agendas.
                {guardados < l.cds.length ? " Los demás se buscan en la próxima actualización." : ""}
                {sucia ? " Lo que cambiaste se busca al guardar." : ""}
              </div>
            </>
          ) : (
            <div className="g12-conexion-sub">Todavía no hay CDs guardados en este país.</div>
          )}
          <div className="g12-conexion-acciones">
            <button
              className="btn fantasma chico"
              disabled={trabajando || !l.cds.some((cd) => idsDe.get(cd.code)?.guardados)}
              onClick={async () => {
                const ok = await preguntar(
                  "Volver a buscar los ids",
                  [
                    `Se olvidan los ids de Ripley de todos los CDs de ${NOMBRE_PAIS[pais]}.`,
                    "La próxima actualización los vuelve a buscar: tardará un poco más, una sola vez.",
                    "Úsalo si en Ripley se crearon, borraron o rehicieron agendas de picking de los CDs.",
                  ],
                  { si: "Volver a buscarlos", peligro: true },
                );
                if (!ok) return;
                setTrabajando(true);
                try {
                  const x = await reporteCds.olvidarIds(pais);
                  notificar(`Ids olvidados (${x.olvidados})`, "Se buscan otra vez en la próxima actualización.");
                  await cliente.invalidateQueries({ queryKey: ["cds-ids", pais] });
                } catch (e) {
                  notificar("No se pudieron olvidar", (e as Error).message, "mal");
                } finally {
                  setTrabajando(false);
                }
              }}
            >
              <Icono nombre="recargar" />
              Volver a buscar los ids
            </button>
          </div>
          <details className="g12-ayuda">
            <summary>¿Cuándo se vuelven a buscar?</summary>
            <p>
              Al guardar se buscan los de los CDs nuevos o con otras jornadas. Además, se renuevan solos pasada una semana (por si el
              almacén tiene agendas nuevas) y cuando una agenda guardada da error al pedir sus días. En «Solicitudes», la columna «Ids» dice
              qué peticiones usaron los guardados.
            </p>
          </details>
        </section>
      </div>
      {b.length > 0 && (
        <div className="g12-c-seccion">
          <div className="g12-c-seccion-cab">
            <h4>Por CD</h4>
            <span>Lo guardado de cada uno.</span>
          </div>
          <div className="g12-desliza">
            <table className="g12-editor">
              <thead>
                <tr>
                  <th>CD</th>
                  <th>Ids</th>
                  <th>Agendas</th>
                  <th>Buscados</th>
                </tr>
              </thead>
              <tbody>
                {b.map((cd) => {
                  const x = idsDe.get(cd.code);
                  return (
                    <tr key={cd.code}>
                      <td>
                        <span className="st-cod">{cd.code}</span> {nombreCd(cd)}
                      </td>
                      <td>
                        <EtiquetaIds cd={cd} ids={x} />
                      </td>
                      <td>{x?.guardados ? x.agendas.map((a) => a.jornada).join(", ") || "—" : "—"}</td>
                      <td className="tenue">{x?.consultadoEn ? fechaHora(new Date(x.consultadoEn)) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
