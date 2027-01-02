import type { FotoMapaRutas, LugarRipley, RutaFoto } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { limpiar } from "@/lib/formato";
import { COMUNAS_DEL_MAPA, DISTRITOS_DEL_MAPA } from "@/lib/lugares-mapa";
import { REGIONES } from "@/lib/mapa-chile";
import { DEPARTAMENTOS } from "@/lib/mapa-peru";
import { PROVINCIAS_PE } from "@/lib/mapa-peru-provincias";

/*
 * Las rutas de la foto, puestas en el mapa. Ripley da cada distrito con su
 * región, su provincia (Perú) y su nombre; el mapa tiene los suyos. Se unen por
 * el nombre: sin tildes, sin mayúsculas, sin signos y sin los prefijos que
 * Ripley a veces añade («Región de…», «Prov. Const. del…», «Miraflores
 * (Lima)»), y con una tabla de alias para los que se llaman distinto. Si no basta,
 * vale una escritura parecida y, para el departamento o la región, el código
 * oficial del distrito. Lo que aun así no se une se lista aparte («sin ubicar en
 * el mapa»), para añadir su alias.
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
  /** La clave del distrito (claveSub), aunque el mapa no lo tenga; null si su provincia no se encontró */
  sub: string | null;
}
export interface SinUbicar {
  id: string;
  lugar: LugarRipley | null;
  /**
   * Qué no se encontró: la región, la provincia, el distrito (sí su provincia o su región: sus rutas
   * cuentan ahí) o «lugar» (no está en el árbol de regiones de Ripley)
   */
  falta: "region" | "provincia" | "distrito" | "lugar";
}

const DEP_PE = new Map(DEPARTAMENTOS.map((d) => [normalizar(d.nombre), claveDep(d.nombre)]));
const REG_CL = new Map(REGIONES.map((r) => [normalizar(r.nombre), r.nombre]));
/** Las dos primeras cifras del ubigeo del INEI: los departamentos, en orden alfabético */
const DEP_POR_CODIGO = "AMAZONAS,ANCASH,APURIMAC,AREQUIPA,AYACUCHO,CAJAMARCA,CALLAO,CUSCO,HUANCAVELICA,HUANUCO,ICA,JUNIN,LA LIBERTAD,LAMBAYEQUE,LIMA,LORETO,MADRE DE DIOS,MOQUEGUA,PASCO,PIURA,PUNO,SAN MARTIN,TACNA,TUMBES,UCAYALI".split(",");
/** Lo que va delante de las tres últimas cifras del código de una comuna: el número oficial de su región */
const REG_POR_CODIGO = ["Tarapacá", "Antofagasta", "Atacama", "Coquimbo", "Valparaíso", "O'Higgins", "Maule", "Biobío", "La Araucanía", "Los Lagos", "Aysén", "Magallanes", "Metropolitana", "Los Ríos", "Arica y Parinacota", "Ñuble"];

/** Los nombres de un sitio del mapa, ya normalizados, con el que hay que usar */
type Nombres = Map<string, string>;
const nombresDe = (lista: string) => new Map(lista.split("|").map((n) => [normalizar(n), n]));
const PROV_PE = new Map<string, Nombres>();
const PROV_GLOBAL = new Map<string, { dep: string; nombre: string }[]>();
for (const p of PROVINCIAS_PE) {
  const n = normalizar(p.nombre);
  if (!PROV_PE.has(p.departamento)) PROV_PE.set(p.departamento, new Map());
  PROV_PE.get(p.departamento)!.set(n, p.nombre);
  PROV_GLOBAL.set(n, [...(PROV_GLOBAL.get(n) ?? []), { dep: p.departamento, nombre: p.nombre }]);
}
const DISTRITOS = new Map(Object.entries(DISTRITOS_DEL_MAPA).map(([prov, lista]) => [prov, nombresDe(lista)]));
const COMUNAS = new Map(Object.entries(COMUNAS_DEL_MAPA).map(([region, lista]) => [region, nombresDe(lista)]));
/** La región de cada comuna: en Chile no hay dos con el mismo nombre */
const REGION_DE_COMUNA = new Map([...COMUNAS].flatMap(([region, nombres]) => [...nombres.keys()].map((n) => [n, region] as const)));

/** Cuántas letras hay que cambiar para pasar de un nombre al otro */
function cambios(a: string, b: string) {
  let fila = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const otra = [i];
    for (let j = 1; j <= b.length; j++) otra[j] = Math.min(fila[j] + 1, otra[j - 1] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    fila = otra;
  }
  return fila[b.length];
}
/** «carlos f fitzcarrald» y «carlos fermin fitzcarrald»: las palabras del más corto (dos o más) están en el otro, enteras o abreviadas */
function abreviado(a: string, b: string) {
  const [corto, largo] = [a.split(" "), b.split(" ")].sort((x, y) => x.length - y.length);
  if (corto.length < 2) return false;
  const quedan = [...largo];
  return corto.every((p) => {
    const i = quedan.findIndex((q) => q.startsWith(p) || p.startsWith(q));
    if (i >= 0) quedan.splice(i, 1);
    return i >= 0;
  });
}
/**
 * El nombre del mapa que corresponde a uno de Ripley: el mismo o, si no está, el
 * único que se escribe casi igual («Raimondi» y «Raymondi», «Sarasara» y «Sara
 * Sara», abreviado). Si hay dos posibles, ninguno: mejor avisar que adivinar.
 */
function parecido(nombre: string, nombres: Nombres | undefined): string | null {
  if (!nombres) return null;
  const n = normalizar(nombre);
  const mismo = nombres.get(n);
  if (mismo) return mismo;
  const junto = n.replaceAll(" ", "");
  for (const vale of [
    (x: string) => x.replaceAll(" ", "") === junto,
    (x: string) => n.length > 4 && cambios(n, x) <= Math.max(1, Math.floor(Math.min(n.length, x.length) / 8)),
    (x: string) => abreviado(n, x),
  ]) {
    const hay = [...nombres].filter(([x]) => vale(x));
    if (hay.length) return hay.length === 1 ? hay[0][1] : null;
  }
  return null;
}
/** Una región con su nombre o con el nombre y algo más: «I Región de Tarapacá», «Aysén del Gral. Carlos Ibáñez del Campo» */
function region(nombre: string, regiones: Nombres): string | null {
  const n = normalizar(nombre);
  const mismo = regiones.get(n);
  if (mismo) return mismo;
  const hay = [...regiones].filter(([x]) => ` ${n} `.includes(` ${x} `));
  return hay.length === 1 ? hay[0][1] : null;
}
const soloCifras = (codigo: string | undefined) => (/^\d+$/.test(codigo ?? "") ? (codigo as string) : "");

type Puesto = Ubicacion & { falta?: SinUbicar["falta"] };
function enPeru(lugar: LugarRipley): Puesto | null {
  const codigo = soloCifras(lugar.identifier);
  let dep = region(lugar.region, DEP_PE) ?? (codigo.length === 5 || codigo.length === 6 ? DEP_POR_CODIGO[Number(codigo.slice(0, -4)) - 1] : undefined) ?? null;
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
    if (!prov && dep) prov = parecido(lugar.provincia, PROV_PE.get(dep));
  }
  if (!dep) return null;
  // Sin provincia reconocible: la del único distrito del departamento que se llama así
  if (!prov) {
    const n = normalizar(lugar.distrito);
    const hay = [...(PROV_PE.get(dep)?.values() ?? [])].filter((p) => DISTRITOS.get(claveProv(dep, p))?.has(n));
    if (hay.length === 1) prov = hay[0];
  }
  if (!prov) return { dep, prov, sub: null, falta: "provincia" };
  const distrito = parecido(lugar.distrito, DISTRITOS.get(claveProv(dep, prov)));
  return { dep, prov, sub: claveSub(dep, prov, distrito ?? lugar.distrito), falta: distrito ? undefined : "distrito" };
}
function enChile(lugar: LugarRipley): Puesto | null {
  const deRipley = region(lugar.region, REG_CL);
  const n = normalizar(lugar.distrito);
  // Manda la comuna: Ripley puede dejarla en la región de antes (Chillán en el Biobío, y no en Ñuble)
  const suya = REGION_DE_COMUNA.get(n);
  if (suya) return { dep: suya, prov: null, sub: claveSub(suya, null, lugar.distrito) };
  const codigo = soloCifras(lugar.identifier);
  const dep = deRipley ?? (codigo.length === 4 || codigo.length === 5 ? REG_POR_CODIGO[Number(codigo.slice(0, -3)) - 1] : undefined);
  if (!dep) return null;
  const comuna = parecido(lugar.distrito, COMUNAS.get(dep));
  return { dep, prov: null, sub: claveSub(dep, null, comuna ?? lugar.distrito), falta: comuna ? undefined : "distrito" };
}

/**
 * Dónde cae cada distrito de la foto, y los que no se pudieron poner. Primero por
 * sus nombres, luego por una escritura parecida y, para el departamento o la
 * región, por su código oficial. scripts/lugares-mapa.mjs lo comprueba con
 * todos los lugares del mapa.
 */
export function ubicar(foto: Pick<FotoMapaRutas, "rutas" | "lugares">, pais: Pais) {
  const donde = new Map<string, Ubicacion>();
  const sinUbicar: SinUbicar[] = [];
  for (const id of new Set(foto.rutas.map((r) => r.distrito))) {
    const lugar = foto.lugares[id] ?? null;
    const puesto = lugar && (pais === "CL" ? enChile(lugar) : enPeru(lugar));
    if (!puesto) {
      sinUbicar.push({ id, lugar, falta: lugar ? "region" : "lugar" });
      continue;
    }
    const { falta, ...d } = puesto;
    donde.set(id, d);
    if (falta) sinUbicar.push({ id, lugar, falta });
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
export function enAmbito(d: Ubicacion | undefined, a: { dep: string | null; prov: string | null; sub: string | null }) {
  if (!a.dep) return true;
  // Lima y Callao van juntos, en la provincia y en el departamento
  if (a.dep === "LIMA" && !a.sub && (!a.prov || a.prov === "Lima") && d?.dep === "CALLAO") return true;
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
