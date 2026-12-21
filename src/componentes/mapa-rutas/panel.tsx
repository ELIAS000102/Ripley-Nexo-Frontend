"use client";

import { useEffect, useMemo, useRef } from "react";
import type { FotoMapaRutas, RutaFoto } from "@/lib/api/rutas";
import { bonito, colorOpl, dias, enAmbito, semana, type Ubicacion, type Ubicados } from "@/lib/mapa-rutas";

/*
 * Lo que se lista junto al mapa en las vistas de rutas. Sigue al mapa: con todo
 * el país a la vista, todo; con un departamento, una provincia o un distrito
 * abierto, solo lo de ahí.
 *  - Rutas por OPL: los distritos del OPL, por departamento y provincia, con
 *    sus días, última milla, volumen, estado y servicio.
 *  - OPL por rutas: los OPL configurados que llegan, y en un distrito, la
 *    ruta de cada uno.
 */

/** Lo que se mira en el mapa: claves de departamento, provincia (Perú) y distrito */
export interface Ambito {
  dep: string | null;
  prov: string | null;
  sub: string | null;
  /** Cómo se llama, para escribirlo: «Lima», «Huaral», «Miraflores» */
  nombre: string | null;
  /** La provincia de Lima, que se ve con el Callao */
  conCallao?: boolean;
}
export interface Navegar {
  /**
   * Abre un departamento, una provincia y, cuando carguen sus distritos, elige
   * uno (`sub`) o se acerca hasta que quepan todos los de `subs`
   */
  ir: (destino: { dep: string; prov?: string | null; sub?: string | null; subs?: string[] }) => void;
  nombreDep: (clave: string) => string;
}

/** Qué va junto al mapa: lo arma la página con la foto, y el mapa le añade lo que se mira */
export type ContenidoPanel =
  | { tipo: "vacio"; texto: string }
  | { tipo: "opl"; foto: FotoMapaRutas; u: Ubicados; opl: string; encuadrar: boolean; onEncuadrado: () => void }
  | { tipo: "distrito"; foto: FotoMapaRutas; u: Ubicados; onVerOpl: (code: string) => void };

export function PanelRutas({ c, ambito, nav }: { c: ContenidoPanel; ambito: Ambito; nav: Navegar }) {
  if (c.tipo === "vacio") return <p className="mr-vacio">{c.texto}</p>;
  if (c.tipo === "opl") return <PanelOpl key={c.opl} foto={c.foto} u={c.u} opl={c.opl} ambito={ambito} nav={nav} encuadrar={c.encuadrar} onEncuadrado={c.onEncuadrado} />;
  return <PanelDistrito foto={c.foto} u={c.u} ambito={ambito} onVerOpl={c.onVerOpl} />;
}

const nDe = (x: number, uno: string, varios: string) => `${x} ${x === 1 ? uno : varios}`;
const ORDEN = (a: string, b: string) => a.localeCompare(b, "es");

/** Las rutas de un distrito (puede estar en más de una zona o ruta del OPL) */
function DetalleRuta({ r, zona }: { r: RutaFoto; zona: string | undefined }) {
  const volumen = r.volumenMin || r.volumenMax ? `${r.volumenMin ?? "—"} a ${r.volumenMax ?? "—"}` : null;
  return (
    <span className="mr-ruta">
      <span className={`etiqueta ${r.activa ? "bien" : "neutra"}`}>{r.activa ? "Activa" : "Inactiva"}</span>
      <span className="mr-semana" title={`Frecuencia: ${dias(r.frecuencia)}`} aria-label={`Frecuencia: ${dias(r.frecuencia)}`}>
        {semana(r.frecuencia).map((x) => (
          <i key={x.d} className={x.si ? "si" : undefined} title={`${x.nombre}: ${x.si ? "sí" : "no"}`}>
            {x.letra}
          </i>
        ))}
      </span>
      <span className="mr-salto" />
      <span>Última milla {r.ultimaMilla}</span>
      {volumen && <span>{volumen}</span>}
      {r.servicios.length > 0 && <span>{r.servicios.join(", ")}</span>}
      {zona && <span className="mr-zona">{zona}</span>}
    </span>
  );
}

function SinUbicar({ u, ids }: { u: Ubicados; ids: Set<string> }) {
  const lista = u.sinUbicar.filter((s) => ids.has(s.id));
  if (!lista.length) return null;
  return (
    <details className="mr-sin-ubicar">
      <summary>{nDe(lista.length, "distrito sin ubicar en el mapa", "distritos sin ubicar en el mapa")}</summary>
      <p>Ripley los nombra distinto que el mapa. Siguen contando en la lista; para verlos pintados hay que añadir su nombre a los alias.</p>
      <ul>
        {lista.map((s) => (
          <li key={s.id}>
            {s.lugar ? [s.lugar.distrito, s.lugar.provincia, s.lugar.region].filter((x): x is string => !!x).map(bonito).join(" · ") : `Distrito ${s.id}`}
            <small>{s.falta === "region" ? "región no encontrada" : s.falta === "provincia" ? "provincia no encontrada" : "no está en el árbol de regiones"}</small>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function PanelOpl({
  foto,
  u,
  opl,
  ambito,
  nav,
  encuadrar,
  onEncuadrado,
}: {
  foto: FotoMapaRutas;
  u: Ubicados;
  opl: string;
  ambito: Ambito;
  nav: Navegar;
  /** Si el mapa debe ir a donde están sus rutas (la primera vez que se elige) */
  encuadrar: boolean;
  onEncuadrado: () => void;
}) {
  const indice = foto.opls.findIndex((o) => o.code === opl);
  const o = foto.opls[indice];
  const suyas = useMemo(() => foto.rutas.filter((r) => r.opl === opl), [foto, opl]);
  const zonaDe = useMemo(() => new Map((o?.zonas ?? []).map((z) => [z.mainZone, z.nombre])), [o]);

  // Al elegir el OPL, el mapa va a donde están sus rutas: si caben en una provincia (o en Lima y el
  // Callao, que se ven juntos), se acerca a sus distritos; si caben en un departamento, a él
  const yaFue = useRef(!encuadrar);
  useEffect(() => {
    if (yaFue.current) return;
    yaFue.current = true;
    onEncuadrado();
    const destino = destinoDe(suyas.map((r) => u.donde.get(r.distrito)).filter((d) => !!d));
    if (destino) nav.ir(destino);
  }, [suyas, u, nav, onEncuadrado]);

  const enVista = suyas.filter((r) => enAmbito(u.donde.get(r.distrito), ambito));
  // Departamento → provincia → distrito → sus rutas
  const arbol = new Map<string, Map<string, Map<string, RutaFoto[]>>>();
  for (const r of enVista) {
    const d = u.donde.get(r.distrito);
    const dep = d?.dep ?? "";
    const prov = d?.prov ?? "";
    if (!arbol.has(dep)) arbol.set(dep, new Map());
    const p = arbol.get(dep)!;
    if (!p.has(prov)) p.set(prov, new Map());
    const m = p.get(prov)!;
    m.set(r.distrito, [...(m.get(r.distrito) ?? []), r]);
  }
  const distritos = new Set(enVista.map((r) => r.distrito));
  const activos = new Set(enVista.filter((r) => r.activa).map((r) => r.distrito));
  const nombreDe = (id: string, filas: RutaFoto[]) => bonito(foto.lugares[id]?.distrito ?? filas[0].nombre);

  if (!o) return <p className="mr-vacio">Ese OPL ya no está en la foto. Actualiza las rutas o elige otro.</p>;
  return (
    <div className="mr-panel">
      <div className="mr-cab">
        <b>
          <i className="mr-punto" style={{ background: colorOpl(o.color, indice) }} aria-hidden="true" />
          {o.nombre}
        </b>
        <small>
          {o.code} · {nDe(o.zonas.length, "zona", "zonas")}
          {o.leidoEn ? ` · leído el ${new Date(o.leidoEn).toLocaleDateString("es-PE")}` : ""}
        </small>
        {o.error && <small className="mr-error">{o.error}</small>}
      </div>
      <p className="mr-titulo">
        {ambito.nombre ? `En ${ambito.nombre}` : "Todo el país"} · {nDe(distritos.size, "distrito", "distritos")} · {activos.size} {activos.size === 1 ? "activo" : "activos"}
      </p>
      {!enVista.length ? (
        <p className="mr-vacio">{suyas.length ? "Sus rutas no llegan aquí." : "Este OPL no tiene distritos en sus rutas."}</p>
      ) : (
        <ul className="mr-arbol">
          {[...arbol.entries()]
            .sort(([a], [b]) => ORDEN(a ? nav.nombreDep(a) : "~", b ? nav.nombreDep(b) : "~"))
            .map(([dep, provs]) => (
              <li key={dep || "sin"}>
                {!ambito.dep && (
                  <button type="button" className="mr-grupo" disabled={!dep} onClick={() => dep && nav.ir({ dep })}>
                    {dep ? nav.nombreDep(dep) : "Sin ubicar en el mapa"}
                  </button>
                )}
                {[...provs.entries()]
                  .sort(([a], [b]) => ORDEN(a || "~", b || "~"))
                  .map(([prov, dists]) => (
                    <div key={prov || "sin"}>
                      {prov && !ambito.prov && (
                        <button type="button" className="mr-sub-grupo" onClick={() => nav.ir({ dep, prov })}>
                          {prov}
                        </button>
                      )}
                      <ul>
                        {[...dists.entries()]
                          .sort(([a, fa], [b, fb]) => ORDEN(nombreDe(a, fa), nombreDe(b, fb)))
                          .map(([id, filas]) => {
                            const d = u.donde.get(id);
                            return (
                              <li key={id}>
                                <button
                                  type="button"
                                  className={`mr-dist${d?.sub && d.sub === ambito.sub ? " activo" : ""}`}
                                  disabled={!d?.sub}
                                  onClick={() => d?.sub && nav.ir({ dep: d.dep, prov: d.prov, sub: d.sub })}
                                >
                                  <b>{nombreDe(id, filas)}</b>
                                  {filas.map((r) => (
                                    <DetalleRuta key={`${r.mainZone}/${r.mainRoute}`} r={r} zona={filas.length > 1 || o.zonas.length > 1 ? zonaDe.get(r.mainZone) : undefined} />
                                  ))}
                                </button>
                              </li>
                            );
                          })}
                      </ul>
                    </div>
                  ))}
              </li>
            ))}
        </ul>
      )}
      {!ambito.dep && <SinUbicar u={u} ids={new Set(suyas.map((r) => r.distrito))} />}
    </div>
  );
}

/** A dónde ir para ver todos estos distritos de una vez */
function destinoDe(lugares: Ubicacion[]): Parameters<Navegar["ir"]>[0] | null {
  if (!lugares.length) return null;
  const subs = [...new Set(lugares.map((d) => d.sub).filter((s): s is string => !!s))];
  const limaCallao = (d: Ubicacion) => d.dep === "CALLAO" || (d.dep === "LIMA" && d.prov === "Lima");
  if (lugares.every((d) => d.dep === "CALLAO")) return { dep: "CALLAO", subs };
  if (lugares.every(limaCallao)) return { dep: "LIMA", prov: "Lima", subs };
  const deps = new Set(lugares.map((d) => d.dep));
  if (deps.size !== 1) return null;
  const dep = lugares[0].dep;
  const provs = new Set(lugares.map((d) => d.prov));
  // Chile: la región se abre directo en sus comunas
  if (provs.size === 1 && !lugares[0].prov) return { dep, subs };
  return provs.size === 1 ? { dep, prov: lugares[0].prov, subs } : { dep };
}

export function PanelDistrito({ foto, u, ambito, onVerOpl }: { foto: FotoMapaRutas; u: Ubicados; ambito: Ambito; onVerOpl: (code: string) => void }) {
  const enVista = useMemo(() => foto.rutas.filter((r) => enAmbito(u.donde.get(r.distrito), ambito)), [foto, u, ambito]);
  const porOpl = new Map<string, RutaFoto[]>();
  for (const r of enVista) porOpl.set(r.opl, [...(porOpl.get(r.opl) ?? []), r]);
  const opls = foto.opls.map((o, i) => ({ o, i, filas: porOpl.get(o.code) ?? [] })).filter((x) => x.filas.length);
  const lugar = ambito.sub ? enVista[0] && foto.lugares[enVista[0].distrito] : null;

  return (
    <div className="mr-panel">
      <p className="mr-titulo">
        {ambito.nombre ? `OPL que llegan a ${ambito.nombre}` : "OPL configurados en el país"} · {opls.length}
      </p>
      {!ambito.sub && (
        <p className="mr-pista">
          {ambito.dep ? "Elige un distrito en el mapa para ver la ruta de cada OPL." : "Elige un departamento en el mapa: el color dice cuántos OPL llegan a cada zona."}
        </p>
      )}
      {lugar && <p className="mr-pista">Para Ripley: {[lugar.distrito, lugar.provincia, lugar.region].filter((x): x is string => !!x).map(bonito).join(", ")}</p>}
      {!opls.length ? (
        <p className="mr-vacio">Ningún OPL de la configuración llega aquí.</p>
      ) : (
        <ul className="mr-arbol">
          {opls.map(({ o, i, filas }) => {
            const distritos = new Set(filas.map((r) => r.distrito));
            const activos = new Set(filas.filter((r) => r.activa).map((r) => r.distrito));
            const zonaDe = new Map(o.zonas.map((z) => [z.mainZone, z.nombre]));
            return (
              <li key={o.code}>
                <button type="button" className="mr-dist mr-opl" title={`Ver las rutas de ${o.nombre}`} onClick={() => onVerOpl(o.code)}>
                  <b>
                    <i className="mr-punto" style={{ background: colorOpl(o.color, i) }} aria-hidden="true" />
                    {o.nombre}
                  </b>
                  {ambito.sub ? (
                    filas.map((r) => <DetalleRuta key={`${r.mainZone}/${r.mainRoute}`} r={r} zona={zonaDe.get(r.mainZone)} />)
                  ) : (
                    <span className="mr-ruta">
                      <span>{nDe(distritos.size, "distrito", "distritos")}</span>
                      <span>{activos.size} {activos.size === 1 ? "activo" : "activos"}</span>
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {!ambito.dep && <SinUbicar u={u} ids={new Set(foto.rutas.map((r) => r.distrito))} />}
    </div>
  );
}
