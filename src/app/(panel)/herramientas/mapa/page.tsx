"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type ReactNode, type RefObject } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Buscador, DesplegableVarios, Segmento, type Sugerencia } from "@/componentes/controles";
import { useEnVivo } from "@/componentes/en-vivo";
import { Icono } from "@/componentes/icono";
import { ConfiguracionMapaRutasVista } from "@/componentes/mapa-rutas/configuracion";
import { conZona, EdicionMapaRutas } from "@/componentes/mapa-rutas/edicion";
import { ESTADO_ACT, EstadoRutasLinea, ProgresoRutas } from "@/componentes/mapa-rutas/estado";
import { PanelRutas, type Ambito, type ContenidoPanel, type Destino, type Miga, type Navegar } from "@/componentes/mapa-rutas/panel";
import { useNotificar } from "@/componentes/notas";
import { Pestanas } from "@/componentes/pestanas";
import { useAltoDisponible } from "@/hooks/use-alto-disponible";
import { NOMBRE_PAIS, usePais } from "@/hooks/use-pais";
import { useSesion } from "@/hooks/use-sesion";
import { mapaRutas, rutasDespacho, type ConsultaOplMapa, type EstadoMapaRutas, type FotoMapaRutas, type RutaDistrito } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { bonito, claveDep, claveProv, claveSub, colorOpl, colorZona, contar, nActivos, nDistritos, ubicar, type Conteo } from "@/lib/mapa-rutas";
import { REGIONES, VISTA_CHILE } from "@/lib/mapa-chile";
import type { Comuna } from "@/lib/mapa-chile-comunas";
import { numeroRegion, regionCompleta, regionEnFrase, rotuloRegion } from "@/lib/regiones-chile";
import { DISTRITOS_LIMA_CALLAO } from "@/lib/mapa-lima-distritos";
import { DEPARTAMENTOS, VISTA, type Departamento } from "@/lib/mapa-peru";
import { CARGAR_DISTRITOS, CARGAR_PROVINCIAS, type TrazoDistrito, type TrazoProvincia } from "@/lib/mapa-peru-detalle";
import { PROVINCIAS_PE, type Provincia } from "@/lib/mapa-peru-provincias";

/*
 * Mapa: el país del apartado (Perú por departamentos, con los mismos trazos
 * del panel de entrada; Chile por regiones). Aparece trazándose como en la
 * entrada. Al pasar el ratón por una zona (o por su nombre en la lista) se
 * marca su contorno.
 *
 * En Perú, al hacer clic en un departamento el mapa se acerca a él y traza sus
 * provincias (y las de los vecinos, tenues, para que los límites coincidan: el
 * trazo del país es más simple); al hacer clic en una provincia, el mapa sigue
 * acercándose y la provincia se convierte en sus distritos, con las demás
 * alrededor. La provincia de Lima (y el Callao) se abre en los distritos de Lima
 * y el Callao juntos, con más detalle. En Chile, al hacer clic en una región el
 * mapa se acerca y la región se convierte en sus comunas, con las de las
 * regiones vecinas alrededor, tenues. Los
 * trazos de provincias, distritos y comunas pesan: se cargan aparte, la
 * primera vez que se abre cada departamento o región. En el detalle el mapa se
 * arrastra y se acerca o aleja con la rueda o con los botones.
 *
 * Fluidez: el acercamiento mueve el <svg> entero con una animación del navegador
 * (Web Animations sobre `transform`), que corre en la tarjeta gráfica: el mapa
 * se pinta una vez y se escala, sin volver a dibujar sus cientos de trazos en
 * cada fotograma. El zoom avanza en escala logarítmica (a ritmo parejo, como en
 * los mapas de la web) y acercándose al punto que se busca. Mientras dura nada
 * cambia dentro del mapa: se ocultan los nombres y no se atiende el ratón; lo que
 * aparece o se desvanece (los distritos, la provincia que se abre) lo hace al
 * llegar. El grosor de los trazos y el tamaño de los nombres (--zoom) se ajustan
 * al terminar. Arrastrar y girar la rueda también solo mueven el <svg>, una vez
 * por fotograma; al soltar, se vuelve a pintar nítido. Las capas pesadas son
 * componentes memorizados: lo que no cambia no se vuelve a calcular.
 *
 * Rutas (una pestaña con dos modos de búsqueda, «Por OPL» y «Por ruta»): el mismo mapa, con
 * cada zona pintada según la foto de las rutas de los OPL configurados (ver
 * lib/mapa-rutas.ts), y junto a él, en vez de la lista de departamentos (que
 * queda plegada), lo que hay de rutas en lo que se mira. En «Por OPL» se
 * busca cualquier OPL de Ripley y sus zonas, como en «Rutas de despacho»: si ya
 * está en la foto se ve al momento; si no, «Buscar» lo lee (en segundo plano) y
 * el mapa se acerca a sus distritos. En «Por ruta» se busca un distrito (o se
 * elige en el mapa) y salen los OPL de los grupos elegidos que llegan a él; ahí
 * está también «Actualizar rutas» (todos los OPL configurados).
 */

/** Un distrito o una comuna: lo que se dibuja con sus límites dentro del detalle */
interface Subzona {
  nombre: string;
  /** Para buscar su color en el mapa de rutas: claveSub de lib/mapa-rutas */
  clave: string;
  /** Para separar la lista (Lima y Callao); vacío si no hay grupos */
  grupo: string;
  d: string;
  x: number;
  y: number;
  area: number;
}

/** El detalle que se está viendo: distritos de una provincia o comunas de una región */
interface Detalle {
  titulo: string;
  unidad: "distritos" | "comunas";
  zonas: Subzona[];
  /** El primer encuadre, si no es todo el detalle (el centro de Lima, donde se leen los nombres) */
  centro?: string[];
  /** Qué es cada subzona al señalarla */
  deQue: (z: Subzona) => string;
}

interface Mapa {
  titulo: string;
  descripcion: string;
  lista: string;
  vista: { ancho: number; alto: number };
  zonas: Departamento[];
  /** Perú: cada departamento se abre en sus provincias, y cada provincia en sus distritos */
  provincias?: boolean;
  /** Chile: cada región se abre en sus comunas */
  comunas?: boolean;
  /** Chile es tan angosto que sus rótulos van en una columna a la derecha */
  rotulosFuera?: boolean;
  /** Zonas tan pequeñas que su rótulo tapa a otro: solo se rotulan cuando están marcadas */
  sinRotulo?: string[];
}

/** Los nombres del GeoJSON de Perú vienen sin tildes */
const NOMBRE_BIEN: Record<string, string> = {
  Ancash: "Áncash",
  Apurimac: "Apurímac",
  Huanuco: "Huánuco",
  Junin: "Junín",
  "San Martin": "San Martín",
  "la Libertad": "La Libertad",
};
const corregir = (z: Departamento): Departamento => ({ ...z, nombre: NOMBRE_BIEN[z.nombre] ?? z.nombre });
/** El color de una zona en el mapa de rutas; `fuerza`: cuánto se mezcla (0 a 100) */
export interface Tinte {
  color: string;
  fuerza: number;
  texto: string;
  /** Un distrito de varias zonas: el id de su relleno a rayas (ver Rayas) */
  rayas?: string;
}
/** Un relleno a rayas con los colores de varias zonas, para lo que está en más de una */
interface Rayas {
  id: string;
  colores: string[];
  fuerza: number;
}
/** Lo que el mapa necesita para las vistas de rutas */
interface CapaRutas {
  /** Por departamento (su clave), provincia (claveProv) y distrito (claveSub) */
  dep: Map<string, Tinte>;
  prov: Map<string, Tinte>;
  sub: Map<string, Tinte>;
  leyenda: ReactNode;
  /** Los rellenos a rayas que usan los tintes */
  rayas?: Rayas[];
  /** Lo que va junto al mapa, según lo que se mira */
  panel: ContenidoPanel;
}
const estiloTinte = (t: Tinte | undefined): CSSProperties | undefined =>
  t ? ({ "--tinte": t.color, "--tinte-p": `${t.fuerza}%`, ...(t.rayas ? { "--relleno": `url(#${t.rayas})` } : {}) } as CSSProperties) : undefined;

const PROVINCIAS_POR_DEP = new Map<string, Provincia[]>();
for (const p of PROVINCIAS_PE) PROVINCIAS_POR_DEP.set(p.departamento, [...(PROVINCIAS_POR_DEP.get(p.departamento) ?? []), p]);

/** La provincia de Lima y el Callao se ven juntos, con el detalle de mapa-lima-distritos */
const LIMA = { departamento: "Lima", provincia: "Lima", directo: "Callao" };
const LIMA_CALLAO: Detalle = {
  titulo: "Lima y Callao",
  unidad: "distritos",
  zonas: DISTRITOS_LIMA_CALLAO.map(({ provincia, ...z }) => ({ ...z, grupo: provincia === "Callao" ? "Callao" : `Provincia de ${provincia}`, clave: claveSub(provincia === "Callao" ? "CALLAO" : "LIMA", provincia, z.nombre) })),
  centro: ["Lima", "Breña", "La Victoria", "Lince", "Jesús María", "Pueblo Libre", "Magdalena del Mar", "San Miguel", "San Isidro", "Miraflores", "Barranco", "Surquillo", "San Borja", "San Luis", "Rímac", "El Agustino", "Santa Anita", "Independencia", "Los Olivos", "San Martín de Porres", "Callao", "Bellavista", "La Perla", "La Punta", "Carmen de la Legua Reynoso", "Chorrillos"],
  deQue: (z) => (z.grupo === "Callao" ? "Distrito del Callao" : "Distrito de la provincia de Lima"),
};

/** Regiones cuyo primer encuadre es su ciudad, donde las comunas son pequeñas: el Gran Santiago */
const CENTRO_REGION: Record<string, string[]> = {
  Metropolitana: ["Santiago", "Cerrillos", "Cerro Navia", "Conchalí", "El Bosque", "Estación Central", "Huechuraba", "Independencia", "La Cisterna", "La Florida", "La Granja", "La Pintana", "La Reina", "Las Condes", "Lo Espejo", "Lo Prado", "Macul", "Maipú", "Ñuñoa", "Pedro Aguirre Cerda", "Peñalolén", "Providencia", "Quilicura", "Quinta Normal", "Recoleta", "Renca", "San Joaquín", "San Miguel", "San Ramón", "Vitacura", "Puente Alto"],
};

const MAPAS: Record<Pais, Mapa> = {
  PE: {
    titulo: "Mapa del Perú",
    descripcion: "Pasa el ratón por un departamento para marcarlo; haz clic para ver sus provincias, y en una provincia para ver sus distritos.",
    lista: "Departamentos",
    vista: VISTA,
    zonas: DEPARTAMENTOS.map(corregir),
    provincias: true,
    sinRotulo: ["Callao"],
  },
  CL: {
    titulo: "Mapa de Chile",
    descripcion: "Las 16 regiones, de norte a sur, con su número. Pasa el ratón por una para marcar su contorno; haz clic para ver sus comunas.",
    lista: "Regiones",
    vista: VISTA_CHILE,
    zonas: REGIONES,
    comunas: true,
    rotulosFuera: true,
  },
};

/** Una zona lleva su nombre escrito si cabe (su lado, ya acercado, mide al menos esto); si no, al señalarla */
const LADO_ROTULO = 34;
/** Cuánto se puede acercar o alejar a mano sobre el encuadre del detalle */
const AJUSTE_MIN = 0.45;
const AJUSTE_MAX = 10;
/** El tamaño de los nombres en unidades del mapa sin acercar (como en el CSS) */
const FUENTE_PROVINCIA = 14;
const FUENTE_DISTRITO = 13;
/** Lo que dura el acercamiento; lo que aparece al llegar espera esto en el CSS (0.6s) */
const ANIM_MS = 600;
/** Hasta cuándo se considera que el mapa se mueve (la animación y un margen) */
const DURA_ZOOM_MS = ANIM_MS + 50;
/** Tras la última vuelta de rueda o el último arrastre, cuándo se vuelve a pintar nítido */
const QUIETO_MS = 160;
/** Fotogramas clave del acercamiento (entre ellos el navegador interpola en línea recta) */
const PASOS_ANIM = 32;
/** Sale rápido y llega suave */
const suavizar = (t: number) => 1 - (1 - t) ** 2.6;

/** Una posición de la cámara: cuánto se agranda el mapa y qué punto del mapa queda en el centro de la vista */
type Camara = { k: number; mx: number; my: number };

type Marco = { ancho: number; alto: number };
type Ajuste = { k: number; dx: number; dy: number };
const SIN_AJUSTE: Ajuste = { k: 1, dx: 0, dy: 0 };
type ConNombre = { nombre: string; x: number; y: number; area: number };

/**
 * Las zonas cuyo nombre se escribe: las que caben, y si dos nombres chocan,
 * el de la más grande (el otro se lee al señalarla o al acercar más).
 * El ancho del texto se estima por sus letras.
 */
function conRotulo(zonas: ConNombre[], zoom: number, fuente: number) {
  const puestos: { x0: number; y0: number; x1: number; y1: number }[] = [];
  const elegidos = new Set<string>();
  for (const z of [...zonas].sort((a, b) => b.area - a.area)) {
    if (Math.sqrt(z.area) * zoom < LADO_ROTULO) continue;
    const ancho = ((z.nombre.length * 0.6 + 0.6) * fuente) / 2;
    const r = { x0: z.x - ancho, y0: z.y - fuente * 0.8, x1: z.x + ancho, y1: z.y + fuente * 0.3 };
    if (puestos.some((p) => r.x0 < p.x1 && p.x0 < r.x1 && r.y0 < p.y1 && p.y0 < r.y1)) continue;
    puestos.push(r);
    elegidos.add(z.nombre);
  }
  return elegidos;
}

/** El zoom en escalones (un tercio de octava): los nombres solo se recalculan al pasar de uno a otro */
const escalon = (zoom: number) => 2 ** (Math.round(Math.log2(zoom) * 3) / 3);

/** El rectángulo que ocupa un trazo (M/L absolutos o m/l relativos, en pares x,y) */
function caja(d: string) {
  const t = d.match(/[MLmlZz]|-?(?:\d+\.?\d*|\.\d+)/g) ?? [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  let x = 0, y = 0, relativo = false;
  for (let i = 0; i < t.length; ) {
    const s = t[i];
    if (/[A-Za-z]/.test(s)) {
      if (s !== "Z" && s !== "z") relativo = s === "m" || s === "l";
      i++;
      continue;
    }
    const a = Number(s), b = Number(t[i + 1]);
    i += 2;
    x = relativo ? x + a : a;
    y = relativo ? y + b : b;
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return { x0, y0, x1, y1 };
}

/**
 * Para acercarse a una zona: cuánto se agranda (hasta `tope`) para llenar el
 * `marco` (lo que se ve del lienzo, en unidades del mapa) y cuánto se mueve
 * para que quede en el centro de la vista.
 */
function acercar(d: string, vista: Marco, marco: Marco, tope = 8, relleno = 0.86) {
  const c = caja(d);
  const zoom = Math.min(tope, relleno * Math.min(marco.ancho / (c.x1 - c.x0 || 1), marco.alto / (c.y1 - c.y0 || 1)));
  return { zoom, x: vista.ancho / 2 - zoom * ((c.x0 + c.x1) / 2), y: vista.alto / 2 - zoom * ((c.y0 + c.y1) / 2) };
}

/** Acerca o aleja `f` veces dejando quieto el punto `p` (en unidades de la vista) */
function escalar(a: Ajuste, f: number, p: { x: number; y: number }): Ajuste {
  const k = Math.min(AJUSTE_MAX, Math.max(AJUSTE_MIN, a.k * f));
  const r = k / a.k;
  return { k, dx: p.x - (p.x - a.dx) * r, dy: p.y - (p.y - a.dy) * r };
}

/**
 * Los pasos de un acercamiento de `a` a `b`: el zoom en escala logarítmica y el
 * centro moviéndose de modo que lo visible se estreche (o se ensanche) en línea
 * recta. Así hay un punto de la pantalla que queda quieto, como al acercarse.
 */
function pasosCamara(a: Camara, b: Camara) {
  const pasos: Camara[] = [];
  for (let i = 0; i <= PASOS_ANIM; i++) {
    const e = suavizar(i / PASOS_ANIM);
    const k = Math.exp(Math.log(a.k) + (Math.log(b.k) - Math.log(a.k)) * e);
    const w = Math.abs(b.k - a.k) < 1e-6 ? e : (1 / k - 1 / a.k) / (1 / b.k - 1 / a.k);
    pasos.push({ k, mx: a.mx + (b.mx - a.mx) * w, my: a.my + (b.my - a.my) * w });
  }
  return pasos;
}

/* ── Capas memorizadas: solo se vuelven a dibujar si cambia lo suyo ── */

const NINGUNA = new Set<string>();
const nada = () => {};

/** El país. `ocultas`: los departamentos que ya se dibujan con sus provincias */
const CapaPais = memo(function CapaPais({ zonas, marcada, cerca, ocultas, onEncima, onElegir, tinte }: { zonas: Departamento[]; marcada?: string; cerca: boolean; ocultas: Set<string>; onEncima: (n: string | null) => void; onElegir: (n: string) => void; tinte?: (nombre: string) => Tinte | undefined }) {
  return zonas.map((z, i) => {
    const t = tinte?.(z.nombre);
    return (
      <path
        key={z.nombre}
        className={`md-dep${z.nombre === marcada ? " activo" : ""}${ocultas.has(z.nombre) ? " oculta" : ""}${t ? " tinto" : ""}`}
        d={z.d}
        pathLength={1}
        style={{ animationDelay: `${(i % 9) * 0.07}s`, ...estiloTinte(t) }}
        onMouseEnter={() => !cerca && onEncima(z.nombre)}
        onClick={() => onElegir(z.nombre)}
      >
        <title>{t ? `${rotuloRegion(z.nombre)} · ${t.texto}` : rotuloRegion(z.nombre)}</title>
      </path>
    );
  });
});

/** Las provincias del departamento abierto; la `abierta` (la que se ve en distritos) se desvanece bajo ellos */
const CapaProvincias = memo(function CapaProvincias({ trazos, encima, abierta, onEncima, onAbrir, movido, tinte }: { trazos: TrazoProvincia[]; encima: string | null; abierta: string | null; onEncima: (n: string | null) => void; onAbrir: (n: string) => void; movido: RefObject<boolean>; tinte?: (p: TrazoProvincia) => Tinte | undefined }) {
  return (
    <g className="md-capa">
      {trazos.map((p) => {
        const t = tinte?.(p);
        return (
          <path
            key={p.nombre}
            className={`md-prov${p.nombre === encima ? " encima" : ""}${p.nombre === abierta ? " abierta" : ""}${t ? " tinto" : ""}`}
            style={estiloTinte(t)}
            d={p.d}
            onMouseEnter={() => onEncima(p.nombre)}
            onMouseLeave={() => onEncima(null)}
            onClick={() => !movido.current && p.nombre !== abierta && onAbrir(p.nombre)}
          >
            <title>{`${p.nombre}${t ? ` · ${t.texto}` : ""}: clic para ver sus distritos`}</title>
          </path>
        );
      })}
    </g>
  );
});

/** Una provincia (Perú) o comuna (Chile) de una zona vecina; `grupo`: su departamento o región */
type TrazoVecino = { grupo: string; nombre: string; d: string };

/** Las zonas vecinas, tenues, con sus provincias o comunas: sus límites coinciden con los de la abierta */
const CapaVecinas = memo(function CapaVecinas({ trazos, abiertas, nombreDep, onElegir, movido, tinte }: { trazos: TrazoVecino[]; abiertas: Set<string>; nombreDep: (clave: string) => string; onElegir: (n: string) => void; movido: RefObject<boolean>; tinte?: (t: TrazoVecino) => Tinte | undefined }) {
  return (
    <g className="md-capa">
      {trazos.map((p) => {
        const t = tinte?.(p);
        return (
          <path key={`${p.grupo}/${p.nombre}`} className={`md-vecina${abiertas.has(`${p.grupo}/${p.nombre}`) ? " abierta" : ""}${t ? " tinto" : ""}`} style={estiloTinte(t)} d={p.d} onClick={() => !movido.current && onElegir(nombreDep(p.grupo))}>
            <title>{`${p.nombre} (${rotuloRegion(nombreDep(p.grupo))})${t ? ` · ${t.texto}` : ""}: clic para ver ${regionEnFrase(nombreDep(p.grupo))}`}</title>
          </path>
        );
      })}
    </g>
  );
});

/**
 * Distritos o comunas. `aparece`: aparecen al llegar el zoom, sobre su provincia
 * (Perú); las comunas de una región están desde el clic, como las provincias de
 * un departamento. `saliendo`: los de la provincia o región que se acaba de
 * cerrar, que se desvanecen al terminar de alejarse.
 */
const CapaSubzonas = memo(function CapaSubzonas({ zonas, encima, saliendo, aparece, onEncima, arrastre, movido, tinte, elegida, onElegir }: { zonas: Subzona[]; encima: string | null; saliendo: boolean; aparece: boolean; onEncima: (n: string | null) => void; arrastre: RefObject<unknown>; movido: RefObject<boolean>; tinte?: (z: Subzona) => Tinte | undefined; elegida?: string | null; onElegir?: (n: string) => void }) {
  return (
    <g className={`md-capa${aparece ? " sub" : ""}${saliendo ? " saliendo" : ""}`}>
      {zonas.map((z) => {
        const t = tinte?.(z);
        return (
          <path
            key={z.nombre}
            className={`md-distrito${z.grupo === "Callao" ? " callao" : ""}${z.nombre === encima ? " encima" : ""}${t ? " tinto" : ""}${z.nombre === elegida ? " elegida" : ""}`}
            style={estiloTinte(t)}
            d={z.d}
            onMouseEnter={() => !arrastre.current && onEncima(z.nombre)}
            onMouseLeave={() => !arrastre.current && onEncima(null)}
            onClick={() => {
              if (movido.current) return;
              onEncima(z.nombre);
              onElegir?.(z.nombre);
            }}
          >
            <title>{t ? `${z.nombre} · ${t.texto}` : z.nombre}</title>
          </path>
        );
      })}
    </g>
  );
});

/** Los nombres de provincias o distritos: su tamaño sale del zoom en el CSS (--zoom), aquí solo cuáles */
const CapaNombres = memo(function CapaNombres({ zonas, visibles, encima, clase }: { zonas: ConNombre[]; visibles: Set<string>; encima: string | null; clase: string }) {
  return (
    <g className="md-nombres">
      {zonas
        .filter((z) => z.nombre === encima || visibles.has(z.nombre))
        .map((z) => (
          <text key={z.nombre} className={`${clase}${z.nombre === encima ? " encima" : ""}`} x={z.x} y={z.y}>
            {z.nombre}
          </text>
        ))}
    </g>
  );
});

export default function PaginaMapa() {
  const { pais } = usePais();
  // La clave hace que al cambiar de país el mapa se monte de nuevo y vuelva a trazarse
  return <Herramienta key={pais} pais={pais} />;
}

/** «opl» y «distrito» son los dos modos de la pestaña «Rutas»: por OPL y por ruta */
type Vista = "mapa" | "opl" | "distrito" | "config";
type Modo = "opl" | "distrito";
const DESCRIPCION: Record<Exclude<Vista, "mapa">, string> = {
  opl: "Dónde llegan las rutas de un OPL: búscalo con sus zonas, cámbialas aquí mismo y guárdalas en Ripley. Lo que buscas lo ves solo tú.",
  distrito: "Qué OPL llegan a un distrito: búscalo, o elígelo en el mapa, para ver la ruta de cada uno y cambiarla. «Actualizar rutas» vuelve a leer los de los grupos elegidos para todo el equipo.",
  config: "Los grupos de OPL cuyas rutas se guardan para el mapa: se agregan poco a poco y cada OPL lleva sus zonas y su color.",
};
/** Los mismos textos donde el país no tiene distritos, sino comunas */
const DESCRIPCION_CL: Partial<typeof DESCRIPCION> = {
  distrito: DESCRIPCION.distrito.replace("un distrito: búscalo, o elígelo", "una comuna: búscala, o elígela"),
};
const nDe = (x: number, uno: string, varios: string) => `${x} ${x === 1 ? uno : varios}`;

/** Lo que una persona lee de un OPL en «Por OPL»: el avance y, al final, sus rutas */
interface LecturaOpl {
  estado: "leyendo" | "lista" | "error";
  hechas: number;
  total: number;
  actual: string;
  resultado?: ConsultaOplMapa;
  error?: string;
}

/** Los grupos que cada persona ve en «Por ruta», recordados en su navegador (por país) */
const claveGrupos = (pais: Pais) => `ripley-track:mapa-rutas-grupos:${pais}`;
function leerGrupos(pais: Pais): string[] | null {
  if (typeof window === "undefined") return null;
  try {
    const v = JSON.parse(localStorage.getItem(claveGrupos(pais)) ?? "null") as unknown;
    return Array.isArray(v) && v.every((x) => typeof x === "string") ? v : null;
  } catch {
    return null;
  }
}
function guardarGrupos(pais: Pais, v: string[] | null) {
  try {
    if (v) localStorage.setItem(claveGrupos(pais), JSON.stringify(v));
    else localStorage.removeItem(claveGrupos(pais));
  } catch {
    // Sin almacenamiento, solo no se recuerda
  }
}

/** El mapa, sus dos vistas de rutas y la configuración de los OPL que se ven */
function Herramienta({ pais }: { pais: Pais }) {
  const mapa = MAPAS[pais];
  const notificar = useNotificar();
  const cliente = useQueryClient();
  const { sesion } = useSesion();
  const yo = sesion?.usuario.email ?? null;
  const [vista, setVistaSola] = useState<Vista>("mapa");
  /** Las pestañas con mapa ya abiertas: cada una tiene el suyo y lo conserva al volver */
  const [abiertas, setAbiertas] = useState<ReadonlySet<Vista>>(() => new Set<Vista>(["mapa"]));
  /** El modo de «Rutas» en el que se estaba, para volver a él desde otra pestaña */
  const [modo, setModo] = useState<Modo>("distrito");
  const setVista = useCallback((v: Vista) => {
    setVistaSola(v);
    if (v === "opl" || v === "distrito") setModo(v);
    setAbiertas((s) => (s.has(v) ? s : new Set([...s, v])));
  }, []);
  /** «Por OPL»: el OPL y las zonas de la barra (null = todas), y lo que se buscó con «Buscar» */
  const [elegido, setElegido] = useState<Sugerencia | null>(null);
  const [zonasSel, setZonasSel] = useState<string[] | null>(null);
  const [consulta, setConsulta] = useState<{ code: string; nombre: string; zonas: string[] | null } | null>(null);
  /** El id de Ripley de cada OPL encontrado al escribir (para pedir sus zonas) */
  const [ids, setIds] = useState<Record<string, string>>({});
  const [lanzando, setLanzando] = useState(false);
  const [ahora, setAhora] = useState(0);
  /** «Por OPL»: lo que lee esta persona, por código de OPL (solo suyo: no toca la foto de todos) */
  const [lecturas, setLecturas] = useState<Record<string, LecturaOpl>>({});
  const cortes = useRef(new Map<string, AbortController>());
  /** «Por ruta»: los grupos que ve esta persona (null = todos), recordados en este navegador */
  const [gruposSel, setGruposSelSolo] = useState<string[] | null>(() => leerGrupos(pais));
  /** «Por ruta»: el grupo abierto en el panel (null = la lista de grupos) */
  const [grupoAbierto, setGrupoAbierto] = useState<string | null>(null);
  const setGruposSel = useCallback(
    (v: string[] | null) => {
      setGruposSelSolo(v);
      // Si el grupo abierto deja de estar entre los elegidos, se vuelve a la lista
      setGrupoAbierto((g) => (g && v && !v.includes(g) ? null : g));
      guardarGrupos(pais, v);
    },
    [pais],
  );
  /** «Por ruta»: el distrito elegido (en el buscador o en el mapa) y a dónde se pidió ir desde el buscador */
  const [distrito, setDistrito] = useState<Sugerencia | null>(null);
  const [destino, setDestino] = useState<Destino | null>(null);
  /** La última búsqueda a la que el mapa fue solo: al volver a la pestaña no se vuelve a mover */
  const [encuadrado, setEncuadrado] = useState<string | null>(null);

  const conRutas = vista !== "mapa";
  const { conectado: enVivo } = useEnVivo();
  const estado = useQuery({
    queryKey: ["mapa-rutas-estado", pais],
    queryFn: () => mapaRutas.estado(pais),
    enabled: conRutas,
    // Mientras se actualiza se pregunta siempre (si un aviso en vivo no llega, el avance no se queda quieto);
    // sin actualización, con Nexo en vivo los cambios llegan solos
    refetchInterval: (q) => ((q.state.data as EstadoMapaRutas | undefined)?.enCurso ? 2000 : enVivo ? false : 30_000),
    refetchIntervalInBackground: false,
  });
  const e = estado.data;
  const a = e?.enCurso ?? null;
  const lectura = useQuery({
    queryKey: ["mapa-rutas-foto", pais, e?.version ?? null],
    queryFn: () => mapaRutas.foto(pais),
    enabled: !!e,
    staleTime: Infinity,
    placeholderData: (previo) => previo,
  });
  const foto = lectura.data?.foto ?? null;
  const u = useMemo(() => (foto ? ubicar(foto, pais) : null), [foto, pais]);
  const config = useQuery({ queryKey: ["mapa-rutas-config", pais], queryFn: () => mapaRutas.configuracion(pais), enabled: vista === "distrito", staleTime: 30_000 });
  const grupos = useMemo(() => config.data?.grupos ?? [], [config.data]);
  const gruposElegidos = useMemo(() => (gruposSel ? gruposSel.filter((id) => grupos.some((g) => g.id === id)) : grupos.map((g) => g.id)), [gruposSel, grupos]);
  const todosLosGrupos = gruposElegidos.length === grupos.length;
  /** Los OPL de los grupos elegidos; null mientras no se sabe (se ven todos los de la foto) */
  const visibles = useMemo(() => (config.data ? new Set(grupos.filter((g) => gruposElegidos.includes(g.id)).flatMap((g) => g.opls.map((o) => o.code))) : null), [config.data, grupos, gruposElegidos]);

  /** «Miraflores · Lima», «Huaral · Huaral, Lima», «Viña del Mar · Valparaíso (V)» */
  const rotuloDistrito = useCallback(
    (clave: string, nombre: string) => {
      const [dep, prov] = clave.split("/");
      const zona = mapa.zonas.find((z) => z.nombre === dep || (mapa.provincias && claveDep(z.nombre) === dep))?.nombre ?? dep;
      return `${nombre} · ${prov && claveDep(prov) !== dep ? `${prov}, ` : ""}${regionEnFrase(zona)}`;
    },
    [mapa],
  );
  /** Los distritos a los que llegan los OPL de los grupos elegidos, para buscarlos */
  const distritos = useMemo(() => {
    const m = new Map<string, Sugerencia>();
    if (!foto || !u) return [];
    const guardados = new Set(foto.opls.filter((o) => !o.buscado && (!visibles || visibles.has(o.code))).map((o) => o.code));
    for (const r of foto.rutas) {
      const clave = guardados.has(r.opl) ? u.donde.get(r.distrito)?.sub : null;
      if (clave && !m.has(clave)) m.set(clave, { valor: clave, texto: rotuloDistrito(clave, bonito(foto.lugares[r.distrito]?.distrito ?? r.nombre)) });
    }
    return [...m.values()].sort((x, y) => x.texto.localeCompare(y.texto, "es"));
  }, [foto, u, visibles, rotuloDistrito]);
  const buscarDistrito = (s: Sugerencia) => {
    const [dep, prov] = s.valor.split("/");
    setDistrito(s);
    setGrupoAbierto(null);
    setDestino({ dep, prov: prov || null, sub: s.valor });
  };
  /** El mapa avisa del distrito que queda elegido, para escribirlo en el buscador; `falta`: se buscó uno que el mapa no tiene */
  const alElegirDistrito = useCallback(
    (sub: string | null, nombre: string | null, falta: boolean) => {
      setDistrito((d) => (!sub ? null : d?.valor === sub ? d : { valor: sub, texto: rotuloDistrito(sub, nombre ?? "") }));
      if (falta) notificar(pais === "CL" ? "Esa comuna no está en el mapa" : "Ese distrito no está en el mapa", "Ripley usa otro nombre que el mapa. Sus rutas se ven buscando el OPL en «Por OPL».", "alerta");
    },
    [rotuloDistrito, notificar, pais],
  );

  // Al irse, deja de leer lo que estaba leyendo
  useEffect(() => {
    const mios = cortes.current;
    return () => {
      for (const c of mios.values()) c.abort();
    };
  }, []);
  /** Lee un OPL solo para esta persona, contando el avance por zona */
  const leerOpl = useCallback(
    async (code: string, nombre: string) => {
      cortes.current.get(code)?.abort();
      const corte = new AbortController();
      cortes.current.set(code, corte);
      const poner = (fn: (x: LecturaOpl | undefined) => LecturaOpl) => setLecturas((v) => ({ ...v, [code]: fn(v[code]) }));
      poner((x) => ({ ...x, estado: "leyendo", hechas: 0, total: 0, actual: "Leyendo sus zonas", error: undefined }));
      try {
        let listo = false;
        for await (const ev of mapaRutas.consultar(pais, code, corte.signal)) {
          if (ev.tipo === "avance") poner((x) => ({ ...x, estado: "leyendo", hechas: ev.hechas, total: ev.total, actual: ev.actual }));
          else if (ev.tipo === "error") throw new Error(ev.mensaje);
          else {
            const resultado: ConsultaOplMapa = { opl: ev.opl, lugares: ev.lugares, rutas: ev.rutas, avisos: ev.avisos };
            listo = true;
            poner((x) => ({ estado: "lista", hechas: x?.total ?? 0, total: x?.total ?? 0, actual: "", resultado }));
          }
        }
        if (!listo && !corte.signal.aborted) throw new Error("La lectura se cortó antes de terminar. Vuelve a intentarlo.");
      } catch (err) {
        if (corte.signal.aborted) return;
        poner((x) => ({ hechas: 0, total: 0, actual: "", ...x, estado: "error", error: (err as Error).message }));
        notificar(`No se pudieron leer las rutas de ${`${code} ${nombre}`.trim()}`, (err as Error).message, "mal");
      } finally {
        if (cortes.current.get(code) === corte) cortes.current.delete(code);
      }
    },
    [pais, notificar],
  );
  /** Una zona editada, como quedó en Ripley: en lo que leyó esta persona y en la foto, sin esperar a que llegue la nueva */
  const ponerZona = useCallback(
    (mainZone: string, rutas: RutaDistrito[]) => {
      setLecturas((v) => Object.fromEntries(Object.entries(v).map(([code, x]) => [code, x.resultado ? { ...x, resultado: { ...x.resultado, rutas: conZona(x.resultado.rutas, mainZone, rutas) } } : x])));
      cliente.setQueriesData<{ foto: FotoMapaRutas | null }>({ queryKey: ["mapa-rutas-foto", pais] }, (d) => (d?.foto ? { foto: { ...d.foto, rutas: conZona(d.foto.rutas, mainZone, rutas) } } : d));
      void cliente.invalidateQueries({ queryKey: ["mapa-rutas-estado", pais] });
    },
    [cliente, pais],
  );
  const cancelarLectura = (code: string) => {
    cortes.current.get(code)?.abort();
    setLecturas((v) => {
      const x = v[code];
      if (!x) return v;
      const resto = { ...v };
      // Si ya tenía rutas leídas, se quedan; si no, como si no se hubiera buscado
      if (x.resultado) resto[code] = { ...x, estado: "lista", actual: "" };
      else delete resto[code];
      return resto;
    });
  };
  // Sin escribir, los OPL de la foto; escribiendo, cualquiera de Ripley, como en «Rutas de despacho»
  const buscarOpl = useCallback(
    async (q: string): Promise<Sugerencia[]> => {
      if (q.trim().length < 2) return (foto?.opls ?? []).filter((o) => !o.buscado).map((o) => ({ valor: o.code, cod: o.code, texto: o.nombre }));
      const { opls } = await rutasDespacho.buscar(q, pais);
      setIds((v) => ({ ...v, ...Object.fromEntries(opls.map((o) => [o.code, o.id])) }));
      return opls.map((o) => ({ valor: o.code, cod: o.code, texto: o.nombre }));
    },
    [foto, pais],
  );
  // Sus zonas: las que leyó esta persona, o las de la foto si es un OPL guardado; si no, las que Ripley tiene
  const oplBarra = elegido?.cod ?? null;
  const enFoto = oplBarra ? foto?.opls.find((o) => o.code === oplBarra && !o.buscado) : undefined;
  const propiaBarra = oplBarra ? lecturas[oplBarra]?.resultado : undefined;
  const idBarra = oplBarra ? ids[oplBarra] : undefined;
  const zonasRipley = useQuery({
    queryKey: ["rutas-zonas", pais, idBarra],
    queryFn: () => rutasDespacho.zonas(idBarra!, pais),
    enabled: vista === "opl" && !!idBarra && !enFoto && !propiaBarra,
  });
  const listaZonas = useMemo(() => propiaBarra?.opl.zonas ?? enFoto?.zonas ?? zonasRipley.data ?? [], [propiaBarra, enFoto, zonasRipley.data]);
  const zonasElegidas = zonasSel ? zonasSel.filter((z) => listaZonas.some((x) => x.mainZone === z)) : listaZonas.map((z) => z.mainZone);
  const cargandoZonas = !enFoto && !propiaBarra && zonasRipley.isLoading;
  const lecturaBarra = oplBarra ? lecturas[oplBarra] : undefined;
  const lecturaVista = consulta ? lecturas[consulta.code] : undefined;

  /** Lo que «Por OPL» enseña del OPL buscado: lo que leyó esta persona o, si no, lo guardado en la foto */
  const fuenteOpl = useMemo(() => {
    if (!consulta) return null;
    const enLaFoto = foto?.opls.findIndex((o) => o.code === consulta.code && !o.buscado) ?? -1;
    const propia = lecturas[consulta.code]?.resultado;
    if (propia) {
      const f: FotoMapaRutas = { pais, generado: propia.opl.leidoEn ?? "", usuarioEmail: yo, actualizacionId: null, opls: [propia.opl], lugares: { ...foto?.lugares, ...propia.lugares }, rutas: propia.rutas, avisos: propia.avisos };
      return { foto: f, u: ubicar(f, pais), o: propia.opl, indice: Math.max(0, enLaFoto), propia: true };
    }
    if (foto && u && enLaFoto >= 0) return { foto, u, o: foto.opls[enLaFoto], indice: enLaFoto, propia: false };
    return null;
  }, [consulta, lecturas, foto, u, pais, yo]);

  // «lleva 1 min 12 s»
  useEffect(() => {
    if (!a) return;
    const tic = () => setAhora(Date.now());
    const t0 = setTimeout(tic, 0);
    const t = setInterval(tic, 1000);
    return () => {
      clearTimeout(t0);
      clearInterval(t);
    };
  }, [a]);

  // Avisa cuando termina una actualización (la mía, o la de otra persona si ya estaba mirando)
  const antes = useRef<EstadoMapaRutas | undefined>(undefined);
  useEffect(() => {
    const fue = antes.current?.enCurso;
    antes.current = e;
    if (!fue || e?.enCurso || e?.ultima?.id !== fue.id) return;
    const ul = e.ultima;
    if (ul.estado === "terminada")
      notificar("Rutas del mapa actualizadas", ul.error ?? (ul.usuarioEmail === yo ? "Ya las ve todo el equipo." : `Por ${ul.usuarioEmail ?? "otra persona"}.`), ul.error ? "alerta" : "bien");
    else if (!(ul.estado === "cancelada" && ul.error === `Cancelada por ${yo}.`)) notificar(`La actualización de las rutas ${ESTADO_ACT[ul.estado] ?? ul.estado}`, ul.error ?? undefined, "alerta");
  }, [e]); // eslint-disable-line react-hooks/exhaustive-deps

  /** «Actualizar rutas»: las guardadas (en vivo para todos), de todos los grupos o de los elegidos */
  const lanzar = useCallback(
    async (que: { grupos?: string[] } = {}) => {
      setLanzando(true);
      try {
        await mapaRutas.actualizar(pais, que);
        await cliente.invalidateQueries({ queryKey: ["mapa-rutas-estado", pais] });
      } catch (err) {
        notificar("No se pudieron actualizar las rutas", (err as Error).message, "mal");
        cliente.invalidateQueries({ queryKey: ["mapa-rutas-estado", pais] });
      } finally {
        setLanzando(false);
      }
    },
    [pais, cliente, notificar],
  );
  const actualizar = () => {
    if (!gruposElegidos.length) return;
    void lanzar(todosLosGrupos ? {} : { grupos: gruposElegidos });
  };
  /** «Buscar»: un OPL guardado (o ya leído) se ve al momento; si no, se leen sus rutas solo para esta persona */
  const buscar = (ev: FormEvent) => {
    ev.preventDefault();
    if (!elegido?.cod || !zonasElegidas.length) return;
    const todas = zonasElegidas.length === listaZonas.length;
    setConsulta({ code: elegido.cod, nombre: elegido.texto, zonas: todas ? null : [...zonasElegidas].sort() });
    if (!enFoto && !propiaBarra && lecturaBarra?.estado !== "leyendo") void leerOpl(elegido.cod, elegido.texto);
  };
  const cancelar = async () => {
    if (!a) return;
    try {
      await mapaRutas.cancelar(pais, a.id);
      await cliente.invalidateQueries({ queryKey: ["mapa-rutas-estado", pais] });
      notificar("Actualización cancelada", "Las zonas en marcha terminan; las demás no se leen. La foto anterior sigue a la vista.", "alerta");
    } catch (err) {
      notificar("No se pudo cancelar", (err as Error).message, "mal");
      cliente.invalidateQueries({ queryKey: ["mapa-rutas-estado", pais] });
    }
  };
  const ocupado = lanzando || !!a || !!e?.otroReporte || !e;

  // Los colores del mapa: los del OPL elegido, o cuántos OPL llegan a cada zona
  // Cada pestaña de rutas tiene su mapa: se arma la capa de las que ya se abrieron
  const capas = useMemo(() => {
    const armar = (vista: "opl" | "distrito"): CapaRutas => {
    const vacio = new Map<string, Tinte>();
    const sinFoto = (texto: string): CapaRutas => ({ dep: vacio, prov: vacio, sub: vacio, leyenda: null, panel: { tipo: "vacio", texto } });
    if (vista === "opl") {
      if (!consulta) return sinFoto("Busca un OPL por su código o su nombre, elige sus zonas y pulsa «Buscar».");
      const lect = lecturas[consulta.code];
      // Todavía sin rutas: leyéndolas, o la lectura falló
      if (!fuenteOpl) {
        const quien = `${consulta.code} ${consulta.nombre}`.trim();
        if (lect?.estado === "leyendo") return sinFoto(`Leyendo las rutas de ${quien}${lect.total ? `: ${lect.hechas} de ${nDe(lect.total, "zona", "zonas")}` : ""}…`);
        if (lect?.estado === "error") return sinFoto(`No se pudieron leer las rutas de ${quien}: ${lect.error} Pulsa «Buscar» para intentarlo otra vez.`);
        if (!e || (lectura.isLoading && !foto)) return sinFoto("Cargando las rutas…");
        return sinFoto(`Pulsa «Buscar» para leer las rutas de ${quien}: se leen solo para ti, con todas sus zonas.`);
      }
      const { foto: fOpl, u: uOpl, o, indice: i } = fuenteOpl;
      const zonas = consulta.zonas;
      const clave = `${o.code}|${zonas?.join(",") ?? ""}`;
      const filas = fOpl.rutas.filter((r) => r.opl === o.code && (!zonas || zonas.includes(r.mainZone)));
      const c = contar(filas, uOpl);
      // Cada zona con una variación del color del OPL; un distrito de varias zonas va a rayas con sus colores
      const orden = [...o.zonas.map((z) => z.mainZone), ...new Set(filas.map((r) => r.mainZone).filter((z) => !o.zonas.some((x) => x.mainZone === z)))];
      const colorDe = (z: string) => colorZona(colorOpl(o.color, i), Math.max(0, orden.indexOf(z)));
      const nombreZona = (z: string) => o.zonas.find((x) => x.mainZone === z)?.nombre ?? z;
      const rayas = new Map<string, Rayas>();
      const tintes = (m: Map<string, Conteo>, sub: boolean) =>
        new Map(
          [...m].map(([k, x]) => {
            const zs = orden.filter((z) => x.zonas.has(z));
            const fuerza = x.activos.size ? 58 : 20;
            const de = zs.map(nombreZona).join(" y ");
            const texto = sub ? `${de}: ${x.activos.size ? "ruta activa" : "ruta inactiva"}` : `${de}: ${nDistritos(x.distritos.size, pais)}, ${nActivos(x.activos.size, pais)}`;
            if (zs.length < 2) return [k, { color: colorDe(zs[0] ?? ""), fuerza, texto }];
            const id = `mr-rayas-${zs.map((z) => orden.indexOf(z)).join("-")}-${fuerza}`;
            rayas.set(id, { id, colores: zs.map(colorDe), fuerza });
            return [k, { color: colorDe(zs[0]), fuerza, texto: `Varias zonas · ${texto}`, rayas: id }];
          }),
        );
      const enVista = orden.filter((z) => filas.some((r) => r.mainZone === z));
      const capa = { dep: tintes(c.dep, false), prov: tintes(c.prov, false), sub: tintes(c.sub, true) };
      const muestra = (color: string, p: number) => `color-mix(in srgb, ${color} ${p}%, var(--superficie))`;
      return {
        ...capa,
        rayas: [...rayas.values()],
        leyenda: (
          <>
            {enVista.map((z) => (
              <span key={z}><i style={{ background: muestra(colorDe(z), 58) }} />{nombreZona(z)}</span>
            ))}
            {rayas.size > 0 && (
              <span>
                <i style={{ background: `repeating-linear-gradient(45deg, ${enVista.map((z, n) => `${muestra(colorDe(z), 58)} ${n * 3}px ${(n + 1) * 3}px`).join(", ")})` }} />
                En varias zonas
              </span>
            )}
            <span><i style={{ background: muestra(enVista.length ? colorDe(enVista[0]) : colorOpl(o.color, i), 20) }} />Más claro: solo inactivas</span>
          </>
        ),
        panel: {
          tipo: "opl",
          foto: fOpl,
          u: uOpl,
          opl: o.code,
          zonas,
          clave,
          encuadrar: encuadrado !== clave,
          onEncuadrado: () => setEncuadrado(clave),
          // Vuelve a leerlo solo para esta persona: la foto de todos no cambia
          onReleer: () => void leerOpl(o.code, o.nombre),
          ocupado: lect?.estado === "leyendo",
          colorZona: colorDe,
        },
      };
    }
    if (estado.isError || lectura.isError) return sinFoto("No se pudieron leer las rutas: mira el aviso de arriba.");
    if (!e || (lectura.isLoading && !foto)) return sinFoto("Cargando las rutas…");
    if (!foto || !u)
      return sinFoto(`Todavía no se han leído las rutas de ${NOMBRE_PAIS[pais]}. Arma los grupos en «Configuración» y pulsa «Actualizar rutas».`);
    if (!foto.opls.length) return sinFoto("La foto no tiene OPL: agrégalos a un grupo en «Configuración» y vuelve a actualizar las rutas.");
    if (visibles && !visibles.size) return sinFoto(grupos.length ? "Elige al menos un grupo con OPL para ver sus rutas." : "Todavía no hay grupos: arma el primero en «Configuración».");
    if (config.isLoading) return sinFoto("Cargando los grupos…");
    // Solo los de la configuración, y de ellos los de los grupos que ve esta persona
    const conf = new Set(foto.opls.filter((o) => !o.buscado && (!visibles || visibles.has(o.code))).map((o) => o.code));
    if (!conf.size) return sinFoto("Los OPL de los grupos elegidos todavía no tienen rutas leídas: pulsa «Actualizar rutas».");
    // Con un grupo abierto, el panel y los colores del mapa son solo de sus OPL
    const misGrupos = visibles ? grupos.filter((g) => gruposElegidos.includes(g.id)).map((g) => ({ id: g.id, nombre: g.nombre, codes: g.opls.map((o) => o.code) })) : null;
    const abierto = misGrupos?.find((g) => g.id === grupoAbierto) ?? null;
    const enCapa = (code: string) => conf.has(code) && (!abierto || abierto.codes.includes(code));
    // El color se fija antes de filtrar: el de un OPL no cambia según el grupo que se mire
    const fotoConf = { ...foto, opls: foto.opls.map((o, i) => ({ ...o, color: colorOpl(o.color, i) })).filter((o) => enCapa(o.code)), rutas: foto.rutas.filter((r) => enCapa(r.opl)) };
    const c = contar(fotoConf.rutas, u);
    const max = Math.max(1, ...[...c.sub.values(), ...c.prov.values(), ...c.dep.values()].map((x) => x.opls.size));
    const tintes = (m: Map<string, Conteo>) =>
      new Map([...m].map(([k, x]) => [k, { color: "var(--primario)", fuerza: Math.round(16 + (54 * (x.opls.size - 1)) / Math.max(1, max - 1)), texto: nDe(x.opls.size, "OPL", "OPL") }]));
    const pasos = [...new Set([1, Math.ceil(max / 2), max])];
    return {
      dep: tintes(c.dep),
      prov: tintes(c.prov),
      sub: tintes(c.sub),
      leyenda: (
        <>
          {pasos.map((k) => (
            <span key={k}>
              <i style={{ background: `color-mix(in srgb, var(--primario) ${Math.round(16 + (54 * (k - 1)) / Math.max(1, max - 1))}%, var(--superficie))` }} />
              {nDe(k, "OPL", "OPL")}
            </span>
          ))}
        </>
      ),
      panel: {
        tipo: "distrito",
        foto: fotoConf,
        u,
        grupos: misGrupos,
        abierto,
        onGrupo: setGrupoAbierto,
        // Desde el menú «⋯»: el detalle (una zona, o todas) deja el mapa donde está; «todas sus rutas» lo lleva a ellas
        onVerOpl: (code, { zona, todas }) => {
          const nombre = foto.opls.find((x) => x.code === code)?.nombre ?? code;
          const zonas = zona ? [zona] : null;
          setElegido({ valor: code, cod: code, texto: nombre });
          setZonasSel(zonas);
          setConsulta({ code, nombre, zonas });
          setEncuadrado(todas ? null : `${code}|${zonas?.join(",") ?? ""}`);
          setVista("opl");
        },
      },
    };
    };
    return { opl: abiertas.has("opl") ? armar("opl") : undefined, distrito: abiertas.has("distrito") ? armar("distrito") : undefined };
  }, [abiertas, e, estado.isError, lectura.isError, lectura.isLoading, foto, u, consulta, lecturas, fuenteOpl, leerOpl, visibles, grupos, gruposElegidos, grupoAbierto, config.isLoading, setVista, pais, encuadrado]);
  // Mientras se leen (para esta persona) las rutas del OPL de la barra
  const leyendoBarra = lecturaBarra?.estado === "leyendo";
  const avisosVista = vista === "opl" ? (fuenteOpl?.propia ? fuenteOpl.foto.avisos : (foto?.avisos ?? []).filter((x) => !!consulta && x.startsWith(`${consulta.code} `))) : (foto?.avisos ?? []);

  const selectorModo = (
    <div className="campo">
      <label>Buscar</label>
      <Segmento<Modo>
        etiqueta="Buscar por ruta o por OPL"
        opciones={[
          { valor: "distrito", texto: "Por ruta" },
          { valor: "opl", texto: "Por OPL" },
        ]}
        valor={modo}
        onCambio={setVista}
      />
    </div>
  );

  return (
    <>
      <div className="cabecera">
        <div>
          <h1>{mapa.titulo}</h1>
          <p>{vista === "mapa" ? mapa.descripcion : pais === "CL" ? (DESCRIPCION_CL[vista] ?? DESCRIPCION[vista]) : DESCRIPCION[vista]}</p>
        </div>
      </div>
      <Pestanas
        pestanas={[
          ["mapa", "Mapa"],
          ["rutas", "Rutas"],
          ["config", "Configuración"],
        ]}
        valor={vista === "opl" || vista === "distrito" ? "rutas" : vista}
        onCambio={(p) => setVista(p === "rutas" ? modo : p)}
      />
      {(vista === "opl" || vista === "distrito") && (
        <>
          {vista === "opl" ? (
            <form className="bloque filtros mr-filtros" style={{ gridTemplateColumns: "auto minmax(0, 1.4fr) minmax(0, 1.2fr) auto" }} onSubmit={buscar}>
              {selectorModo}
              <div className="campo">
                <label htmlFor="mr-opl">OPL</label>
                <Buscador
                  key="mr-opl"
                  id="mr-opl"
                  elegido={elegido}
                  buscar={buscarOpl}
                  placeholder="1130 o Miraflores"
                  onElegir={(s) => {
                    setElegido(s);
                    setZonasSel(null);
                  }}
                />
              </div>
              <div className="campo">
                <label htmlFor="mr-zonas">Zona(s)</label>
                <DesplegableVarios
                  id="mr-zonas"
                  valores={zonasElegidas}
                  onCambio={setZonasSel}
                  deshabilitado={!listaZonas.length}
                  cargando={cargandoZonas}
                  vacio={!elegido ? "Elige un OPL" : cargandoZonas ? "Buscando sus zonas…" : listaZonas.length ? "Elige una o varias zonas" : "Sin zonas"}
                  opciones={listaZonas.map((z) => ({ valor: z.mainZone, texto: z.nombre }))}
                />
              </div>
              <button
                className="btn primario"
                style={{ height: 38 }}
                disabled={!elegido || !zonasElegidas.length || leyendoBarra}
                title={enFoto || propiaBarra ? "Ve sus rutas en el mapa" : "Lee sus rutas en Ripley solo para ti: nadie más lo ve y no cambia el mapa del equipo"}
              >
                {leyendoBarra ? <span className="giro-chico" /> : <Icono nombre="buscar" />}
                {leyendoBarra ? (lecturaBarra?.total ? `Leyendo… ${lecturaBarra.hechas}/${lecturaBarra.total}` : "Leyendo…") : "Buscar"}
              </button>
            </form>
          ) : (
            <form className="bloque filtros mr-filtros" style={{ gridTemplateColumns: "auto minmax(0, 1.4fr) minmax(0, 1.2fr) auto" }} onSubmit={(ev) => ev.preventDefault()}>
              {selectorModo}
              <div className="campo">
                <label htmlFor="mr-distrito">{pais === "CL" ? "Comuna" : "Distrito"}</label>
                <Buscador key="mr-distrito" id="mr-distrito" elegido={distrito} opciones={distritos} placeholder={pais === "CL" ? "Providencia" : "Miraflores"} onElegir={buscarDistrito} />
              </div>
              <div className="campo">
                <label htmlFor="mr-grupos">Grupo(s)</label>
                <DesplegableVarios
                  id="mr-grupos"
                  valores={gruposElegidos}
                  onCambio={(v) => setGruposSel(v.length === grupos.length ? null : v)}
                  deshabilitado={!grupos.length}
                  cargando={config.isLoading}
                  vacio={config.isLoading ? "Cargando los grupos…" : grupos.length ? "Elige uno o varios grupos" : "Sin grupos: ármalos en «Configuración»"}
                  opciones={grupos.map((g) => ({ valor: g.id, texto: g.nombre, extra: <span className="tenue mr-op-cuenta">{g.opls.length} OPL</span> }))}
                />
              </div>
              {/* No es el botón del formulario: Enter en el buscador no debe cambiar el mapa de todos */}
              <button
                type="button"
                onClick={actualizar}
                className="btn primario"
                style={{ height: 38 }}
                disabled={ocupado || !gruposElegidos.length}
                title={e?.otroReporte ? `Ya estás ${e.otroReporte.que}: espera a que termine` : todosLosGrupos ? "Lee otra vez las rutas guardadas de todos los grupos: el mapa cambia para todo el equipo" : "Lee otra vez las rutas guardadas de los grupos elegidos: el mapa cambia para todo el equipo"}
              >
                {lanzando || a ? <span className="giro-chico" /> : <Icono nombre="recargar" />}
                {a ? "Actualizando…" : "Actualizar rutas"}
              </button>
              <div className="mr-estado">
                <EstadoRutasLinea e={e} foto={foto} yo={yo} pais={pais} />
              </div>
            </form>
          )}
          {vista === "distrito" && <ProgresoRutas e={e} grupos={config.data?.grupos} yo={yo} ahora={ahora} onCancelar={cancelar} />}
          {vista === "opl" && consulta && lecturaVista?.estado === "leyendo" && (
            <div className="aviso-linea mr-leyendo" role="status">
              <span className="giro-chico" aria-hidden="true" />
              <span>
                Leyendo las rutas de <b>{`${consulta.code} ${consulta.nombre}`.trim()}</b> solo para ti
                {lecturaVista.total ? ` · ${lecturaVista.hechas} de ${nDe(lecturaVista.total, "zona", "zonas")}` : ""}
                {lecturaVista.actual ? ` · ${lecturaVista.actual}` : ""}
              </span>
              <button type="button" className="btn fantasma chico" onClick={() => cancelarLectura(consulta.code)}>
                Cancelar
              </button>
            </div>
          )}
          {(estado.isError || lectura.isError) && (
            <div className="aviso-linea error" role="alert">
              <Icono nombre="info" estilo={{ width: 16 }} />
              <span>{((estado.error ?? lectura.error) as Error).message}</span>
            </div>
          )}
          {avisosVista.length > 0 && (
            <div className="aviso-linea" role="status">
              <Icono nombre="info" estilo={{ width: 16 }} />
              <span>{avisosVista.join(" ")}</span>
            </div>
          )}
        </>
      )}
      {vista === "config" && <ConfiguracionMapaRutasVista pais={pais} yo={yo} ocupado={!!a} />}
      {/* Un mapa por pestaña, independientes: lo que se abre o se acerca en uno no mueve los otros. Los ya abiertos quedan montados (ocultos) para volver como estaban */}
      <EdicionMapaRutas pais={pais} visible={vista === "opl" || vista === "distrito"} onZona={ponerZona}>
      {(["mapa", "opl", "distrito"] as const).map(
        (v) => abiertas.has(v) && <VistaMapa key={v} mapa={mapa} ordenAlfabetico={pais === "PE"} rutas={v === "mapa" ? undefined : capas[v]} activa={vista === v} enlace={v === "distrito" ? { destino, onElegido: alElegirDistrito } : undefined} />,
      )}
      </EdicionMapaRutas>
    </>
  );
}

/** Une el buscador de distritos de la página con su mapa: a dónde ir, y qué distrito quedó elegido */
interface Enlace {
  destino: Destino | null;
  onElegido: (sub: string | null, nombre: string | null, falta: boolean) => void;
}
function EnlaceDistrito({ destino, onElegido, onIr, atendido, sub, nombre, yendo, cargado }: Enlace & { onIr: (d: Destino) => void; atendido: Destino | null; sub: string | null; nombre: string | null; yendo: boolean; cargado: boolean }) {
  const hecho = useRef<Destino | null>(null);
  /** Lo último pedido desde el buscador de lo que ya se sabe si está en el mapa */
  const resuelto = useRef<Destino | null>(null);
  useEffect(() => {
    if (!destino || hecho.current === destino) return;
    hecho.current = destino;
    onIr(destino);
  }, [destino, onIr]);
  useEffect(() => {
    if (yendo) return;
    onElegido(sub, sub ? nombre : null, cargado && !!atendido && resuelto.current !== atendido && atendido.sub !== sub);
    resuelto.current = atendido;
  }, [sub, yendo, atendido]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function VistaMapa({ mapa, ordenAlfabetico, rutas, activa, enlace }: { mapa: Mapa; ordenAlfabetico: boolean; rutas?: CapaRutas; activa: boolean; enlace?: Enlace }) {
  const [encima, setEncima] = useState<string | null>(null);
  const [fija, setFija] = useState<string | null>(null);
  const [provEncima, setProvEncima] = useState<string | null>(null);
  /** Perú: la provincia abierta en sus distritos */
  const [provAbierta, setProvAbierta] = useState<string | null>(null);
  const [subEncima, setSubEncima] = useState<string | null>(null);
  /** En las vistas de rutas: el distrito elegido con un clic, el que se busca al abrir sus distritos y si la lista de departamentos está desplegada */
  const [subElegida, setSubElegida] = useState<string | null>(null);
  const [pendienteSub, setPendienteSub] = useState<{ claves: string[]; elegir: boolean } | null>(null);
  /** Lo último pedido desde el buscador de distritos a donde el mapa ya fue (aunque ya estuviera ahí) */
  const [atendido, setAtendido] = useState<Destino | null>(null);
  const [listaAbierta, setListaAbierta] = useState(false);
  const [comunas, setComunas] = useState<Comuna[] | null>(null);
  /** Perú: el trazo de todas las provincias (se carga al abrir el primer departamento) y los distritos de cada departamento */
  const [provTodas, setProvTodas] = useState<TrazoProvincia[] | null>(null);
  const [distritosPE, setDistritosPE] = useState<Record<string, TrazoDistrito[]>>({});
  /** Los distritos de la provincia recién cerrada, mientras se desvanecen al alejarse */
  const [restos, setRestos] = useState<{ titulo: string; zonas: Subzona[] } | null>(null);
  const [fallo, setFallo] = useState(false);
  /** El tamaño del lienzo en píxeles (sin el transform del zoom) */
  const [lienzo, setLienzo] = useState<Marco | null>(null);
  const [ajuste, setAjuste] = useState<Ajuste>(SIN_AJUSTE);
  /** Mientras se arrastra o se gira la rueda el mapa sigue al ratón sin transición */
  const [libre, setLibre] = useState(false);
  /** Mientras dura un acercamiento: sin nombres ni ratón, para que vaya fluido */
  const [moviendo, setMoviendo] = useState(false);
  const pagina = useAltoDisponible();
  const svgRef = useRef<SVGSVGElement>(null);
  const cajaRef = useRef<HTMLDivElement>(null);
  /** La cámara puesta, la animación en curso y el reloj para volver a pintar nítido tras la rueda o el arrastre */
  const camara = useRef<Camara | null>(null);
  const animacion = useRef<Animation | null>(null);
  const relojQuieto = useRef<ReturnType<typeof setTimeout>>(undefined);
  const arrastre = useRef<{ x: number; y: number; dx: number; dy: number; escala: number } | null>(null);
  const movido = useRef(false);
  const reloj = useRef<ReturnType<typeof setTimeout>>(undefined);
  const relojRestos = useRef<ReturnType<typeof setTimeout>>(undefined);
  /** Lo que mueven el arrastre y la rueda, juntado hasta el próximo fotograma */
  const pendiente = useRef<{ dx?: number; dy?: number; f?: number; p?: { x: number; y: number } } | null>(null);
  const fotograma = useRef(0);

  // Lo que se ve del lienzo, en unidades del mapa (el lienzo es más ancho o más alto que el mapa)
  const marco = useMemo<Marco>(() => {
    const v = mapa.vista;
    if (!lienzo) return v;
    const proporcion = lienzo.ancho / lienzo.alto;
    return proporcion > v.ancho / v.alto ? { ancho: v.alto * proporcion, alto: v.alto } : { ancho: v.ancho, alto: v.ancho / proporcion };
  }, [lienzo, mapa.vista]);
  /** Píxeles por unidad de la vista y dónde cae el origen de la vista en el lienzo */
  const escala = lienzo ? Math.min(lienzo.ancho / mapa.vista.ancho, lienzo.alto / mapa.vista.alto) : 1;
  const origen = lienzo ? { x: (lienzo.ancho - mapa.vista.ancho * escala) / 2, y: (lienzo.alto - mapa.vista.alto * escala) / 2 } : { x: 0, y: 0 };

  const zonaFija = mapa.zonas.find((z) => z.nombre === fija);
  const depFijo = zonaFija && mapa.provincias ? claveDep(zonaFija.nombre) : null;
  const metaProvincias = useMemo(() => (depFijo ? [...(PROVINCIAS_POR_DEP.get(depFijo) ?? [])].sort((x, y) => x.nombre.localeCompare(y.nombre, "es")) : []), [depFijo]);
  const provDep = useMemo(() => (depFijo && provTodas ? provTodas.filter((p) => p.departamento === depFijo) : null), [depFijo, provTodas]);
  const distritosDep = depFijo ? distritosPE[depFijo] : undefined;
  // Lima y Callao: la provincia de Lima, o el Callao directamente
  const esLimaCallao = !!zonaFija && !!mapa.provincias && ((zonaFija.nombre === LIMA.departamento && provAbierta === LIMA.provincia) || zonaFija.nombre === LIMA.directo);

  const detalle = useMemo<Detalle | null>(() => {
    if (esLimaCallao) return LIMA_CALLAO;
    if (provAbierta && distritosDep) {
      return {
        titulo: provAbierta,
        unidad: "distritos",
        zonas: distritosDep.filter((d) => d.provincia === provAbierta).map((d) => ({ nombre: d.nombre, d: d.d, x: d.x, y: d.y, area: d.area, grupo: "", clave: claveSub(depFijo ?? "", provAbierta, d.nombre) })),
        deQue: () => `Distrito de la provincia de ${provAbierta}`,
      };
    }
    if (mapa.comunas && zonaFija && comunas) {
      return {
        titulo: rotuloRegion(zonaFija.nombre),
        unidad: "comunas",
        zonas: comunas.filter((c) => c.region === zonaFija.nombre).map(({ region, ...c }) => ({ ...c, grupo: region, clave: claveSub(region, null, c.nombre) })),
        centro: CENTRO_REGION[zonaFija.nombre],
        deQue: () => `Comuna de la ${regionCompleta(zonaFija.nombre)}`,
      };
    }
    return null;
  }, [esLimaCallao, provAbierta, distritosDep, mapa.comunas, zonaFija, comunas, depFijo]);
  const enDetalle = !!detalle;
  // Lo que falta por llegar: las provincias o los distritos (Perú), o las comunas (Chile)
  const cargando = !!zonaFija && !detalle && (mapa.comunas ? !comunas : !!mapa.provincias && (!provTodas || (!!provAbierta && !distritosDep)));
  const unidadCarga = mapa.comunas ? "comunas" : provAbierta ? "distritos" : "provincias";
  // Las provincias del departamento quedan de fondo también en sus distritos: así se ve de dónde son
  const provFondo = provDep?.length ? provDep : null;
  const trazosProv = !detalle ? provFondo : null;
  const abierta = esLimaCallao ? (zonaFija?.nombre === LIMA.directo ? LIMA.directo : LIMA.provincia) : detalle ? provAbierta : null;
  // Lima y Callao se ven juntos: la otra mitad también se desvanece bajo sus distritos aunque sea de un departamento vecino
  const vecinasAbiertas = useMemo(() => (esLimaCallao ? new Set(["LIMA/Lima", "CALLAO/Callao"]) : NINGUNA), [esLimaCallao]);
  const nombreDep = useCallback((clave: string) => mapa.zonas.find((z) => z.nombre === clave || claveDep(z.nombre) === clave)?.nombre ?? clave, [mapa.zonas]);

  /*
   * Los vecinos que se ven con la zona acercada, con sus provincias (Perú) o sus
   * comunas (Chile), del mismo trazo que las de la zona: así los límites
   * coinciden (el trazo del país es más simple). En Chile se toma más margen: el
   * detalle de sus comunas se puede alejar más allá de la región.
   */
  const trozosVecinos = useMemo<{ t: TrazoVecino; c: ReturnType<typeof caja> }[]>(
    () => (mapa.provincias ? (provTodas ?? []).map((p) => ({ grupo: p.departamento, nombre: p.nombre, d: p.d })) : (comunas ?? []).map((c) => ({ grupo: c.region, nombre: c.nombre, d: c.d }))).map((t) => ({ t, c: caja(t.d) })),
    [mapa.provincias, provTodas, comunas],
  );
  const grupoFijo = mapa.provincias ? depFijo : (zonaFija?.nombre ?? null);
  const fondoListo = mapa.provincias ? !!provFondo : !!comunas && !!zonaFija;
  const cercaZona = useMemo(() => (zonaFija ? (mapa.comunas ? acercar(zonaFija.d, mapa.vista, marco, 120, 0.94) : acercar(zonaFija.d, mapa.vista, marco)) : null), [zonaFija, mapa.comunas, mapa.vista, marco]);
  const vecinas = useMemo(() => {
    if (!cercaZona || !grupoFijo) return [];
    const margen = mapa.comunas ? 0.6 : 0.3;
    const ancho = marco.ancho / cercaZona.zoom, alto = marco.alto / cercaZona.zoom;
    const x0 = ((mapa.vista.ancho - marco.ancho) / 2 - cercaZona.x) / cercaZona.zoom - ancho * margen;
    const y0 = ((mapa.vista.alto - marco.alto) / 2 - cercaZona.y) / cercaZona.zoom - alto * margen;
    const x1 = x0 + ancho * (1 + 2 * margen), y1 = y0 + alto * (1 + 2 * margen);
    return trozosVecinos.filter(({ t, c }) => t.grupo !== grupoFijo && c.x0 < x1 && x0 < c.x1 && c.y0 < y1 && y0 < c.y1).map(({ t }) => t);
  }, [cercaZona, grupoFijo, trozosVecinos, marco, mapa.vista, mapa.comunas]);
  const ocultas = useMemo(() => (fondoListo ? new Set([...vecinas.map((p) => p.grupo), grupoFijo ?? ""].map(nombreDep)) : NINGUNA), [fondoListo, vecinas, grupoFijo, nombreDep]);

  // Acercado: al departamento con sus provincias, o al detalle
  const cerca = useMemo(() => {
    if (detalle) {
      const d = detalle.centro ? detalle.zonas.filter((z) => detalle.centro?.includes(z.nombre)).map((z) => z.d).join("") : mapa.comunas ? (zonaFija?.d ?? "") : detalle.zonas.map((z) => z.d).join("");
      return acercar(d, mapa.vista, marco, 120, 0.94);
    }
    if (!zonaFija) return null;
    return mapa.comunas ? acercar(zonaFija.d, mapa.vista, marco, 120, 0.94) : acercar(zonaFija.d, mapa.vista, marco);
  }, [detalle, zonaFija, mapa.comunas, mapa.vista, marco]);

  // Acercado manda la zona fija; si no, la que está bajo el ratón
  const marcada = cerca ? zonaFija : (mapa.zonas.find((z) => z.nombre === encima) ?? zonaFija);
  const provinciasMarcada = marcada && mapa.provincias ? (PROVINCIAS_POR_DEP.get(claveDep(marcada.nombre)) ?? []) : [];
  const capitalDep = provinciasMarcada.find((p) => p.capitalDep);
  const a = detalle ? ajuste : SIN_AJUSTE;
  const zoom = (cerca?.zoom ?? 1) * a.k;
  const zoomNombres = escalon(zoom);

  /** Un acercamiento con transición: mientras dura, sin nombres ni ratón */
  const animar = useCallback(() => {
    setMoviendo(true);
    clearTimeout(reloj.current);
    reloj.current = setTimeout(() => setMoviendo(false), DURA_ZOOM_MS);
  }, []);
  useEffect(() => () => clearTimeout(reloj.current), []);

  // Los trazos pesan: se cargan aparte la primera vez que se abre cada departamento (Perú) o región (Chile)
  useEffect(() => {
    if (!fija) return;
    let vivo = true;
    if (mapa.comunas && !comunas) {
      import("@/lib/mapa-chile-comunas")
        .then((m) => vivo && setComunas(m.COMUNAS))
        .catch(() => vivo && setFallo(true));
    }
    if (mapa.provincias && !provTodas) {
      CARGAR_PROVINCIAS()
        .then((m) => vivo && setProvTodas(m.PROVINCIAS))
        .catch(() => vivo && setFallo(true));
    }
    // Los distritos se piden ya al abrir el departamento, para que al elegir una provincia estén
    const cargar = depFijo && !distritosPE[depFijo] ? CARGAR_DISTRITOS[depFijo] : undefined;
    if (depFijo && cargar) {
      cargar()
        .then((m) => vivo && setDistritosPE((v) => ({ ...v, [depFijo]: m.DISTRITOS })))
        .catch(() => vivo && setFallo(true));
    }
    return () => {
      vivo = false;
    };
  }, [fija, mapa.comunas, mapa.provincias, comunas, provTodas, depFijo, distritosPE]);

  // Al cerrar una provincia o una región, sus distritos o comunas se desvanecen mientras el mapa se aleja (no desaparecen de golpe)
  const detalleRef = useRef(detalle);
  useEffect(() => {
    detalleRef.current = detalle;
  }, [detalle]);
  const dejarRestos = useCallback(() => {
    const d = detalleRef.current;
    if (!d) return;
    setRestos({ titulo: d.titulo, zonas: d.zonas });
    clearTimeout(relojRestos.current);
    relojRestos.current = setTimeout(() => setRestos(null), ANIM_MS + 350);
  }, []);
  useEffect(() => () => clearTimeout(relojRestos.current), []);

  // El tamaño del lienzo: el de su caja, que no lleva el transform del zoom
  useEffect(() => {
    const caja = cajaRef.current;
    if (!caja) return;
    const observador = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      if (width && height) setLienzo((v) => (v && v.ancho === width && v.alto === height ? v : { ancho: width, alto: height }));
    });
    observador.observe(caja);
    return () => observador.disconnect();
  }, []);

  /*
   * La cámara: pone el transform del <svg> y, si viene de un botón o un clic (no
   * de la rueda ni del arrastre), lo anima desde donde está, aunque haya otra
   * animación a medias. Es el DOM, no React, quien la lleva: así no se vuelve a
   * pintar nada mientras dura.
   */
  const camK = cerca ? zoom : 1;
  const camX = cerca ? a.dx + a.k * cerca.x : 0;
  const camY = cerca ? a.dy + a.k * cerca.y : 0;
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg || !lienzo) return;
    const cx = mapa.vista.ancho / 2, cy = mapa.vista.alto / 2;
    const css = (c: Camara) => `translate(${(cx - c.k * c.mx) * escala}px, ${(cy - c.k * c.my) * escala}px) scale(${c.k})`;
    const destino: Camara = { k: camK, mx: (cx - camX) / camK, my: (cy - camY) / camK };
    // Donde está ahora: la cámara puesta o, a mitad de una animación, la que se ve
    let desde = camara.current;
    const m = animacion.current?.playState === "running" ? /matrix\(([^)]+)\)/.exec(getComputedStyle(svg).transform) : null;
    if (desde && m) {
      const [ka, , , , e, f] = m[1].split(",").map(Number);
      desde = { k: ka, mx: (cx - e / escala) / ka, my: (cy - f / escala) / ka };
    }
    animacion.current?.cancel();
    svg.style.transformOrigin = `${origen.x}px ${origen.y}px`;
    svg.style.transform = css(destino);
    camara.current = destino;
    const igual = !!desde && Math.abs(desde.k / destino.k - 1) < 1e-4 && Math.hypot(desde.mx - destino.mx, desde.my - destino.my) * destino.k < 0.5;
    const sinMovimiento = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!desde || igual || libre || sinMovimiento) {
      // Sin animación: el grosor de los trazos y los nombres ya van con el zoom nuevo (la rueda, al quedarse quieta)
      if (!libre) svg.style.setProperty("--zoom", String(destino.k));
      return;
    }
    // Mientras dura, los trazos van con el zoom más cercano: al acercarse se afinan hasta su grosor, al alejarse no engordan
    svg.style.setProperty("--zoom", String(Math.max(desde.k, destino.k)));
    const anim = svg.animate(pasosCamara(desde, destino).map((c) => ({ transform: css(c) })), { duration: ANIM_MS, easing: "linear" });
    anim.onfinish = () => svg.style.setProperty("--zoom", String(destino.k));
    animacion.current = anim;
  }, [camK, camX, camY, lienzo, escala, origen.x, origen.y, mapa.vista, libre]);

  /** La rueda o el arrastre mueven el mapa: se escala lo ya pintado y, al quedarse quieto, se vuelve a pintar nítido */
  const tocar = useCallback(() => {
    const svg = svgRef.current;
    if (!svg) return;
    svg.style.willChange = "transform";
    clearTimeout(relojQuieto.current);
    relojQuieto.current = setTimeout(() => {
      svg.style.willChange = "";
      if (camara.current) svg.style.setProperty("--zoom", String(camara.current.k));
    }, QUIETO_MS);
  }, []);
  useEffect(() => () => clearTimeout(relojQuieto.current), []);

  /*
   * Un punto de la pantalla en unidades de la vista del mapa (la caja no lleva el
   * zoom del mapa). El panel puede ir con zoom de CSS: el ratón y el rectángulo
   * vienen en píxeles con ese zoom y el lienzo sin él, así que se pasa por
   * `pantalla` (píxeles de pantalla por píxel del lienzo).
   */
  const geo = useRef({ escala, origen });
  useEffect(() => {
    geo.current = { escala, origen };
  });
  const pantalla = useCallback(() => {
    const caja = cajaRef.current;
    return caja && caja.clientWidth ? caja.getBoundingClientRect().width / caja.clientWidth : 1;
  }, []);
  const aVista = useCallback(
    (x: number, y: number) => {
      const r = cajaRef.current?.getBoundingClientRect();
      const { escala: e, origen: o } = geo.current;
      const f = pantalla();
      return r ? { x: ((x - r.left) / f - o.x) / e, y: ((y - r.top) / f - o.y) / e } : { x: 0, y: 0 };
    },
    [pantalla],
  );

  /** Aplica lo juntado por el arrastre y la rueda, una vez por fotograma */
  const programar = useCallback(() => {
    if (fotograma.current) return;
    fotograma.current = requestAnimationFrame(() => {
      fotograma.current = 0;
      const p = pendiente.current;
      pendiente.current = null;
      if (!p) return;
      setAjuste((v) => {
        let n = v;
        if (p.dx !== undefined && p.dy !== undefined) n = { ...n, dx: p.dx, dy: p.dy };
        if (p.f && p.p) n = escalar(n, p.f, p.p);
        return n;
      });
    });
  }, []);
  useEffect(() => () => cancelAnimationFrame(fotograma.current), []);

  // En el detalle la rueda acerca o aleja donde está el ratón (sin desplazar la página)
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !enDetalle) return;
    const alGirar = (e: WheelEvent) => {
      e.preventDefault();
      const p = aVista(e.clientX, e.clientY);
      setLibre(true);
      tocar();
      const prev = pendiente.current ?? {};
      pendiente.current = { ...prev, f: (prev.f ?? 1) * Math.exp(-e.deltaY * 0.0015), p };
      programar();
    };
    svg.addEventListener("wheel", alGirar, { passive: false });
    return () => svg.removeEventListener("wheel", alGirar);
  }, [enDetalle, programar, aVista, tocar]);

  // Al volver a su pestaña, el alto disponible se mide otra vez (oculto no se puede medir)
  useEffect(() => {
    if (activa) dispatchEvent(new Event("resize"));
  }, [activa]);

  // Esc sube un nivel: de los distritos a las provincias, y de ahí a todo el país (solo el mapa que se ve)
  useEffect(() => {
    if (!fija || !activa) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // En las rutas, primero se suelta el distrito elegido
      if (subElegida) {
        setSubElegida(null);
        return;
      }
      dejarRestos();
      if (provAbierta) setProvAbierta(null);
      else setFija(null);
      setSubEncima(null);
      setSubElegida(null);
      setProvEncima(null);
      setAjuste(SIN_AJUSTE);
      setLibre(false);
      animar();
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [fija, provAbierta, animar, dejarRestos, subElegida, activa]);

  const reencuadrar = useCallback(() => {
    setAjuste(SIN_AJUSTE);
    setLibre(false);
    animar();
  }, [animar]);
  const fijar = useCallback(
    (nombre: string) => {
      dejarRestos();
      setFija(nombre);
      setProvEncima(null);
      setProvAbierta(null);
      setSubEncima(null);
      setSubElegida(null);
      setPendienteSub(null);
      setFallo(false);
      reencuadrar();
    },
    [reencuadrar, dejarRestos],
  );
  const soltar = () => {
    dejarRestos();
    setFija(null);
    setProvEncima(null);
    setProvAbierta(null);
    setSubEncima(null);
    setSubElegida(null);
    setPendienteSub(null);
    reencuadrar();
  };
  const abrirProvincia = useCallback(
    (nombre: string) => {
      setProvAbierta(nombre);
      setProvEncima(null);
      setSubEncima(null);
      setSubElegida(null);
      setPendienteSub(null);
      reencuadrar();
    },
    [reencuadrar],
  );
  const cerrarProvincia = () => {
    dejarRestos();
    setProvAbierta(null);
    setSubEncima(null);
    setSubElegida(null);
    setPendienteSub(null);
    reencuadrar();
  };
  const zoomBoton = (f: number) => {
    setLibre(false);
    animar();
    setAjuste((v) => escalar(v, f, { x: mapa.vista.ancho / 2, y: mapa.vista.alto / 2 }));
  };
  /** Lleva unas subzonas al centro y las acerca: una, hasta que se lea; varias, hasta que quepan todas */
  const ajusteHacia = (zs: Subzona[], c0: { zoom: number; x: number; y: number }): Ajuste => {
    const cajas = zs.map((z) => caja(z.d));
    const c = { x0: Math.min(...cajas.map((b) => b.x0)), y0: Math.min(...cajas.map((b) => b.y0)), x1: Math.max(...cajas.map((b) => b.x1)), y1: Math.max(...cajas.map((b) => b.y1)) };
    const deseado = (zs.length > 1 ? 0.7 : 0.5) * Math.min(marco.ancho / (c.x1 - c.x0 || 1), marco.alto / (c.y1 - c.y0 || 1));
    const k = Math.min(AJUSTE_MAX, Math.max(1, deseado / c0.zoom));
    const centro = { x: c0.x + c0.zoom * ((c.x0 + c.x1) / 2), y: c0.y + c0.zoom * ((c.y0 + c.y1) / 2) };
    return { k, dx: mapa.vista.ancho / 2 - k * centro.x, dy: mapa.vista.alto / 2 - k * centro.y };
  };
  const irA = (z: Subzona) => {
    if (!cerca) return;
    setLibre(false);
    animar();
    setAjuste(ajusteHacia([z], cerca));
    setSubEncima(z.nombre);
    if (rutas) setSubElegida(z.nombre);
  };
  const verVarias = (zs: Subzona[]) => {
    if (!cerca) return;
    setLibre(false);
    animar();
    setAjuste(ajusteHacia(zs, cerca));
  };

  /* ── Rutas: ir a una zona desde el panel, y lo que se mira ── */
  const claveZona = useCallback((nombre: string) => (mapa.provincias ? claveDep(nombre) : nombre), [mapa.provincias]);
  const nav: Navegar = {
    nombreDep: (clave) => regionEnFrase(nombreDep(clave)),
    todo: soltar,
    ir: ({ dep, prov, sub, subs }) => {
      const nombre = nombreDep(dep);
      const misma = nombre === fija;
      if (!misma) fijar(nombre);
      const conProvincia = !!mapa.provincias && !!prov && nombre !== LIMA.directo;
      const cambia = !misma || (conProvincia && prov !== provAbierta);
      // Sin un distrito pedido, se suelta el que estuviera elegido
      if (!sub) {
        setSubElegida(null);
        setSubEncima(null);
      }
      if (conProvincia && cambia) abrirProvincia(prov);
      else if (!conProvincia && misma && provAbierta && !sub) cerrarProvincia();
      // Distritos de lo que ya se ve: directo; si no, cuando carguen los distritos de su provincia
      const claves = sub ? [sub] : (subs ?? []);
      const zs = claves.length && !cambia ? (detalle?.zonas.filter((x) => claves.includes(x.clave)) ?? []) : [];
      if (sub && zs.length) irA(zs[0]);
      else if (zs.length) verVarias(zs);
      setPendienteSub(claves.length && !zs.length ? { claves, elegir: !!sub } : null);
    },
  };
  // Lo pedido desde el panel, en cuanto se ven los distritos de su provincia (se ajusta al pintar, sin efecto)
  if (pendienteSub && detalle && cerca) {
    const zs = detalle.zonas.filter((x) => pendienteSub.claves.includes(x.clave));
    setPendienteSub(null);
    if (zs.length) {
      setLibre(false);
      setAjuste(ajusteHacia(zs, cerca));
      if (pendienteSub.elegir) {
        setSubEncima(zs[0].nombre);
        setSubElegida(zs[0].nombre);
      }
    }
  }
  const zElegida = detalle?.zonas.find((z) => z.nombre === subElegida);
  /** El lugar abierto en el mapa, sin contar el distrito elegido */
  const lugar = useMemo<Ambito>(() => {
    if (!zonaFija) return { dep: null, prov: null, sub: null, nombre: null };
    if (esLimaCallao) return zonaFija.nombre === LIMA.directo ? { dep: "CALLAO", prov: null, sub: null, nombre: "Callao" } : { dep: "LIMA", prov: "Lima", sub: null, nombre: "Lima y Callao" };
    // El departamento de Lima también va con el Callao: no puede tener menos rutas que su provincia «Lima y Callao»
    if (mapa.provincias && zonaFija.nombre === LIMA.departamento && !provAbierta) return { dep: "LIMA", prov: null, sub: null, nombre: LIMA_CALLAO.titulo };
    return { dep: claveZona(zonaFija.nombre), prov: mapa.provincias ? provAbierta : null, sub: null, nombre: (mapa.provincias && provAbierta) || regionEnFrase(zonaFija.nombre) };
  }, [zonaFija, esLimaCallao, claveZona, mapa.provincias, provAbierta]);
  const ambito = useMemo<Ambito>(() => {
    if (!zElegida) return lugar;
    const [dep, prov] = zElegida.clave.split("/");
    return { dep, prov: prov || null, sub: zElegida.clave, nombre: zElegida.nombre };
  }, [lugar, zElegida]);
  /** El camino hasta lo que se mira, para volver desde el panel: país › departamento › provincia › distrito */
  const soltarSub = () => {
    setSubElegida(null);
    setSubEncima(null);
    reencuadrar();
  };
  // Perú: departamento y provincia (el Callao se abre directo en sus distritos); Chile: la región
  const conProvincias = !!mapa.provincias && zonaFija?.nombre !== LIMA.directo;
  const migas: Miga[] =
    rutas && zonaFija
      ? [
          { texto: "Todo el país", ir: soltar },
          ...(conProvincias
            ? [
                { texto: zonaFija.nombre, ir: provAbierta ? cerrarProvincia : undefined },
                ...(provAbierta ? [{ texto: esLimaCallao ? LIMA_CALLAO.titulo : provAbierta, ir: zElegida ? soltarSub : undefined }] : []),
              ]
            : [{ texto: rotuloRegion(zonaFija.nombre), ir: zElegida ? soltarSub : undefined }]),
          ...(zElegida ? [{ texto: zElegida.nombre }] : []),
        ]
      : [];
  const tinteDep = useMemo(() => (rutas ? (nombre: string) => rutas.dep.get(claveZona(nombre)) : undefined), [rutas, claveZona]);
  const tinteProv = useMemo(() => (rutas && depFijo ? (p: TrazoProvincia) => rutas.prov.get(claveProv(depFijo, p.nombre)) : undefined), [rutas, depFijo]);
  const tinteVecina = useMemo(
    () => (rutas ? (t: TrazoVecino) => (mapa.provincias ? rutas.prov.get(claveProv(t.grupo, t.nombre)) : rutas.sub.get(claveSub(t.grupo, null, t.nombre))) : undefined),
    [rutas, mapa.provincias],
  );
  const tinteSub = useMemo(() => (rutas ? (z: Subzona) => rutas.sub.get(z.clave) : undefined), [rutas]);
  /** Un clic elige el distrito; se suelta al volver (la flecha o el camino del panel, o Esc), no con otro clic */
  const elegirSub = useCallback((n: string) => setSubElegida(n), []);

  const enLista = useMemo(() => (ordenAlfabetico ? [...mapa.zonas].sort((x, y) => x.nombre.localeCompare(y.nombre, "es")) : mapa.zonas), [ordenAlfabetico, mapa.zonas]);
  // La fuente, en unidades del mapa: la de pantalla, deshecho el zoom y lo que el lienzo encoge o estira el mapa
  const subVisibles = useMemo(() => (detalle ? conRotulo(detalle.zonas, zoomNombres, FUENTE_DISTRITO / zoomNombres / escala) : new Set<string>()), [detalle, zoomNombres, escala]);
  const provVisibles = useMemo(() => (trazosProv ? conRotulo(trazosProv, zoomNombres, FUENTE_PROVINCIA / zoomNombres / escala) : new Set<string>()), [trazosProv, zoomNombres, escala]);
  const subMarcada = detalle?.zonas.find((z) => z.nombre === subEncima);
  const provMarcada = metaProvincias.find((p) => p.nombre === provEncima);
  // Desde una provincia se vuelve a las provincias del departamento; desde el Callao o una región, a la lista del país
  const volverAProvincias = !!detalle && !!provAbierta;

  const nombreLista = detalle ? detalle.unidad === "comunas" && zonaFija ? `Comunas de ${regionEnFrase(zonaFija.nombre)}` : `Distritos de ${detalle.titulo}` : zonaFija && metaProvincias.length ? `Provincias de ${zonaFija.nombre}` : mapa.lista;
  return (
    <>
      <div className={`mapa-pagina${rutas ? " con-rutas" : ""}`} ref={pagina} style={activa ? undefined : { display: "none" }}>
        <section className="bloque mapa-lienzo">
          <div className="md-rotulo" aria-live="polite">
            {detalle ? (
              <>
                <b>{subMarcada?.nombre ?? detalle.titulo}</b>
                <span>{subMarcada ? `${detalle.deQue(subMarcada)}${rutas ? ` · ${rutas.sub.get(subMarcada.clave)?.texto ?? "sin rutas"}` : ""}` : `${detalle.zonas.length} ${detalle.unidad} · arrastra para moverte, rueda para acercar`}</span>
              </>
            ) : cargando && zonaFija ? (
              <>
                <b>{(mapa.provincias && provAbierta) || rotuloRegion(zonaFija.nombre)}</b>
                <span>{fallo ? `No se pudieron cargar sus ${unidadCarga}` : `Cargando sus ${unidadCarga}…`}</span>
              </>
            ) : marcada ? (
              <>
                <b>{rotuloRegion(marcada.nombre)}</b>
                {rutas && <span className="md-rotulo-ruta">{(provMarcada && depFijo ? rutas.prov.get(claveProv(depFijo, provMarcada.nombre)) : rutas.dep.get(claveZona(marcada.nombre)))?.texto ?? "Sin rutas"}</span>}
                {mapa.provincias ? (
                  <span>
                    {provMarcada
                      ? `Provincia ${provMarcada.nombre} · capital: ${provMarcada.capital} · clic para ver sus distritos`
                      : `${provinciasMarcada.length} ${provinciasMarcada.length === 1 ? "provincia" : "provincias"}${capitalDep ? ` · capital: ${capitalDep.capital}` : ""}${cerca ? " · clic en una para ver sus distritos" : " · clic para verlas"}`}
                  </span>
                ) : (
                  mapa.comunas && <span>Clic para ver sus comunas</span>
                )}
              </>
            ) : (
              <span>Nada marcado</span>
            )}
            {volverAProvincias && zonaFija && (
              <button type="button" className="btn secundario chico" onClick={cerrarProvincia}>
                <Icono nombre="izquierda" />
                Provincias de {zonaFija.nombre}
              </button>
            )}
            {cerca && (
              <button type="button" className={`btn secundario chico${volverAProvincias ? " junto" : ""}`} onClick={soltar}>
                <Icono nombre="ampliar" />
                Ver todo el país
              </button>
            )}
          </div>

          {detalle && (
            <div className="md-controles" role="group" aria-label="Acercar o alejar">
              <button type="button" className="btn secundario icono chico" aria-label="Acercar" title="Acercar" onClick={() => zoomBoton(1.5)}>
                <Icono nombre="mas" />
              </button>
              <button type="button" className="btn secundario icono chico" aria-label="Alejar" title="Alejar" onClick={() => zoomBoton(1 / 1.5)}>
                <Icono nombre="menos" />
              </button>
              <button type="button" className="btn secundario icono chico" aria-label="Volver al encuadre" title="Volver al encuadre" onClick={reencuadrar}>
                <Icono nombre="revertir" />
              </button>
            </div>
          )}

          {rutas?.leyenda && <div className="md-leyenda">{rutas.leyenda}</div>}

          <div className="md-caja" ref={cajaRef}>
          <svg
            ref={svgRef}
            className={detalle ? "arrastrable" : undefined}
            style={{ "--escala": escala } as CSSProperties}
            viewBox={`0 0 ${mapa.vista.ancho} ${mapa.vista.alto}`}
            role="img"
            aria-label={mapa.titulo}
            onMouseLeave={() => {
              setEncima(null);
              setProvEncima(null);
              setSubEncima(null);
            }}
            onPointerDown={(e) => {
              movido.current = false;
              if (!detalle || e.button !== 0) return;
              arrastre.current = { x: e.clientX, y: e.clientY, dx: ajuste.dx, dy: ajuste.dy, escala: 1 / (escala * pantalla()) };
              movido.current = false;
            }}
            onPointerMove={(e) => {
              const ini = arrastre.current;
              if (!ini) return;
              const mx = e.clientX - ini.x, my = e.clientY - ini.y;
              if (!movido.current) {
                if (Math.hypot(mx, my) < 4) return;
                movido.current = true;
                e.currentTarget.setPointerCapture(e.pointerId);
                setLibre(true);
              }
              tocar();
              pendiente.current = { ...pendiente.current, dx: ini.dx + mx * ini.escala, dy: ini.dy + my * ini.escala };
              programar();
            }}
            onPointerUp={() => (arrastre.current = null)}
            onPointerCancel={() => (arrastre.current = null)}
          >
            {/* Lo que está en varias zonas va a rayas: unos 7 px de pantalla por color, a cualquier zoom */}
            {!!rutas?.rayas?.length && (
              <defs>
                {rutas.rayas.map((r) => {
                  const w = 7 / (zoomNombres * escala);
                  const total = w * r.colores.length;
                  return (
                    <pattern key={r.id} id={r.id} patternUnits="userSpaceOnUse" width={total} height={total} patternTransform="rotate(45)">
                      {r.colores.map((c, n) => (
                        <rect key={n} x={n * w} y={0} width={w} height={total} style={{ fill: `color-mix(in srgb, ${c} ${r.fuerza}%, var(--superficie))` }} />
                      ))}
                    </pattern>
                  );
                })}
              </defs>
            )}
            <g
              className={`md-zoom${cerca ? " cerca" : ""}${detalle ? " detalle" : ""}${provFondo ? " con-provincias" : ""}${moviendo ? " moviendo" : ""}${rutas ? " rutas" : ""}`}
            >
              <CapaPais zonas={mapa.zonas} marcada={marcada?.nombre} cerca={!!cerca} ocultas={ocultas} onEncima={setEncima} onElegir={fijar} tinte={tinteDep} />

              {/* Los vecinos y las provincias del departamento, encima del país para poder señalarlas; se quedan al abrir una provincia */}
              {fondoListo && vecinas.length > 0 && <CapaVecinas key={`v-${grupoFijo}`} trazos={vecinas} abiertas={vecinasAbiertas} nombreDep={nombreDep} onElegir={fijar} movido={movido} tinte={tinteVecina} />}
              {provFondo && <CapaProvincias key={`p-${depFijo}`} trazos={provFondo} encima={detalle ? null : provEncima} abierta={abierta} onEncima={detalle ? nada : setProvEncima} onAbrir={abrirProvincia} movido={movido} tinte={tinteProv} />}

              {/* El contorno va encima de todo para que los vecinos no lo tapen; el halo es un trazo ancho y tenue (más barato que un filtro) */}
              {marcada && !detalle && (
                <g className="md-contorno-g">
                  <path className="md-contorno-halo" d={marcada.d} />
                  <path className="md-contorno" d={marcada.d} />
                </g>
              )}

              {/* El detalle: distritos o comunas, con sus límites */}
              {(detalle ?? restos) && (
                <CapaSubzonas key={(detalle ?? restos)?.titulo} zonas={(detalle ?? restos)?.zonas ?? []} encima={detalle ? subEncima : null} saliendo={!detalle} aparece={!!mapa.provincias} onEncima={detalle ? setSubEncima : nada} arrastre={arrastre} movido={movido} tinte={tinteSub} elegida={detalle && rutas ? subElegida : null} onElegir={detalle && rutas ? elegirSub : undefined} />
              )}
              {/* El distrito elegido en las rutas: un contorno grueso encima de todo, con un halo, para que se vea a cualquier zoom */}
              {rutas && zElegida && (
                <g className="md-elegida-g">
                  <path className="md-elegida-halo" d={zElegida.d} />
                  <path className="md-elegida-linea" d={zElegida.d} />
                </g>
              )}
              {detalle && <CapaNombres zonas={detalle.zonas} visibles={subVisibles} encima={subEncima ?? (rutas ? (zElegida?.nombre ?? null) : null)} clase="md-distrito-nombre" />}
              {trazosProv && <CapaNombres zonas={trazosProv} visibles={provVisibles} encima={provEncima} clase="md-prov-nombre" />}

              {!cerca && (
                <g className="md-nombres">
                  {mapa.zonas.map((z) =>
                    mapa.sinRotulo?.includes(z.nombre) && z.nombre !== marcada?.nombre ? null : (
                      <text key={z.nombre} className={`md-nombre${mapa.rotulosFuera ? " fuera" : ""}${z.nombre === marcada?.nombre ? " activo" : ""}`} x={z.x} y={z.y}>
                        {rotuloRegion(z.nombre)}
                      </text>
                    ),
                  )}
                </g>
              )}

              {/* La capital del departamento, sin acercar (acercado ya se lee el nombre de su provincia) */}
              {!cerca && capitalDep && (
                <g className="md-capital dep">
                  <title>{`${capitalDep.capital}, capital de ${marcada?.nombre}`}</title>
                  <circle cx={capitalDep.cx} cy={capitalDep.cy} r={4.5} />
                  <text x={capitalDep.cx} y={capitalDep.cy - 8} style={{ fontSize: 9 }}>
                    {capitalDep.capital}
                  </text>
                </g>
              )}
            </g>
          </svg>
          </div>
        </section>

        {enlace && (
          <EnlaceDistrito
            {...enlace}
            onIr={(d) => {
              setListaAbierta(false);
              nav.ir(d);
              setAtendido(d);
            }}
            atendido={atendido}
            sub={ambito.sub}
            nombre={ambito.nombre}
            yendo={!!pendienteSub?.elegir}
            cargado={!!detalle}
          />
        )}
        <aside className="bloque mapa-lista" aria-label={rutas && !listaAbierta ? "Rutas" : nombreLista}>
          {/* En las vistas de rutas la lista queda plegada: el espacio es para las rutas */}
          {rutas && (
            <div className="md-plegable">
              <button type="button" className="btn fantasma chico" aria-expanded={listaAbierta} onClick={() => setListaAbierta((v) => !v)}>
                {nombreLista}
                <Icono nombre={listaAbierta ? "arriba" : "abajo"} />
              </button>
            </div>
          )}
          {rutas && !listaAbierta ? (
            <PanelRutas c={rutas.panel} ambito={ambito} lugar={lugar} yendo={!!pendienteSub?.elegir} nav={nav} migas={migas} />
          ) : detalle ? (
            <>
              <div className="md-lista-cab">
                <button type="button" className="btn fantasma chico" onClick={volverAProvincias ? cerrarProvincia : soltar}>
                  <Icono nombre="izquierda" />
                  {volverAProvincias && zonaFija ? `Provincias de ${zonaFija.nombre}` : mapa.lista}
                </button>
              </div>
              <p className="md-lista-titulo">
                {detalle.titulo} · {detalle.zonas.length} {detalle.unidad}
              </p>
              <ul>
                {detalle.zonas.map((z, i) => [
                  detalle.unidad === "distritos" && z.grupo && (i === 0 || detalle.zonas[i - 1].grupo !== z.grupo) && (
                    <li key={`grupo-${z.grupo}`} className="md-lista-grupo">
                      {z.grupo}
                    </li>
                  ),
                  <li key={z.nombre}>
                    <button
                      type="button"
                      className={z.nombre === subEncima ? "activo" : ""}
                      onMouseEnter={() => setSubEncima(z.nombre)}
                      onMouseLeave={() => setSubEncima(null)}
                      onFocus={() => setSubEncima(z.nombre)}
                      onBlur={() => setSubEncima(null)}
                      onClick={() => irA(z)}
                    >
                      {z.nombre}
                    </button>
                  </li>,
                ])}
              </ul>
            </>
          ) : zonaFija && metaProvincias.length ? (
            <>
              <div className="md-lista-cab">
                <button type="button" className="btn fantasma chico" onClick={soltar}>
                  <Icono nombre="izquierda" />
                  {mapa.lista}
                </button>
              </div>
              <p className="md-lista-titulo">
                {zonaFija.nombre} · {metaProvincias.length} {metaProvincias.length === 1 ? "provincia" : "provincias"}
              </p>
              <ul>
                {metaProvincias.map((p) => (
                  <li key={p.nombre}>
                    <button
                      type="button"
                      className={p.nombre === provEncima ? "activo" : ""}
                      title={`Ver los distritos de ${p.nombre}`}
                      onMouseEnter={() => setProvEncima(p.nombre)}
                      onMouseLeave={() => setProvEncima(null)}
                      onFocus={() => setProvEncima(p.nombre)}
                      onBlur={() => setProvEncima(null)}
                      onClick={() => abrirProvincia(p.nombre)}
                    >
                      <span className="md-prov-fila">
                        {p.nombre}
                        <small>{p.capitalDep ? `${p.capital} · capital` : p.capital}</small>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <p className="md-lista-titulo">{mapa.lista}</p>
              <ul>
                {enLista.map((z) => (
                  <li key={z.nombre}>
                    <button
                      type="button"
                      className={z.nombre === marcada?.nombre ? "activo" : ""}
                      onMouseEnter={() => setEncima(z.nombre)}
                      onMouseLeave={() => setEncima(null)}
                      onFocus={() => setEncima(z.nombre)}
                      onBlur={() => setEncima(null)}
                      onClick={() => fijar(z.nombre)}
                    >
                      {numeroRegion(z.nombre) && <span className="md-numero">{numeroRegion(z.nombre)}</span>}
                      {z.nombre}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </aside>
      </div>
    </>
  );
}
