"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Flotante, navegarConFlechas, useFlotante } from "@/componentes/flotante";
import { Icono } from "@/componentes/icono";
import { useNotificar } from "@/componentes/notas";
import { mapaRutas, type FotoMapaRutas, type OplFoto, type RutaFoto, type TipoLugar } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { bonito, colorOpl, dias, enAmbito, nActivos, nDistritos, semana, type Ubicacion, type Ubicados } from "@/lib/mapa-rutas";

/*
 * Lo que se lista junto al mapa en las vistas de rutas. Sigue al mapa: con todo
 * el país a la vista, todo; con un departamento, una provincia o un distrito
 * abierto, solo lo de ahí. Arriba, el camino hasta lo que se mira («Todo el
 * país › Lima › Lima y Callao › Miraflores»): cada paso vuelve a él, y la
 * flecha sube uno.
 *  - Por OPL: los distritos del OPL buscado (de las zonas elegidas), por
 *    zona (con su color del mapa) y, dentro de cada una, por departamento o
 *    provincia, con sus días, última milla, volumen, servicio y estado. Un
 *    distrito que está en más de una zona sale en cada una, marcado con las
 *    otras («También en…»), y en el mapa va a rayas con sus colores. Elegir un
 *    distrito (en el mapa o en la lista) solo resalta su ruta: las demás siguen.
 *  - Por ruta: se busca un distrito (en la barra o en el mapa) y salen los OPL que
 *    llegan con su ruta, en una sección por grupo. Sin distrito, los grupos elegidos;
 *    al abrir uno, solo sus OPL, con un botón para volver a los grupos. Ese
 *    botón no mueve el mapa, y moverse por el mapa no cierra el grupo. Nada lleva a otra pestaña con un clic: cada OPL (o
 *    cada ruta, en un distrito) tiene su menú «⋯» con «Ver detalle», que abre
 *    en «Por OPL» todas las rutas de ese OPL (de la zona de esa ruta, si
 *    es una ruta) y lleva el mapa a ellas.
 *    Junto al camino, «Exportar provincia» (o departamento, distrito, región, comuna:
 *    lo que se mire) descarga en Excel las rutas que se ven ahí.
 * Cada OPL se nombra con su código delante, como en el buscador.
 */

/** Lo que se mira en el mapa: claves de departamento, provincia (Perú) y distrito */
export interface Ambito {
  dep: string | null;
  prov: string | null;
  sub: string | null;
  /** Cómo se llama, para escribirlo: «Lima», «Huaral», «Miraflores» */
  nombre: string | null;
}
export type Destino = { dep: string; prov?: string | null; sub?: string | null; subs?: string[] };
export interface Navegar {
  /**
   * Abre un departamento, una provincia y, cuando carguen sus distritos, elige
   * uno (`sub`) o se acerca hasta que quepan todos los de `subs`
   */
  ir: (destino: Destino) => void;
  /** Vuelve a todo el país */
  todo: () => void;
  nombreDep: (clave: string) => string;
}
/** Un paso del camino hasta lo que se mira; el último es donde se está (sin `ir`) */
export interface Miga {
  texto: string;
  ir?: () => void;
}

/** Qué va junto al mapa: lo arma la página con la foto, y el mapa le añade lo que se mira */
export type ContenidoPanel =
  | { tipo: "vacio"; texto: string }
  | {
      tipo: "opl";
      foto: FotoMapaRutas;
      u: Ubicados;
      opl: string;
      /** Solo estas zonas (null = todas) */
      zonas: string[] | null;
      /** El OPL y sus zonas: si cambia, el panel empieza de nuevo */
      clave: string;
      /** Si el mapa debe ir a donde están sus rutas (la primera vez que se busca) */
      encuadrar: boolean;
      onEncuadrado: () => void;
      onReleer: () => void;
      ocupado: boolean;
      /** El color de cada zona en el mapa */
      colorZona: (mainZone: string) => string;
    }
  | {
      tipo: "distrito";
      /** Con un grupo abierto, solo lo de sus OPL */
      foto: FotoMapaRutas;
      u: Ubicados;
      /** Los grupos que ve esta persona (null si no se pudieron leer: se listan los OPL sin agrupar) */
      grupos: GrupoPanel[] | null;
      abierto: GrupoPanel | null;
      /** Abre un grupo, o vuelve a la lista de grupos (null) */
      onGrupo: (id: string | null) => void;
      onVerOpl: VerOpl;
    };
export interface GrupoPanel {
  id: string;
  nombre: string;
  /** Los códigos de sus OPL */
  codes: string[];
}
/** Pasa a «Por OPL»: `zona` para ver solo esa; `todas` para que el mapa vaya a todas sus rutas (si no, se queda donde está) */
export type VerOpl = (code: string, como: { zona?: string; todas: boolean }) => void;
type ContenidoOpl = Extract<ContenidoPanel, { tipo: "opl" }>;
type ContenidoDistrito = Extract<ContenidoPanel, { tipo: "distrito" }>;

/** Lo que se mira en el mapa: `lugar`, sin contar el distrito elegido; `yendo`, si está por elegirse uno pedido desde el panel */
interface Mirada {
  ambito: Ambito;
  lugar: Ambito;
  yendo: boolean;
}

export function PanelRutas({ c, ambito, lugar, yendo, nav, migas }: Mirada & { c: ContenidoPanel; nav: Navegar; migas: Miga[] }) {
  if (c.tipo === "vacio") return <p className="mr-vacio">{c.texto}</p>;
  if (c.tipo === "opl") return <PanelOpl key={c.clave} c={c} ambito={ambito} lugar={lugar} yendo={yendo} nav={nav} migas={migas} />;
  if (c.grupos && !c.abierto && !ambito.sub) return <PanelGrupos c={c} grupos={c.grupos} ambito={ambito} migas={migas} />;
  return <PanelDistrito key={c.abierto?.id ?? ""} c={c} ambito={ambito} migas={migas} />;
}

const nDe = (x: number, uno: string, varios: string) => `${x} ${x === 1 ? uno : varios}`;
const ORDEN = (a: string, b: string) => a.localeCompare(b, "es");
const activosDe = (filas: RutaFoto[]) => new Set(filas.filter((r) => r.activa).map((r) => r.distrito)).size;

const TIPO_LUGAR: Record<TipoLugar, { texto: string; de: string }> = {
  departamento: { texto: "departamento", de: "del departamento" },
  provincia: { texto: "provincia", de: "de la provincia" },
  distrito: { texto: "distrito", de: "del distrito" },
  region: { texto: "región", de: "de la región" },
  comuna: { texto: "comuna", de: "de la comuna" },
};
const tipoDe = (a: Ambito, pais: Pais): TipoLugar => (a.sub ? (pais === "CL" ? "comuna" : "distrito") : a.prov ? "provincia" : pais === "CL" ? "region" : "departamento");

/** Descarga en Excel las rutas que se ven (`filas`) del lugar abierto en el mapa; su nombre dice qué lugar es */
function ExportarLugar({ ambito, pais, filas, grupo }: { ambito: Ambito; pais: Pais; filas: RutaFoto[]; grupo: string | null }) {
  const notificar = useNotificar();
  const [bajando, setBajando] = useState(false);
  if (!ambito.dep || !ambito.nombre || !filas.length) return null;
  const nombre = ambito.nombre;
  const tipo = tipoDe(ambito, pais);
  const rutas = nDe(filas.length, "ruta", "rutas");
  const exportar = async () => {
    setBajando(true);
    try {
      await mapaRutas.exportarLugar(pais, { tipo, nombre, distritos: [...new Set(filas.map((r) => r.distrito))], opls: [...new Set(filas.map((r) => r.opl))] });
      notificar(`Rutas ${TIPO_LUGAR[tipo].de} exportadas`, `${nombre}: ${rutas}${grupo ? ` del grupo «${grupo}»` : ""}.`);
    } catch (e) {
      notificar("No se exportaron las rutas", (e as Error).message, "mal");
    } finally {
      setBajando(false);
    }
  };
  return (
    <button type="button" className="btn secundario chico mr-exportar" disabled={bajando} onClick={exportar} title={`Descarga en Excel ${rutas} de ${nombre}${grupo ? `, solo del grupo «${grupo}»` : ""}`}>
      {bajando ? <span className="giro-chico" /> : <Icono nombre="bajar" />}
      Exportar {TIPO_LUGAR[tipo].texto}
    </button>
  );
}

/** El camino hasta lo que se mira, con una flecha para subir un nivel y, a la derecha, lo que se puede hacer con ese lugar */
function Migas({ migas, children }: { migas: Miga[]; children?: ReactNode }) {
  if (migas.length < 2) return null;
  const atras = migas[migas.length - 2];
  return (
    <nav className="mr-migas" aria-label="Dónde estás en el mapa">
      <button type="button" className="btn secundario icono chico" title={`Volver a ${atras.texto}`} aria-label={`Volver a ${atras.texto}`} onClick={atras.ir}>
        <Icono nombre="izquierda" />
      </button>
      <ol>
        {migas.map((m, i) =>
          i < migas.length - 1 && m.ir ? (
            <li key={i}>
              <button type="button" onClick={m.ir}>
                {m.texto}
              </button>
            </li>
          ) : (
            <li key={i} aria-current={i === migas.length - 1 ? "location" : undefined}>
              <span>{m.texto}</span>
            </li>
          ),
        )}
      </ol>
      {children}
    </nav>
  );
}

function Estado({ activa }: { activa: boolean }) {
  return <span className={`etiqueta ${activa ? "bien" : "neutra"}`}>{activa ? "Activa" : "Inactiva"}</span>;
}

/** Una ruta de un distrito: sus días y lo demás en una línea; `estado` si no va junto al nombre */
function DetalleRuta({ r, zona, estado }: { r: RutaFoto; zona?: string; estado?: boolean }) {
  const volumen = r.volumenMin || r.volumenMax ? `${r.volumenMin ?? "—"} a ${r.volumenMax ?? "—"}` : null;
  return (
    <span className="mr-ruta">
      <span className="mr-semana" title={`Frecuencia: ${dias(r.frecuencia)}`} aria-label={`Frecuencia: ${dias(r.frecuencia)}`}>
        {semana(r.frecuencia).map((x) => (
          <i key={x.d} className={x.si ? "si" : undefined} title={`${x.nombre}: ${x.si ? "sí" : "no"}`}>
            {x.letra}
          </i>
        ))}
      </span>
      <span title="Última milla">UM {r.ultimaMilla}{r.formato ? ` ${r.formato.toLocaleLowerCase("es")}` : ""}</span>
      {volumen && <span title="Volumen">{volumen}</span>}
      {r.servicios.length > 0 && <span title="Tipo de servicio">{r.servicios.join(", ")}</span>}
      {zona && <span className="mr-zona-nombre">{zona}</span>}
      {estado && <Estado activa={r.activa} />}
    </span>
  );
}

function SinUbicar({ u, ids, pais }: { u: Ubicados; ids: Set<string>; pais: Pais }) {
  const lista = u.sinUbicar.filter((s) => ids.has(s.id));
  if (!lista.length) return null;
  return (
    <details className="mr-sin-ubicar">
      <summary>{nDistritos(lista.length, pais)} sin ubicar en el mapa</summary>
      <p>Ripley los nombra distinto que el mapa, así que no se pintan. Sus rutas siguen contando en la lista.</p>
      <ul>
        {lista.map((s) => (
          <li key={s.id}>
            {s.lugar ? [s.lugar.distrito, s.lugar.provincia, s.lugar.region].filter((x): x is string => !!x).map(bonito).join(" · ") : `${pais === "CL" ? "Comuna" : "Distrito"} ${s.id}`}
            <small>{s.falta === "region" ? "región no encontrada" : s.falta === "provincia" ? "provincia no encontrada" : s.falta === "distrito" ? "no está en el mapa con ese nombre" : "no está en el árbol de regiones"}</small>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** Los distritos de una zona, juntos por departamento (todo el país) o por provincia (dentro de uno) */
interface Grupo {
  clave: string;
  texto: string;
  /** A dónde lleva su título, si abre algo más adentro */
  ir?: Destino;
  distritos: { id: string; nombre: string; filas: RutaFoto[] }[];
}
interface BloqueZona {
  mainZone: string;
  nombre: string;
  filas: RutaFoto[];
  grupos: Grupo[];
}

function agrupar(filas: RutaFoto[], o: OplFoto, foto: FotoMapaRutas, u: Ubicados, ambito: Ambito, nav: Navegar): BloqueZona[] {
  const grupoDe = (d: Ubicacion | undefined): Omit<Grupo, "distritos"> => {
    if (!d) return { clave: "~", texto: "Sin ubicar en el mapa" };
    if (!ambito.dep) return { clave: d.dep, texto: nav.nombreDep(d.dep), ir: { dep: d.dep } };
    if (!d.prov) return { clave: "", texto: "" };
    // Ya dentro de una provincia (o de Lima y el Callao) el título solo separa
    if (d.dep === "CALLAO") return { clave: d.prov, texto: "Callao", ir: ambito.prov ? undefined : { dep: d.dep } };
    return { clave: d.prov, texto: `Provincia de ${d.prov}`, ir: ambito.prov ? undefined : { dep: d.dep, prov: d.prov } };
  };
  const nombreDe = (id: string, r: RutaFoto) => bonito(foto.lugares[id]?.distrito ?? r.nombre);
  const orden = new Map(o.zonas.map((z, i) => [z.mainZone, i]));
  const zonas = new Map<string, RutaFoto[]>();
  for (const r of filas) zonas.set(r.mainZone, [...(zonas.get(r.mainZone) ?? []), r]);
  return [...zonas.entries()]
    .sort(([a], [b]) => (orden.get(a) ?? 999) - (orden.get(b) ?? 999))
    .map(([mainZone, deZona]) => {
      const grupos = new Map<string, Grupo>();
      for (const r of deZona) {
        const g0 = grupoDe(u.donde.get(r.distrito));
        let g = grupos.get(g0.clave);
        if (!g) grupos.set(g0.clave, (g = { ...g0, distritos: [] }));
        const d = g.distritos.find((x) => x.id === r.distrito);
        if (d) d.filas.push(r);
        else g.distritos.push({ id: r.distrito, nombre: nombreDe(r.distrito, r), filas: [r] });
      }
      for (const g of grupos.values()) g.distritos.sort((a, b) => ORDEN(a.nombre, b.nombre));
      return {
        mainZone,
        nombre: o.zonas.find((z) => z.mainZone === mainZone)?.nombre ?? mainZone,
        filas: deZona,
        grupos: [...grupos.values()].sort((a, b) => ORDEN(a.clave === "~" ? "~" : a.texto, b.clave === "~" ? "~" : b.texto)),
      };
    });
}

function PanelOpl({ c, ambito, lugar, yendo, nav, migas }: Mirada & { c: ContenidoOpl; nav: Navegar; migas: Miga[] }) {
  const { foto, u, opl, zonas, encuadrar, onEncuadrado } = c;
  const indice = foto.opls.findIndex((o) => o.code === opl);
  const o = foto.opls[indice];
  const suyas = useMemo(() => foto.rutas.filter((r) => r.opl === opl && (!zonas || zonas.includes(r.mainZone))), [foto, opl, zonas]);

  // Al buscar el OPL, el mapa va a donde están sus rutas: si caben en una provincia (o en Lima y el
  // Callao, que se ven juntos), se acerca a sus distritos; si caben en un departamento, a él
  const yaFue = useRef(!encuadrar);
  useEffect(() => {
    if (yaFue.current) return;
    yaFue.current = true;
    onEncuadrado();
    const destino = destinoDe(suyas.map((r) => u.donde.get(r.distrito)).filter((d) => !!d));
    if (destino) nav.ir(destino);
    else nav.todo();
  }, [suyas, u, nav, onEncuadrado]);

  // La lista sigue al lugar abierto en el mapa, pero elegir un distrito no la cambia: solo resalta su
  // ruta. Tampoco si el distrito se pidió desde la lista de todo el país y el mapa fue hasta él
  const [alcance, setAlcance] = useState(lugar);
  if (!ambito.sub && !yendo && alcance !== lugar) setAlcance(lugar);

  // La ruta resaltada queda a la vista: se abre su zona y se mueve solo la lista, no la página
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const lista = caja.current;
    const ruta = ambito.sub ? lista?.querySelector<HTMLElement>(".mr-dist.activo") : null;
    if (!lista || !ruta) return;
    const zona = ruta.closest("details");
    if (zona) zona.open = true;
    const r = ruta.getBoundingClientRect();
    const l = lista.getBoundingClientRect();
    if (r.top < l.top) lista.scrollTop -= l.top - r.top + 8;
    else if (r.bottom > l.bottom) lista.scrollTop += r.bottom - l.bottom + 8;
  }, [ambito.sub]);

  if (!o) return <p className="mr-vacio">Ese OPL ya no está en la foto. Búscalo otra vez.</p>;
  const enVista = suyas.filter((r) => enAmbito(u.donde.get(r.distrito), alcance));
  const bloques = agrupar(enVista, o, foto, u, alcance, nav);
  const distritos = new Set(enVista.map((r) => r.distrito)).size;
  // Los distritos que están en más de una de las zonas que se ven, y en cuáles
  const zonasDe = new Map<string, Set<string>>();
  for (const r of enVista) zonasDe.set(r.distrito, (zonasDe.get(r.distrito) ?? new Set()).add(r.mainZone));
  const enVarias = [...zonasDe.values()].filter((z) => z.size > 1).length;
  const nombreZona = (z: string) => o.zonas.find((x) => x.mainZone === z)?.nombre ?? z;
  const conTitulos = (b: BloqueZona) => !alcance.dep || b.grupos.length > 1;
  const elegido = (id: string) => {
    const d = u.donde.get(id);
    return !!d?.sub && d.sub === ambito.sub;
  };
  const sinRuta = !!ambito.sub && !enVista.some((r) => elegido(r.distrito));

  return (
    <div className="mr-panel" ref={caja}>
      <div className="mr-cab">
        <NombreOpl o={o} color={colorOpl(o.color, indice)} />
        <small>
          {zonas ? `${zonas.length} de ${nDe(o.zonas.length, "zona", "zonas")}` : nDe(o.zonas.length, "zona", "zonas")}
          {o.leidoEn ? ` · leído el ${new Date(o.leidoEn).toLocaleDateString("es-PE")}` : ""}
          {" · "}
          <button type="button" className="mr-enlace" disabled={c.ocupado} onClick={c.onReleer} title="Lee otra vez las rutas de este OPL en Ripley">
            Volver a leer
          </button>
        </small>
        {o.error && <small className="mr-error">{o.error}</small>}
      </div>
      <Migas migas={migas} />
      <p className="mr-titulo">
        {alcance.nombre ? `En ${alcance.nombre}` : "Todo el país"} · {nDistritos(distritos, foto.pais)} · {nActivos(activosDe(enVista), foto.pais)}
        {enVarias > 0 && <span className="mr-varias"> · {nDe(enVarias, "en varias zonas", "en varias zonas")}</span>}
      </p>
      {sinRuta && enVista.length > 0 && <p className="mr-pista">Estas rutas no llegan a {ambito.nombre}.</p>}
      {!enVista.length ? (
        <p className="mr-vacio">{suyas.length ? "Sus rutas no llegan aquí." : `Estas zonas no tienen ${foto.pais === "CL" ? "comunas" : "distritos"} en sus rutas.`}</p>
      ) : (
        bloques.map((b) => (
          <details key={b.mainZone} className="mr-zona" open>
            <summary>
              <Icono nombre="derecha" />
              <i className="mr-punto" style={{ background: c.colorZona(b.mainZone) }} aria-hidden="true" />
              <span>{b.nombre}</span>
              <small>
                {nDistritos(new Set(b.filas.map((r) => r.distrito)).size, foto.pais)} · {nActivos(activosDe(b.filas), foto.pais)}
              </small>
            </summary>
            {b.grupos.map((g) => (
              <div key={g.clave || "uno"} className="mr-grupo">
                {conTitulos(b) && g.texto && (g.ir ? (
                  <button type="button" className="mr-grupo-titulo" onClick={() => g.ir && nav.ir(g.ir)} title={`Ver ${g.texto} en el mapa`}>
                    {g.texto}
                    <Icono nombre="derecha" />
                  </button>
                ) : (
                  <p className="mr-grupo-titulo">{g.texto}</p>
                ))}
                <ul className="mr-lista">
                  {g.distritos.map(({ id, nombre, filas }) => {
                    const d = u.donde.get(id);
                    return (
                      <li key={id}>
                        <button type="button" className={`mr-dist${elegido(id) ? " activo" : ""}`} aria-current={elegido(id) || undefined} disabled={!d?.sub} onClick={() => d?.sub && nav.ir({ dep: d.dep, prov: d.prov, sub: d.sub })}>
                          <span className="mr-dist-cab">
                            <b>{nombre}</b>
                            {filas.length === 1 && <Estado activa={filas[0].activa} />}
                          </span>
                          {filas.map((r) => (
                            <DetalleRuta key={r.mainRoute} r={r} estado={filas.length > 1} />
                          ))}
                          {(zonasDe.get(id)?.size ?? 0) > 1 && (
                            <span className="mr-tambien">
                              También en
                              {[...(zonasDe.get(id) ?? [])]
                                .filter((z) => z !== b.mainZone)
                                .map((z) => (
                                  <span key={z}>
                                    <i className="mr-punto" style={{ background: c.colorZona(z) }} aria-hidden="true" />
                                    {nombreZona(z)}
                                  </span>
                                ))}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </details>
        ))
      )}
      <SinUbicar u={u} pais={foto.pais} ids={new Set(enVista.map((r) => r.distrito))} />
    </div>
  );
}

/** A dónde ir para ver todos estos distritos de una vez */
function destinoDe(lugares: Ubicacion[]): Destino | null {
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

function MenuItems({ children }: { children: ReactNode }) {
  const caja = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => caja.current?.querySelector<HTMLElement>(".item")?.focus(), 30);
    return () => clearTimeout(t);
  }, []);
  return (
    <div role="menu" className="menu-flotante" ref={caja} onKeyDown={(e) => navegarConFlechas(e, ".item")}>
      {children}
    </div>
  );
}

/** «⋯» de un OPL o de una de sus rutas: «Ver detalle» en «Por OPL» */
function MenuOpl({ nombre, detalle, onDetalle }: { nombre: string; detalle: string; onDetalle: () => void }) {
  const { abierto, alternar, cerrar, ancla } = useFlotante();
  return (
    <>
      <button ref={ancla} type="button" className="btn icono fantasma chico mr-mas" aria-label={`Opciones de ${nombre}`} title="Más opciones" aria-haspopup="menu" aria-expanded={abierto} onClick={alternar}>
        <Icono nombre="puntos" />
      </button>
      <Flotante abierto={abierto} onCerrar={cerrar} ancla={ancla} clase="panel-menu" alinear="fin" ancho={270}>
        <MenuItems>
          <button
            type="button"
            role="menuitem"
            className="item"
            onClick={() => {
              cerrar();
              onDetalle();
            }}
          >
            <Icono nombre="ojo" />
            <span>
              <b>Ver detalle</b>
              <small>{detalle}</small>
            </span>
          </button>
        </MenuItems>
      </Flotante>
    </>
  );
}

/** El nombre de un OPL con su código delante, como en el buscador */
function NombreOpl({ o, color }: { o: OplFoto; color: string }) {
  return (
    <b>
      <i className="mr-punto" style={{ background: color }} aria-hidden="true" />
      <span className="mr-codigo">{o.code}</span>
      <span className="mr-nombre-opl">{o.nombre}</span>
    </b>
  );
}

/** «Por ruta» sin un grupo abierto: los grupos que llegan a lo que se mira */
function PanelGrupos({ c, grupos, ambito, migas }: { c: ContenidoDistrito; grupos: GrupoPanel[]; ambito: Ambito; migas: Miga[] }) {
  const { foto, u, onGrupo } = c;
  const enVista = useMemo(() => foto.rutas.filter((r) => enAmbito(u.donde.get(r.distrito), ambito)), [foto, u, ambito]);
  // En todo el país salen todos, aunque alguno no tenga rutas leídas; dentro de un lugar, los que llegan
  const filas = grupos
    .map((g) => ({ g, rutas: enVista.filter((r) => g.codes.includes(r.opl)) }))
    .filter((x) => !ambito.dep || x.rutas.length);

  return (
    <div className="mr-panel">
      <Migas migas={migas}>
        <ExportarLugar ambito={ambito} pais={foto.pais} filas={filas.flatMap((x) => x.rutas)} grupo={null} />
      </Migas>
      <p className="mr-titulo">
        {ambito.nombre ? `Grupos que llegan a ${ambito.nombre}` : "Tus grupos en el país"} · {filas.length}
      </p>
      <p className="mr-pista">
        {foto.pais === "CL" ? "Busca una comuna, o elígela" : "Busca un distrito, o elígelo"} en el mapa, para ver qué OPL llegan y sus rutas. O abre un grupo para ver solo sus OPL.{!ambito.dep && " El color del mapa dice cuántos OPL llegan a cada zona."}
      </p>
      {!filas.length ? (
        <p className="mr-vacio">Ninguno de tus grupos llega aquí.</p>
      ) : (
        <ul className="mr-lista">
          {filas.map(({ g, rutas }) => (
            <li key={g.id}>
              <button type="button" className="mr-dist mr-abrir-grupo" disabled={!rutas.length} onClick={() => onGrupo(g.id)}>
                <span>
                  <b>{g.nombre}</b>
                  <small>
                    {rutas.length
                      ? `${nDe(new Set(rutas.map((r) => r.opl)).size, "OPL", "OPL")} · ${nDistritos(new Set(rutas.map((r) => r.distrito)).size, foto.pais)} · ${nActivos(activosDe(rutas), foto.pais)}`
                      : g.codes.length
                        ? "Sin rutas leídas todavía"
                        : "Sin OPL"}
                  </small>
                </span>
                {rutas.length > 0 && <Icono nombre="derecha" />}
              </button>
            </li>
          ))}
        </ul>
      )}
      {!ambito.sub && <SinUbicar u={u} pais={foto.pais} ids={new Set(enVista.map((r) => r.distrito))} />}
    </div>
  );
}

/** Los OPL que llegan a un distrito, con sus rutas y por grupo; o los del grupo abierto que llegan a lo que se mira */
function PanelDistrito({ c, ambito, migas }: { c: ContenidoDistrito; ambito: Ambito; migas: Miga[] }) {
  const { foto, u, grupos, abierto, onGrupo, onVerOpl } = c;
  const enVista = useMemo(() => foto.rutas.filter((r) => enAmbito(u.donde.get(r.distrito), ambito)), [foto, u, ambito]);
  const porOpl = new Map<string, RutaFoto[]>();
  for (const r of enVista) porOpl.set(r.opl, [...(porOpl.get(r.opl) ?? []), r]);
  const opls = foto.opls
    .map((o, i) => ({ o, i, filas: porOpl.get(o.code) ?? [] }))
    .filter((x) => x.filas.length)
    .sort((a, b) => ORDEN(a.o.nombre, b.o.nombre));
  const lugar = ambito.sub ? enVista[0] && foto.lugares[enVista[0].distrito] : null;
  // En un distrito, sin un grupo abierto, los OPL van en una sección por grupo
  const porGrupo = !abierto && grupos ? grupos.map((g) => ({ g, suyos: opls.filter((x) => g.codes.includes(x.o.code)) })).filter((x) => x.suyos.length) : null;
  const lista = (filasOpl: typeof opls) => (
    <ul className="mr-lista">
      {filasOpl.map(({ o, i, filas }) => {
        const zonaDe = new Map(o.zonas.map((z) => [z.mainZone, z.nombre]));
        return (
          <li key={o.code} className="mr-fila">
            <span className="mr-dist-cab">
              <NombreOpl o={o} color={colorOpl(o.color, i)} />
              {!ambito.sub && (
                <>
                  <small>
                    {nDistritos(new Set(filas.map((r) => r.distrito)).size, foto.pais)} · {nActivos(activosDe(filas), foto.pais)}
                  </small>
                  <MenuOpl nombre={`${o.code} ${o.nombre}`} detalle="Todas sus rutas, de todas sus zonas" onDetalle={() => onVerOpl(o.code, { todas: true })} />
                </>
              )}
            </span>
            {ambito.sub &&
              filas.map((r) => (
                <div key={`${r.mainZone}/${r.mainRoute}`} className="mr-ruta-fila">
                  <DetalleRuta r={r} zona={zonaDe.get(r.mainZone)} estado />
                  <MenuOpl
                    nombre={`la ruta de ${o.code} ${o.nombre}`}
                    detalle={`Todas las rutas de ${zonaDe.get(r.mainZone) ?? "esta zona"}`}
                    onDetalle={() => onVerOpl(o.code, { zona: r.mainZone, todas: true })}
                  />
                </div>
              ))}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="mr-panel">
      {abierto && (
        <div className="mr-cab mr-cab-grupo">
          <button type="button" className="btn fantasma chico" title="Ver todos los grupos" onClick={() => onGrupo(null)}>
            <Icono nombre="izquierda" />
            Grupos
          </button>
          <b>{abierto.nombre}</b>
        </div>
      )}
      <Migas migas={migas}>
        <ExportarLugar ambito={ambito} pais={foto.pais} filas={enVista} grupo={abierto?.nombre ?? null} />
      </Migas>
      <p className="mr-titulo">
        {ambito.nombre ? `OPL que llegan a ${ambito.nombre}` : "OPL en el país"} · {opls.length}
      </p>
      {!ambito.sub && (
        <p className="mr-pista">
          {ambito.dep ? `${foto.pais === "CL" ? "Busca una comuna, o elígela" : "Busca un distrito, o elígelo"} en el mapa, para ver la ruta de cada OPL.` : `Elige ${foto.pais === "CL" ? "una región" : "un departamento"} en el mapa: el color dice cuántos OPL llegan a cada zona.`}
        </p>
      )}
      {lugar && <p className="mr-pista">Para Ripley: {[lugar.distrito, lugar.provincia, lugar.region].filter((x): x is string => !!x).map(bonito).join(", ")}</p>}
      {!opls.length ? (
        <p className="mr-vacio">{abierto ? "Ningún OPL de este grupo llega aquí." : grupos ? "Ningún OPL de tus grupos llega aquí." : "Ningún OPL de la configuración llega aquí."}</p>
      ) : (
        <>
          {porGrupo
            ? porGrupo.map(({ g, suyos }) => (
                <details key={g.id} className="mr-zona" open>
                  <summary>
                    <Icono nombre="derecha" />
                    <span>{g.nombre}</span>
                    <small>{nDe(suyos.length, "OPL", "OPL")}</small>
                  </summary>
                  {lista(suyos)}
                </details>
              ))
            : lista(opls)}
        </>
      )}
      {!ambito.sub && <SinUbicar u={u} pais={foto.pais} ids={new Set(enVista.map((r) => r.distrito))} />}
    </div>
  );
}
