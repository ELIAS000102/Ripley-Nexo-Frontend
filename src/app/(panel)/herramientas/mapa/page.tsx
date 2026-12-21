"use client";

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Icono } from "@/componentes/icono";
import { useAltoDisponible } from "@/hooks/use-alto-disponible";
import { usePais } from "@/hooks/use-pais";
import type { Pais } from "@/lib/api/sesion";
import { limpiar } from "@/lib/formato";
import { REGIONES, VISTA_CHILE } from "@/lib/mapa-chile";
import type { Comuna } from "@/lib/mapa-chile-comunas";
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
 */

/** Un distrito o una comuna: lo que se dibuja con sus límites dentro del detalle */
interface Subzona {
  nombre: string;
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
/** El departamento como en PROVINCIAS_PE y mapa-peru-detalle: «La Libertad» → «LA LIBERTAD» */
const claveDep = (nombre: string) => limpiar(nombre).toUpperCase();

const PROVINCIAS_POR_DEP = new Map<string, Provincia[]>();
for (const p of PROVINCIAS_PE) PROVINCIAS_POR_DEP.set(p.departamento, [...(PROVINCIAS_POR_DEP.get(p.departamento) ?? []), p]);

/** La provincia de Lima y el Callao se ven juntos, con el detalle de mapa-lima-distritos */
const LIMA = { departamento: "Lima", provincia: "Lima", directo: "Callao" };
const LIMA_CALLAO: Detalle = {
  titulo: "Lima y Callao",
  unidad: "distritos",
  zonas: DISTRITOS_LIMA_CALLAO.map(({ provincia, ...z }) => ({ ...z, grupo: provincia === "Callao" ? "Callao" : `Provincia de ${provincia}` })),
  centro: ["Lima", "Breña", "La Victoria", "Lince", "Jesús María", "Pueblo Libre", "Magdalena del Mar", "San Miguel", "San Isidro", "Miraflores", "Barranco", "Surquillo", "San Borja", "San Luis", "Rímac", "El Agustino", "Santa Anita", "Independencia", "Los Olivos", "San Martín de Porres", "Callao", "Bellavista", "La Perla", "La Punta", "Carmen de la Legua Reynoso", "Chorrillos"],
  deQue: (z) => (z.grupo === "Callao" ? "Distrito del Callao" : "Distrito de la provincia de Lima"),
};

/** Regiones cuyo primer encuadre es su ciudad, donde las comunas son pequeñas: el Gran Santiago */
const CENTRO_REGION: Record<string, string[]> = {
  Metropolitana: ["Santiago", "Cerrillos", "Cerro Navia", "Conchalí", "El Bosque", "Estación Central", "Huechuraba", "Independencia", "La Cisterna", "La Florida", "La Granja", "La Pintana", "La Reina", "Las Condes", "Lo Espejo", "Lo Prado", "Macul", "Maipú", "Ñuñoa", "Pedro Aguirre Cerda", "Peñalolén", "Providencia", "Quilicura", "Quinta Normal", "Recoleta", "Renca", "San Joaquín", "San Miguel", "San Ramón", "Vitacura", "Puente Alto"],
};

const nombreRegion = (region: string) => (region === "Metropolitana" ? "Región Metropolitana" : `Región de ${region}`);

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
    descripcion: "Las 16 regiones, de norte a sur. Pasa el ratón por una para marcar su contorno; haz clic para ver sus comunas.",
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
const CapaPais = memo(function CapaPais({ zonas, marcada, cerca, ocultas, onEncima, onElegir }: { zonas: Departamento[]; marcada?: string; cerca: boolean; ocultas: Set<string>; onEncima: (n: string | null) => void; onElegir: (n: string) => void }) {
  return zonas.map((z, i) => (
    <path
      key={z.nombre}
      className={`md-dep${z.nombre === marcada ? " activo" : ""}${ocultas.has(z.nombre) ? " oculta" : ""}`}
      d={z.d}
      pathLength={1}
      style={{ animationDelay: `${(i % 9) * 0.07}s` }}
      onMouseEnter={() => !cerca && onEncima(z.nombre)}
      onClick={() => onElegir(z.nombre)}
    >
      <title>{z.nombre}</title>
    </path>
  ));
});

/** Las provincias del departamento abierto; la `abierta` (la que se ve en distritos) se desvanece bajo ellos */
const CapaProvincias = memo(function CapaProvincias({ trazos, encima, abierta, onEncima, onAbrir, movido }: { trazos: TrazoProvincia[]; encima: string | null; abierta: string | null; onEncima: (n: string | null) => void; onAbrir: (n: string) => void; movido: RefObject<boolean> }) {
  return (
    <g className="md-capa">
      {trazos.map((p) => (
        <path
          key={p.nombre}
          className={`md-prov${p.nombre === encima ? " encima" : ""}${p.nombre === abierta ? " abierta" : ""}`}
          d={p.d}
          onMouseEnter={() => onEncima(p.nombre)}
          onMouseLeave={() => onEncima(null)}
          onClick={() => !movido.current && p.nombre !== abierta && onAbrir(p.nombre)}
        >
          <title>{`${p.nombre}: clic para ver sus distritos`}</title>
        </path>
      ))}
    </g>
  );
});

/** Una provincia (Perú) o comuna (Chile) de una zona vecina; `grupo`: su departamento o región */
type TrazoVecino = { grupo: string; nombre: string; d: string };

/** Las zonas vecinas, tenues, con sus provincias o comunas: sus límites coinciden con los de la abierta */
const CapaVecinas = memo(function CapaVecinas({ trazos, abiertas, nombreDep, onElegir, movido }: { trazos: TrazoVecino[]; abiertas: Set<string>; nombreDep: (clave: string) => string; onElegir: (n: string) => void; movido: RefObject<boolean> }) {
  return (
    <g className="md-capa">
      {trazos.map((p) => (
        <path key={`${p.grupo}/${p.nombre}`} className={`md-vecina${abiertas.has(`${p.grupo}/${p.nombre}`) ? " abierta" : ""}`} d={p.d} onClick={() => !movido.current && onElegir(nombreDep(p.grupo))}>
          <title>{`${p.nombre} (${nombreDep(p.grupo)}): clic para ver ${nombreDep(p.grupo)}`}</title>
        </path>
      ))}
    </g>
  );
});

/**
 * Distritos o comunas. `aparece`: aparecen al llegar el zoom, sobre su provincia
 * (Perú); las comunas de una región están desde el clic, como las provincias de
 * un departamento. `saliendo`: los de la provincia o región que se acaba de
 * cerrar, que se desvanecen al terminar de alejarse.
 */
const CapaSubzonas = memo(function CapaSubzonas({ zonas, encima, saliendo, aparece, onEncima, arrastre, movido }: { zonas: Subzona[]; encima: string | null; saliendo: boolean; aparece: boolean; onEncima: (n: string | null) => void; arrastre: RefObject<unknown>; movido: RefObject<boolean> }) {
  return (
    <g className={`md-capa${aparece ? " sub" : ""}${saliendo ? " saliendo" : ""}`}>
      {zonas.map((z) => (
        <path
          key={z.nombre}
          className={`md-distrito${z.grupo === "Callao" ? " callao" : ""}${z.nombre === encima ? " encima" : ""}`}
          d={z.d}
          onMouseEnter={() => !arrastre.current && onEncima(z.nombre)}
          onMouseLeave={() => !arrastre.current && onEncima(null)}
          onClick={() => !movido.current && onEncima(z.nombre)}
        >
          <title>{z.nombre}</title>
        </path>
      ))}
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
  return <VistaMapa key={pais} mapa={MAPAS[pais]} ordenAlfabetico={pais === "PE"} />;
}

function VistaMapa({ mapa, ordenAlfabetico }: { mapa: Mapa; ordenAlfabetico: boolean }) {
  const [encima, setEncima] = useState<string | null>(null);
  const [fija, setFija] = useState<string | null>(null);
  const [provEncima, setProvEncima] = useState<string | null>(null);
  /** Perú: la provincia abierta en sus distritos */
  const [provAbierta, setProvAbierta] = useState<string | null>(null);
  const [subEncima, setSubEncima] = useState<string | null>(null);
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
        zonas: distritosDep.filter((d) => d.provincia === provAbierta).map((d) => ({ nombre: d.nombre, d: d.d, x: d.x, y: d.y, area: d.area, grupo: "" })),
        deQue: () => `Distrito de la provincia de ${provAbierta}`,
      };
    }
    if (mapa.comunas && zonaFija && comunas) {
      return {
        titulo: zonaFija.nombre,
        unidad: "comunas",
        zonas: comunas.filter((c) => c.region === zonaFija.nombre).map(({ region, ...c }) => ({ ...c, grupo: region })),
        centro: CENTRO_REGION[zonaFija.nombre],
        deQue: () => `Comuna de la ${nombreRegion(zonaFija.nombre)}`,
      };
    }
    return null;
  }, [esLimaCallao, provAbierta, distritosDep, mapa.comunas, zonaFija, comunas]);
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

  // Esc sube un nivel: de los distritos a las provincias, y de ahí a todo el país
  useEffect(() => {
    if (!fija) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      dejarRestos();
      if (provAbierta) setProvAbierta(null);
      else setFija(null);
      setSubEncima(null);
      setProvEncima(null);
      setAjuste(SIN_AJUSTE);
      setLibre(false);
      animar();
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [fija, provAbierta, animar, dejarRestos]);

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
    reencuadrar();
  };
  const abrirProvincia = useCallback(
    (nombre: string) => {
      setProvAbierta(nombre);
      setProvEncima(null);
      setSubEncima(null);
      reencuadrar();
    },
    [reencuadrar],
  );
  const cerrarProvincia = () => {
    dejarRestos();
    setProvAbierta(null);
    setSubEncima(null);
    reencuadrar();
  };
  const zoomBoton = (f: number) => {
    setLibre(false);
    animar();
    setAjuste((v) => escalar(v, f, { x: mapa.vista.ancho / 2, y: mapa.vista.alto / 2 }));
  };
  /** Lleva una subzona al centro y la acerca hasta que se lea */
  const irA = (z: Subzona) => {
    if (!cerca) return;
    const c = caja(z.d);
    const deseado = 0.5 * Math.min(marco.ancho / (c.x1 - c.x0 || 1), marco.alto / (c.y1 - c.y0 || 1));
    const k = Math.min(AJUSTE_MAX, Math.max(1, deseado / cerca.zoom));
    const centro = { x: cerca.x + cerca.zoom * ((c.x0 + c.x1) / 2), y: cerca.y + cerca.zoom * ((c.y0 + c.y1) / 2) };
    setLibre(false);
    animar();
    setAjuste({ k, dx: mapa.vista.ancho / 2 - k * centro.x, dy: mapa.vista.alto / 2 - k * centro.y });
    setSubEncima(z.nombre);
  };

  const enLista = useMemo(() => (ordenAlfabetico ? [...mapa.zonas].sort((x, y) => x.nombre.localeCompare(y.nombre, "es")) : mapa.zonas), [ordenAlfabetico, mapa.zonas]);
  const subVisibles = useMemo(() => (detalle ? conRotulo(detalle.zonas, zoomNombres, FUENTE_DISTRITO / zoomNombres) : new Set<string>()), [detalle, zoomNombres]);
  const provVisibles = useMemo(() => (trazosProv ? conRotulo(trazosProv, zoomNombres, FUENTE_PROVINCIA / zoomNombres) : new Set<string>()), [trazosProv, zoomNombres]);
  const subMarcada = detalle?.zonas.find((z) => z.nombre === subEncima);
  const provMarcada = metaProvincias.find((p) => p.nombre === provEncima);
  // Desde una provincia se vuelve a las provincias del departamento; desde el Callao o una región, a la lista del país
  const volverAProvincias = !!detalle && !!provAbierta;

  return (
    <>
      <div className="cabecera">
        <div>
          <h1>{mapa.titulo}</h1>
          <p>{mapa.descripcion}</p>
        </div>
      </div>

      <div className="mapa-pagina" ref={pagina}>
        <section className="bloque mapa-lienzo">
          <div className="md-rotulo" aria-live="polite">
            {detalle ? (
              <>
                <b>{subMarcada?.nombre ?? detalle.titulo}</b>
                <span>{subMarcada ? detalle.deQue(subMarcada) : `${detalle.zonas.length} ${detalle.unidad} · arrastra para moverte, rueda para acercar`}</span>
              </>
            ) : cargando && zonaFija ? (
              <>
                <b>{(mapa.provincias && provAbierta) || zonaFija.nombre}</b>
                <span>{fallo ? `No se pudieron cargar sus ${unidadCarga}` : `Cargando sus ${unidadCarga}…`}</span>
              </>
            ) : marcada ? (
              <>
                <b>{marcada.nombre}</b>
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

          <div className="md-caja" ref={cajaRef}>
          <svg
            ref={svgRef}
            className={detalle ? "arrastrable" : undefined}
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
            <g
              className={`md-zoom${cerca ? " cerca" : ""}${detalle ? " detalle" : ""}${provFondo ? " con-provincias" : ""}${moviendo ? " moviendo" : ""}`}
            >
              <CapaPais zonas={mapa.zonas} marcada={marcada?.nombre} cerca={!!cerca} ocultas={ocultas} onEncima={setEncima} onElegir={fijar} />

              {/* Los vecinos y las provincias del departamento, encima del país para poder señalarlas; se quedan al abrir una provincia */}
              {fondoListo && vecinas.length > 0 && <CapaVecinas key={`v-${grupoFijo}`} trazos={vecinas} abiertas={vecinasAbiertas} nombreDep={nombreDep} onElegir={fijar} movido={movido} />}
              {provFondo && <CapaProvincias key={`p-${depFijo}`} trazos={provFondo} encima={detalle ? null : provEncima} abierta={abierta} onEncima={detalle ? nada : setProvEncima} onAbrir={abrirProvincia} movido={movido} />}

              {/* El contorno va encima de todo para que los vecinos no lo tapen; el halo es un trazo ancho y tenue (más barato que un filtro) */}
              {marcada && !detalle && (
                <g className="md-contorno-g">
                  <path className="md-contorno-halo" d={marcada.d} />
                  <path className="md-contorno" d={marcada.d} />
                </g>
              )}

              {/* El detalle: distritos o comunas, con sus límites */}
              {(detalle ?? restos) && (
                <CapaSubzonas key={(detalle ?? restos)?.titulo} zonas={(detalle ?? restos)?.zonas ?? []} encima={detalle ? subEncima : null} saliendo={!detalle} aparece={!!mapa.provincias} onEncima={detalle ? setSubEncima : nada} arrastre={arrastre} movido={movido} />
              )}
              {detalle && <CapaNombres zonas={detalle.zonas} visibles={subVisibles} encima={subEncima} clase="md-distrito-nombre" />}
              {trazosProv && <CapaNombres zonas={trazosProv} visibles={provVisibles} encima={provEncima} clase="md-prov-nombre" />}

              {!cerca && (
                <g className="md-nombres">
                  {mapa.zonas.map((z) =>
                    mapa.sinRotulo?.includes(z.nombre) && z.nombre !== marcada?.nombre ? null : (
                      <text key={z.nombre} className={`md-nombre${mapa.rotulosFuera ? " fuera" : ""}${z.nombre === marcada?.nombre ? " activo" : ""}`} x={z.x} y={z.y}>
                        {z.nombre}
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

        <aside className="bloque mapa-lista" aria-label={detalle ? `${detalle.unidad === "comunas" ? "Comunas" : "Distritos"} de ${detalle.titulo}` : zonaFija && metaProvincias.length ? `Provincias de ${zonaFija.nombre}` : mapa.lista}>
          {detalle ? (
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
