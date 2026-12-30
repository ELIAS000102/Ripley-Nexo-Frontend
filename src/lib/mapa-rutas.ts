import type { FotoMapaRutas, LugarRipley, RutaFoto } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { limpiar } from "@/lib/formato";
import { REGIONES } from "@/lib/mapa-chile";
import { DEPARTAMENTOS } from "@/lib/mapa-peru";
import { PROVINCIAS_PE } from "@/lib/mapa-peru-provincias";

/*
 * Las rutas de la foto, puestas en el mapa. Ripley da cada distrito con su
 * región, su provincia (Perú) y su nombre; el mapa tiene los suyos. Se unen por
 * el nombre: sin tildes, sin mayúsculas, sin signos y sin los prefijos que
 * Ripley a veces añade («Región de…», «Prov. Const. del…», «Miraflores
 * (Lima)»), y con una tabla de alias para los que se llaman distinto. Lo que no
 * se une se lista aparte («sin ubicar en el mapa»), para añadir su alias.
 *
 * Las claves con las que el mapa busca el color de una zona:
 *  - departamento o región: la clave del departamento (Perú: «LA LIBERTAD») o
 *    el nombre de la región (Chile: «Biobío»);
 *  - provincia (Perú): «LIMA/Huaral»;
 *  - distrito o comuna: «LIMA/Lima/miraflores», «Biobío//los angeles».
 */

const PREFIJOS = new Set(["region", "departamento", "depto", "provincia", "prov", "const", "constitucional", "comuna", "distrito", "de", "del"]);

/** «Prov. Const. del Callao» → «callao»; «Miraflores (Lima)» → «miraflores» */
export function normalizar(nombre: string) {
  const palabras = limpiar(nombre)
    .replace(/\(.*?\)/g, " ")
    .replace(/[^a-z0-9ñ]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  while (palabras.length > 1 && PREFIJOS.has(palabras[0])) palabras.shift();
  const n = palabras.join(" ");
  return ALIAS[n] ?? n;
}

/**
 * Nombres de Ripley que el mapa escribe de otra forma (ya normalizados). Se
 * completa con el informe de la fase 0 (scripts/cruzar-rutas-mapa.mjs) y con
 * la lista «sin ubicar en el mapa» del panel.
 */
const ALIAS: Record<string, string> = {
  // Perú
  "lima metropolitana": "lima",
  "lima provincias": "lima",
  "lima provincia": "lima",
  "cercado de lima": "lima",
  // Chile
  "metropolitana santiago": "metropolitana",
  "metropolitana de santiago": "metropolitana",
  "rm": "metropolitana",
  "santiago metropolitana": "metropolitana",
  "libertador general bernardo o higgins": "o higgins",
  "libertador bernardo o higgins": "o higgins",
  "ohiggins": "o higgins",
  "bio bio": "biobio",
  "araucania": "la araucania",
  "aysen del general carlos ibanez del campo": "aysen",
  "aisen": "aysen",
  "magallanes y de la antartica chilena": "magallanes",
  "magallanes y antartica chilena": "magallanes",
  "arica parinacota": "arica y parinacota",
};

/** El departamento como en el mapa del Perú: «La Libertad» → «LA LIBERTAD» */
export const claveDep = (nombre: string) => limpiar(nombre).toUpperCase();
export const claveProv = (dep: string, prov: string) => `${dep}/${prov}`;
export const claveSub = (dep: string, prov: string | null, nombre: string) => `${dep}/${prov ?? ""}/${normalizar(nombre)}`;

/** Dónde queda un distrito de Ripley en el mapa: `prov` null en Chile, o en Perú si su provincia no se encontró */
export interface Ubicacion {
  dep: string;
  prov: string | null;
  /** La clave del distrito (claveSub); null si su provincia no se encontró */
  sub: string | null;
}
export interface SinUbicar {
  id: string;
  lugar: LugarRipley | null;
  /** «región», «provincia» o «lugar» (el distrito no está en el árbol de regiones) */
  falta: "region" | "provincia" | "lugar";
}

const DEP_PE = new Map(DEPARTAMENTOS.map((d) => [normalizar(d.nombre), claveDep(d.nombre)]));
const REG_CL = new Map(REGIONES.map((r) => [normalizar(r.nombre), r.nombre]));
const PROV_PE = new Map<string, Map<string, string>>();
const PROV_GLOBAL = new Map<string, { dep: string; nombre: string }[]>();
for (const p of PROVINCIAS_PE) {
  const n = normalizar(p.nombre);
  if (!PROV_PE.has(p.departamento)) PROV_PE.set(p.departamento, new Map());
  PROV_PE.get(p.departamento)!.set(n, p.nombre);
  PROV_GLOBAL.set(n, [...(PROV_GLOBAL.get(n) ?? []), { dep: p.departamento, nombre: p.nombre }]);
}

/** Dónde cae cada distrito de la foto, y los que no se pudieron poner */
export function ubicar(foto: FotoMapaRutas, pais: Pais) {
  const donde = new Map<string, Ubicacion>();
  const sinUbicar: SinUbicar[] = [];
  const ids = new Set(foto.rutas.map((r) => r.distrito));
  for (const id of ids) {
    const lugar = foto.lugares[id] ?? null;
    if (!lugar) {
      sinUbicar.push({ id, lugar, falta: "lugar" });
      continue;
    }
    if (pais === "CL") {
      const region = REG_CL.get(normalizar(lugar.region));
      if (region) donde.set(id, { dep: region, prov: null, sub: claveSub(region, null, lugar.distrito) });
      else sinUbicar.push({ id, lugar, falta: "region" });
      continue;
    }
    let dep = DEP_PE.get(normalizar(lugar.region)) ?? null;
    let prov: string | null = null;
    if (lugar.provincia) {
      const n = normalizar(lugar.provincia);
      prov = (dep && PROV_PE.get(dep)?.get(n)) || null;
      // Una provincia que Ripley pone en otro departamento (el Callao en Lima, por ejemplo): si su nombre es único, vale
      const otras = PROV_GLOBAL.get(n);
      if (!prov && otras?.length === 1) {
        dep = otras[0].dep;
        prov = otras[0].nombre;
      }
    }
    if (!dep) sinUbicar.push({ id, lugar, falta: "region" });
    else {
      donde.set(id, { dep, prov, sub: prov ? claveSub(dep, prov, lugar.distrito) : null });
      if (!prov) sinUbicar.push({ id, lugar, falta: "provincia" });
    }
  }
  return { donde, sinUbicar };
}
export type Ubicados = ReturnType<typeof ubicar>;

/** Lo que hay en una zona del mapa: qué OPL llegan (y de qué zonas de Ripley), cuántos distritos y cuántos con alguna ruta activa */
export interface Conteo {
  opls: Set<string>;
  /** Las zonas de Ripley (mainZone) de sus rutas */
  zonas: Set<string>;
  distritos: Set<string>;
  activos: Set<string>;
}
const nuevo = (): Conteo => ({ opls: new Set(), zonas: new Set(), distritos: new Set(), activos: new Set() });
function sumar(m: Map<string, Conteo>, clave: string, r: RutaFoto) {
  let c = m.get(clave);
  if (!c) m.set(clave, (c = nuevo()));
  c.opls.add(r.opl);
  c.zonas.add(r.mainZone);
  c.distritos.add(r.distrito);
  if (r.activa) c.activos.add(r.distrito);
}

/** Cuenta las rutas por departamento, provincia y distrito del mapa */
export function contar(rutas: RutaFoto[], u: Ubicados) {
  const dep = new Map<string, Conteo>();
  const prov = new Map<string, Conteo>();
  const sub = new Map<string, Conteo>();
  for (const r of rutas) {
    const d = u.donde.get(r.distrito);
    if (!d) continue;
    sumar(dep, d.dep, r);
    if (d.prov) sumar(prov, claveProv(d.dep, d.prov), r);
    if (d.sub) sumar(sub, d.sub, r);
  }
  return { dep, prov, sub };
}

/** Si la ruta cae en el ámbito que se mira en el mapa (todo el país, un departamento, una provincia o un distrito) */
export function enAmbito(d: Ubicacion | undefined, a: { dep: string | null; prov: string | null; sub: string | null; conCallao?: boolean }) {
  if (!a.dep) return true;
  // Lima y Callao se ven juntos en el mapa
  if (a.conCallao && d?.dep === "CALLAO") return !a.sub;
  if (!d || d.dep !== a.dep) return false;
  if (a.prov && d.prov !== a.prov) return false;
  if (a.sub && d.sub !== a.sub) return false;
  return true;
}

/** El color de cada OPL: el suyo o, si no tiene, el de esta paleta (por su orden en la configuración) */
const PALETA = ["#2563eb", "#d97706", "#059669", "#db2777", "#7c3aed", "#0891b2", "#65a30d", "#dc2626", "#4f46e5", "#a16207"];
export const colorOpl = (color: string | null, indice: number) => color ?? PALETA[indice % PALETA.length];
/**
 * El color de cada zona de un OPL en «Por OPL»: variaciones del color del
 * OPL, por el orden de la zona entre las suyas. La primera es el color mismo;
 * las demás, alternando, más oscuras y más claras y con el tono apenas girado,
 * para que se distingan sin parecer de otro OPL.
 */
export function colorZona(base: string, indice: number) {
  if (!indice) return base;
  const m = /^#?([0-9a-f]{6})$/i.exec(base);
  if (!m) return base;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((x) => x / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  const l = (max + min) / 2;
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0;
  const h = d ? (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60 : 0;
  // 1: más oscura, 2: más clara, 3: aún más oscura…
  const paso = Math.ceil(indice / 2);
  const oscura = indice % 2 === 1;
  const l2 = Math.min(0.84, Math.max(0.14, l + (oscura ? -1 : 1) * 0.16 * paso));
  const h2 = (h + (oscura ? -1 : 1) * 14 * paso + 360) % 360;
  const c = (1 - Math.abs(2 * l2 - 1)) * s;
  const x = c * (1 - Math.abs(((h2 / 60) % 2) - 1));
  const k = l2 - c / 2;
  const [r2, g2, b2] = h2 < 60 ? [c, x, 0] : h2 < 120 ? [x, c, 0] : h2 < 180 ? [0, c, x] : h2 < 240 ? [0, x, c] : h2 < 300 ? [x, 0, c] : [c, 0, x];
  return `#${[r2, g2, b2].map((v) => Math.round((v + k) * 255).toString(16).padStart(2, "0")).join("")}`;
}

const MENORES = new Set(["de", "del", "la", "las", "los", "el", "y", "e"]);
/** «3 distritos» y «2 activos» en Perú; «3 comunas» y «2 activas» en Chile */
export const nDistritos = (n: number, pais: Pais) => `${n} ${pais === "CL" ? "comuna" : "distrito"}${n === 1 ? "" : "s"}`;
export const nActivos = (n: number, pais: Pais) => `${n} ${pais === "CL" ? "activa" : "activo"}${n === 1 ? "" : "s"}`;
/** Ripley escribe algunos nombres en mayúsculas: «SANTIAGO DE SURCO» → «Santiago de Surco» */
export const bonito = (nombre: string) =>
  nombre !== nombre.toUpperCase() ? nombre : nombre.toLowerCase().replace(/\S+/g, (p, i: number) => (i > 0 && MENORES.has(p) ? p : p[0].toUpperCase() + p.slice(1)));

const DIA = ["", "L", "M", "X", "J", "V", "S", "D"];
/** [1, 3, 5] → «L M V»; todos → «Todos los días» */
const NOMBRE_DIA = ["", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
/** La semana entera, de lunes a domingo, con los días de la ruta marcados */
export const semana = (f: number[]) => [1, 2, 3, 4, 5, 6, 7].map((d) => ({ d, letra: DIA[d], nombre: NOMBRE_DIA[d], si: f.includes(d) }));
export const dias = (f: number[]) => (f.length === 7 ? "Todos los días" : f.length ? [...f].sort((a, b) => a - b).map((d) => DIA[d] ?? d).join(" ") : "Sin días");
