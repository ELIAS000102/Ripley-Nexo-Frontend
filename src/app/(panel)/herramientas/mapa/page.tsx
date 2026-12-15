"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Icono } from "@/componentes/icono";
import { useAltoDisponible } from "@/hooks/use-alto-disponible";
import { usePais } from "@/hooks/use-pais";
import type { Pais } from "@/lib/api/sesion";
import { limpiar } from "@/lib/formato";
import { REGIONES, VISTA_CHILE } from "@/lib/mapa-chile";
import type { Comuna } from "@/lib/mapa-chile-comunas";
import { DISTRITOS_LIMA_CALLAO } from "@/lib/mapa-lima-distritos";
import { DEPARTAMENTOS, VISTA, type Departamento } from "@/lib/mapa-peru";
import { PROVINCIAS_PE, type Provincia } from "@/lib/mapa-peru-provincias";

/*
 * Mapa: el país del apartado (Perú por departamentos, con los mismos trazos
 * del panel de entrada; Chile por regiones). Aparece trazándose como en la
 * entrada. Al pasar el ratón por una zona (o por su nombre en la lista) se
 * marca su contorno.
 *
 * En Perú, al hacer clic en un departamento el mapa se acerca a él y marca la
 * capital de cada provincia. Solo Lima conserva el trazo de sus provincias; al
 * hacer clic en la provincia de Lima (o en el Callao) se ven los distritos de
 * Lima y el Callao con sus límites. En Chile, al hacer clic en una región se
 * ven sus comunas (se cargan aparte, la primera vez). En ese detalle el mapa se
 * arrastra y se acerca o aleja con la rueda o con los botones.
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

/** El detalle que se está viendo: los distritos de Lima y Callao o las comunas de una región */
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
  /** Las provincias de cada zona (por su nombre sin tildes): solo Perú */
  provincias?: Map<string, Provincia[]>;
  /** Bordes de provincia tenues bajo el país (solo los de Lima) */
  bordes?: string;
  /** Perú: la provincia de Lima (o el Callao) se abre en los distritos de Lima y el Callao */
  distritos?: { departamento: string; provincia: string; directo: string; detalle: Detalle };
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
/** «La Libertad» y «LA LIBERTAD» son el mismo departamento */
const clave = (nombre: string) => limpiar(nombre);

const PROVINCIAS_POR_DEP = new Map<string, Provincia[]>();
for (const p of PROVINCIAS_PE) {
  const k = clave(p.departamento);
  PROVINCIAS_POR_DEP.set(k, [...(PROVINCIAS_POR_DEP.get(k) ?? []), p]);
}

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
    descripcion: "Pasa el ratón por un departamento para marcarlo; haz clic para acercarte y ver la capital de cada provincia.",
    lista: "Departamentos",
    vista: VISTA,
    zonas: DEPARTAMENTOS.map(corregir),
    provincias: PROVINCIAS_POR_DEP,
    bordes: PROVINCIAS_PE.map((p) => p.d).join(""),
    sinRotulo: ["Callao"],
    distritos: { departamento: "Lima", provincia: "Lima", directo: "Callao", detalle: LIMA_CALLAO },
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

/** Un distrito lleva su nombre escrito si cabe (su lado, ya acercado, mide al menos esto); si no, al señalarlo */
const LADO_ROTULO = 34;
/** Cuánto se puede acercar o alejar a mano sobre el encuadre del detalle */
const AJUSTE_MIN = 0.45;
const AJUSTE_MAX = 10;

type Marco = { ancho: number; alto: number };
type Ajuste = { k: number; dx: number; dy: number };
const SIN_AJUSTE: Ajuste = { k: 1, dx: 0, dy: 0 };

/**
 * Las subzonas cuyo nombre se escribe: las que caben, y si dos nombres chocan,
 * el de la más grande (el otro se lee al señalarla o al acercar más).
 * El ancho del texto se estima por sus letras.
 */
function conRotulo(zonas: Subzona[], zoom: number, fuente: number) {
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

/** Un punto de la pantalla en unidades de la vista del mapa */
function aVista(svg: SVGSVGElement, x: number, y: number) {
  const ctm = svg.getScreenCTM();
  if (!ctm) return { x: 0, y: 0 };
  const p = new DOMPoint(x, y).matrixTransform(ctm.inverse());
  return { x: p.x, y: p.y };
}

export default function PaginaMapa() {
  const { pais } = usePais();
  // La clave hace que al cambiar de país el mapa se monte de nuevo y vuelva a trazarse
  return <VistaMapa key={pais} mapa={MAPAS[pais]} ordenAlfabetico={pais === "PE"} />;
}

function VistaMapa({ mapa, ordenAlfabetico }: { mapa: Mapa; ordenAlfabetico: boolean }) {
  const [encima, setEncima] = useState<string | null>(null);
  const [fija, setFija] = useState<string | null>(null);
  const [provEncima, setProvEncima] = useState<string | null>(null);
  const [verDistritos, setVerDistritos] = useState(false);
  const [subEncima, setSubEncima] = useState<string | null>(null);
  const [comunas, setComunas] = useState<Comuna[] | null>(null);
  const [falloComunas, setFalloComunas] = useState(false);
  const [marco, setMarco] = useState<Marco>(mapa.vista);
  const [ajuste, setAjuste] = useState<Ajuste>(SIN_AJUSTE);
  /** Mientras se arrastra o se gira la rueda el mapa sigue al ratón sin transición */
  const [libre, setLibre] = useState(false);
  const pagina = useAltoDisponible();
  const svgRef = useRef<SVGSVGElement>(null);
  const arrastre = useRef<{ x: number; y: number; dx: number; dy: number; escala: number } | null>(null);
  const movido = useRef(false);

  const zonaFija = mapa.zonas.find((z) => z.nombre === fija);
  const provinciasDe = (z?: Departamento) => (z && mapa.provincias?.get(clave(z.nombre))) || [];
  const conDistritos = mapa.distritos;
  // El detalle: los distritos al abrir la provincia de Lima o al elegir el Callao; las comunas al elegir una región de Chile
  const detalle: Detalle | null =
    conDistritos && ((zonaFija?.nombre === conDistritos.departamento && verDistritos) || zonaFija?.nombre === conDistritos.directo)
      ? conDistritos.detalle
      : mapa.comunas && zonaFija && comunas
        ? {
            titulo: zonaFija.nombre,
            unidad: "comunas",
            zonas: comunas.filter((c) => c.region === zonaFija.nombre).map(({ region, ...c }) => ({ ...c, grupo: region })),
            centro: CENTRO_REGION[zonaFija.nombre],
            deQue: () => `Comuna de la ${nombreRegion(zonaFija.nombre)}`,
          }
        : null;
  const enDetalle = !!detalle;
  // Chile: la región elegida mientras llegan sus comunas
  const cargando = !!mapa.comunas && !!zonaFija && !comunas;
  const abreDistritos = (p: Provincia) => !!conDistritos && zonaFija?.nombre === conDistritos.departamento && p.nombre === conDistritos.provincia;
  // Acercado: donde hay provincias que nombrar o un detalle que ver
  const cerca = detalle
    ? acercar(
        detalle.centro
          ? detalle.zonas
              .filter((z) => detalle.centro?.includes(z.nombre))
              .map((z) => z.d)
              .join("")
          : (zonaFija?.d ?? ""),
        mapa.vista,
        marco,
        120,
        0.94,
      )
    : zonaFija && (provinciasDe(zonaFija).length || cargando)
      ? acercar(zonaFija.d, mapa.vista, marco, cargando ? 120 : 8, cargando ? 0.94 : 0.86)
      : null;
  // Acercado manda la zona fija; si no, la que está bajo el ratón
  const marcada = cerca ? zonaFija : (mapa.zonas.find((z) => z.nombre === encima) ?? zonaFija);
  const provincias = provinciasDe(marcada);
  // Lima conserva el trazo de sus provincias; en los demás se marcan sus capitales
  const conTrazo = provincias.some((p) => p.d);
  const capitalDep = provincias.find((p) => p.capitalDep);
  const a = detalle ? ajuste : SIN_AJUSTE;
  const zoom = (cerca?.zoom ?? 1) * a.k;

  // Las comunas pesan: se cargan aparte la primera vez que se elige una región
  useEffect(() => {
    if (!mapa.comunas || !fija || comunas) return;
    let vivo = true;
    import("@/lib/mapa-chile-comunas")
      .then((m) => vivo && setComunas(m.COMUNAS))
      .catch(() => vivo && setFalloComunas(true));
    return () => {
      vivo = false;
    };
  }, [mapa.comunas, fija, comunas]);

  // Lo que se ve del lienzo, en unidades del mapa (el lienzo es más ancho o más alto que el mapa)
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const medir = () => {
      const r = svg.getBoundingClientRect();
      if (!r.width || !r.height) return;
      const proporcion = r.width / r.height;
      const v = mapa.vista;
      setMarco(proporcion > v.ancho / v.alto ? { ancho: v.alto * proporcion, alto: v.alto } : { ancho: v.ancho, alto: v.ancho / proporcion });
    };
    const observador = new ResizeObserver(medir);
    observador.observe(svg);
    return () => observador.disconnect();
  }, [mapa.vista]);

  // En el detalle la rueda acerca o aleja donde está el ratón (sin desplazar la página)
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg || !enDetalle) return;
    const alGirar = (e: WheelEvent) => {
      e.preventDefault();
      const p = aVista(svg, e.clientX, e.clientY);
      setLibre(true);
      setAjuste((v) => escalar(v, Math.exp(-e.deltaY * 0.0015), p));
    };
    svg.addEventListener("wheel", alGirar, { passive: false });
    return () => svg.removeEventListener("wheel", alGirar);
  }, [enDetalle]);

  // Esc sube un nivel: de los distritos a las provincias, y de ahí a todo el país
  useEffect(() => {
    if (!fija) return;
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (verDistritos) setVerDistritos(false);
      else setFija(null);
      setSubEncima(null);
    };
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [fija, verDistritos]);

  const reencuadrar = () => {
    setAjuste(SIN_AJUSTE);
    setLibre(false);
  };
  const fijar = (nombre: string) => {
    setFija(nombre === fija && !mapa.provincias && !mapa.comunas ? null : nombre);
    setProvEncima(null);
    setVerDistritos(false);
    setSubEncima(null);
    setFalloComunas(false);
    reencuadrar();
  };
  const soltar = () => {
    setFija(null);
    setProvEncima(null);
    setVerDistritos(false);
    setSubEncima(null);
    reencuadrar();
  };
  const abrirDistritos = () => {
    setVerDistritos(true);
    setProvEncima(null);
    setSubEncima(null);
    reencuadrar();
  };
  const cerrarDistritos = () => {
    setVerDistritos(false);
    setSubEncima(null);
  };
  const zoomBoton = (f: number) => {
    setLibre(false);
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
    setAjuste({ k, dx: mapa.vista.ancho / 2 - k * centro.x, dy: mapa.vista.alto / 2 - k * centro.y });
    setSubEncima(z.nombre);
  };

  const enLista = ordenAlfabetico ? [...mapa.zonas].sort((x, y) => x.nombre.localeCompare(y.nombre, "es")) : mapa.zonas;
  const provEnLista = [...provinciasDe(zonaFija)].sort((x, y) => x.nombre.localeCompare(y.nombre, "es"));
  const fuenteSub = 11 / zoom;
  const rotulados = detalle ? conRotulo(detalle.zonas, zoom, fuenteSub) : new Set<string>();
  const verRotulo = (z: Subzona) => z.nombre === subEncima || rotulados.has(z.nombre);
  const subMarcada = detalle?.zonas.find((z) => z.nombre === subEncima);
  // Desde las provincias de Lima se vuelve a ellas; desde el Callao o una región, a la lista del país
  const volverAProvincias = !!detalle && verDistritos && !!conDistritos;
  const transformacion = cerca ? `translate(${a.dx}px, ${a.dy}px) scale(${a.k}) translate(${cerca.x}px, ${cerca.y}px) scale(${cerca.zoom})` : undefined;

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
                <b>{zonaFija.nombre}</b>
                <span>{falloComunas ? "No se pudieron cargar sus comunas" : "Cargando sus comunas…"}</span>
              </>
            ) : marcada ? (
              <>
                <b>{marcada.nombre}</b>
                {provincias.length > 0 ? (
                  <span>
                    {provEncima ? `Provincia ${provEncima}` : `${provincias.length} ${provincias.length === 1 ? "provincia" : "provincias"}`}
                    {!provEncima && capitalDep && ` · capital: ${capitalDep.capital}`}
                    {!cerca && " · clic para verlas"}
                    {cerca && conTrazo && !provEncima && conDistritos && ` · clic en ${conDistritos.provincia} para ver sus distritos`}
                  </span>
                ) : (
                  mapa.comunas && <span>Clic para ver sus comunas</span>
                )}
              </>
            ) : (
              <span>Nada marcado</span>
            )}
            {volverAProvincias && conDistritos && (
              <button type="button" className="btn secundario chico" onClick={cerrarDistritos}>
                <Icono nombre="izquierda" />
                Provincias de {conDistritos.departamento}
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
              if (!detalle || e.button !== 0) return;
              const ctm = e.currentTarget.getScreenCTM();
              arrastre.current = { x: e.clientX, y: e.clientY, dx: ajuste.dx, dy: ajuste.dy, escala: ctm ? 1 / ctm.a : 1 };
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
              setAjuste((v) => ({ ...v, dx: ini.dx + mx * ini.escala, dy: ini.dy + my * ini.escala }));
            }}
            onPointerUp={() => (arrastre.current = null)}
            onPointerCancel={() => (arrastre.current = null)}
          >
            <g className={`md-zoom${cerca ? " cerca" : ""}${detalle ? " detalle" : ""}${libre ? " libre" : ""}`} style={{ transform: transformacion, ["--zoom" as string]: zoom } as CSSProperties}>
              {mapa.zonas.map((z, i) => (
                <path
                  key={z.nombre}
                  className={`md-dep${z.nombre === marcada?.nombre ? " activo" : ""}`}
                  d={z.d}
                  pathLength={1}
                  style={{ animationDelay: `${(i % 9) * 0.07}s` }}
                  onMouseEnter={() => !cerca && setEncima(z.nombre)}
                  onClick={() => !detalle && fijar(z.nombre)}
                >
                  <title>{z.nombre}</title>
                </path>
              ))}
              {mapa.bordes && <path className="md-prov-borde" d={mapa.bordes} />}

              {/* Las provincias de Lima, encima del país para poder señalarlas */}
              {conTrazo &&
                !detalle &&
                provincias.map((p) => (
                  <path
                    key={p.nombre}
                    className={`md-prov${p.nombre === provEncima ? " encima" : ""}`}
                    d={p.d}
                    onMouseEnter={() => setProvEncima(p.nombre)}
                    onMouseLeave={() => setProvEncima(null)}
                    onClick={() => (cerca && abreDistritos(p) ? abrirDistritos() : marcada && fijar(marcada.nombre))}
                  >
                    <title>{abreDistritos(p) && cerca ? `${p.nombre}: clic para ver sus distritos` : p.nombre}</title>
                  </path>
                ))}
              {/* El contorno va encima de todo para que los vecinos no lo tapen */}
              {marcada && !detalle && <path className="md-contorno" d={marcada.d} />}

              {/* El detalle: distritos o comunas, con sus límites */}
              {detalle?.zonas.map((z) => (
                <path
                  key={z.nombre}
                  className={`md-distrito${z.grupo === "Callao" ? " callao" : ""}${z.nombre === subEncima ? " encima" : ""}`}
                  d={z.d}
                  onMouseEnter={() => !arrastre.current && setSubEncima(z.nombre)}
                  onMouseLeave={() => !arrastre.current && setSubEncima(null)}
                  onClick={() => !movido.current && setSubEncima(z.nombre)}
                >
                  <title>{z.nombre}</title>
                </path>
              ))}
              {detalle?.zonas.filter(verRotulo).map((z) => (
                <text key={z.nombre} className={`md-distrito-nombre${z.nombre === subEncima ? " encima" : ""}`} x={z.x} y={z.y} style={{ fontSize: fuenteSub }}>
                  {z.nombre}
                </text>
              ))}

              {!cerca &&
                mapa.zonas.map((z) =>
                  mapa.sinRotulo?.includes(z.nombre) && z.nombre !== marcada?.nombre ? null : (
                    <text key={z.nombre} className={`md-nombre${mapa.rotulosFuera ? " fuera" : ""}${z.nombre === marcada?.nombre ? " activo" : ""}`} x={z.x} y={z.y}>
                      {z.nombre}
                    </text>
                  ),
                )}
              {cerca &&
                conTrazo &&
                !detalle &&
                provincias.map((p) => (
                  <text key={p.nombre} className={`md-prov-nombre${p.nombre === provEncima ? " encima" : ""}`} x={p.x} y={p.y} style={{ fontSize: 12 / zoom }}>
                    {p.nombre}
                  </text>
                ))}

              {/* Acercado: la capital de cada provincia (en Lima, solo la del departamento). Sin acercar: la del departamento */}
              {(detalle ? [] : cerca && !conTrazo ? provincias : capitalDep ? [capitalDep] : []).map((p) => (
                <g
                  key={p.nombre}
                  className={`md-capital${p.capitalDep ? " dep" : ""}${p.nombre === provEncima ? " encima" : ""}`}
                  onMouseEnter={() => cerca && setProvEncima(p.nombre)}
                  onMouseLeave={() => cerca && setProvEncima(null)}
                >
                  <title>{p.capitalDep ? `${p.capital}, capital de ${marcada?.nombre}` : `${p.capital}, capital de la provincia ${p.nombre}`}</title>
                  <circle cx={p.cx} cy={p.cy} r={(p.capitalDep ? 4.5 : 3.2) / zoom} />
                  {/* En Lima acercada ya se lee el nombre de su provincia: solo el punto */}
                  {!(cerca && conTrazo) && (
                    <text x={p.cx} y={p.cy - (p.capitalDep ? 8 : 6.5) / zoom} style={{ fontSize: (cerca ? (p.capitalDep ? 13 : 11.5) : 9) / zoom }}>
                      {p.capital}
                    </text>
                  )}
                </g>
              ))}
            </g>
          </svg>
        </section>

        <aside className="bloque mapa-lista" aria-label={detalle ? `${detalle.unidad === "comunas" ? "Comunas" : "Distritos"} de ${detalle.titulo}` : zonaFija && provEnLista.length ? `Provincias de ${zonaFija.nombre}` : mapa.lista}>
          {detalle ? (
            <>
              <div className="md-lista-cab">
                <button type="button" className="btn fantasma chico" onClick={volverAProvincias ? cerrarDistritos : soltar}>
                  <Icono nombre="izquierda" />
                  {volverAProvincias && conDistritos ? `Provincias de ${conDistritos.departamento}` : mapa.lista}
                </button>
              </div>
              <p className="md-lista-titulo">
                {detalle.titulo} · {detalle.zonas.length} {detalle.unidad}
              </p>
              <ul>
                {detalle.zonas.map((z, i) => [
                  detalle.unidad === "distritos" && (i === 0 || detalle.zonas[i - 1].grupo !== z.grupo) && (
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
          ) : zonaFija && provEnLista.length ? (
            <>
              <div className="md-lista-cab">
                <button type="button" className="btn fantasma chico" onClick={soltar}>
                  <Icono nombre="izquierda" />
                  {mapa.lista}
                </button>
              </div>
              <p className="md-lista-titulo">
                {zonaFija.nombre} · {provEnLista.length} {provEnLista.length === 1 ? "provincia" : "provincias"}
              </p>
              <ul>
                {provEnLista.map((p) => (
                  <li key={p.nombre}>
                    <button
                      type="button"
                      className={p.nombre === provEncima ? "activo" : ""}
                      onMouseEnter={() => setProvEncima(p.nombre)}
                      onMouseLeave={() => setProvEncima(null)}
                      onFocus={() => setProvEncima(p.nombre)}
                      onBlur={() => setProvEncima(null)}
                      onClick={() => abreDistritos(p) && abrirDistritos()}
                    >
                      <span className="md-prov-fila">
                        {p.nombre}
                        <small>{abreDistritos(p) ? "ver distritos" : p.capitalDep ? `${p.capital} · capital` : p.capital}</small>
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
