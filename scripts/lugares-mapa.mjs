/*
 * Los lugares del mapa de rutas: que ninguno se pierda al ver o exportar las
 * rutas de un departamento, una provincia o un distrito (o una región y sus comunas).
 *
 *   node scripts/lugares-mapa.mjs             comprueba
 *   node scripts/lugares-mapa.mjs --escribir  rehace src/lib/lugares-mapa.ts
 *
 * src/lib/lugares-mapa.ts son solo los nombres de los trazos del mapa, que pesan y
 * se cargan aparte: hay que rehacerlo si cambian los trazos. No consulta a nadie.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

// Los «@/…» y los import sin extensión del proyecto, para leer sus .ts tal cual
const src = fileURLToPath(new URL("../src/", import.meta.url));
registerHooks({
  resolve(que, contexto, seguir) {
    let base = null;
    if (que.startsWith("@/")) base = src + que.slice(2);
    else if (que.startsWith(".") && contexto.parentURL?.startsWith(pathToFileURL(src).href)) base = fileURLToPath(new URL(que, contexto.parentURL));
    const archivo = base && [base, `${base}.ts`, `${base}/index.ts`].find((x) => x.endsWith(".ts") && existsSync(x));
    return archivo ? { url: pathToFileURL(archivo).href, shortCircuit: true } : seguir(que, contexto);
  },
});

const { COMUNAS } = await import("@/lib/mapa-chile-comunas");
const { DISTRITOS_LIMA_CALLAO } = await import("@/lib/mapa-lima-distritos");
const { CARGAR_DISTRITOS } = await import("@/lib/mapa-peru-detalle");

const juntar = (pares) => {
  const m = {};
  for (const [clave, nombre] of pares) (m[clave] ??= []).push(nombre);
  return m;
};
const pares = DISTRITOS_LIMA_CALLAO.map((d) => [`${d.provincia === "Callao" ? "CALLAO" : "LIMA"}/${d.provincia}`, d.nombre]);
for (const [dep, cargar] of Object.entries(CARGAR_DISTRITOS)) for (const d of (await cargar()).DISTRITOS) pares.push([`${dep}/${d.provincia}`, d.nombre]);
const peru = juntar(pares);
const chile = juntar(COMUNAS.map((c) => [c.region, c.nombre]));

const tabla = (m) => Object.entries(m).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v.join("|"))},`).join("\n");
const texto = `/*
 * Los nombres de los distritos y las comunas que tiene el mapa, sin sus trazos
 * (que pesan y se cargan aparte), para saber dónde cae cada lugar de Ripley.
 * Lo genera scripts/lugares-mapa.mjs; no se edita a mano.
 */

/** Por provincia («LIMA/Huaral»), separados por «|» */
export const DISTRITOS_DEL_MAPA: Record<string, string> = {
${tabla(peru)}
};

/** Por región («Biobío»), separados por «|» */
export const COMUNAS_DEL_MAPA: Record<string, string> = {
${tabla(chile)}
};
`;
const destino = `${src}lib/lugares-mapa.ts`;
if (process.argv.includes("--escribir")) {
  writeFileSync(destino, texto);
  console.log(`Escrito src/lib/lugares-mapa.ts: ${pares.length} distritos y ${COMUNAS.length} comunas.`);
}

const { claveProv, claveSub, enAmbito, ubicar } = await import("@/lib/mapa-rutas");
const fallos = [];
const igual = (que, sale, debe) => JSON.stringify(sale) !== JSON.stringify(debe) && fallos.push(`${que}: sale ${JSON.stringify(sale)}; debe ser ${JSON.stringify(debe)}`);
if (!existsSync(destino) || readFileSync(destino, "utf8").replaceAll("\r\n", "\n") !== texto) fallos.push("src/lib/lugares-mapa.ts no coincide con los trazos del mapa: node scripts/lugares-mapa.mjs --escribir");

/** Una foto con una ruta por lugar */
const fotoDe = (lugares) => ({ lugares: Object.fromEntries(lugares.map((l, i) => [`d${i}`, l])), rutas: lugares.map((_, i) => ({ distrito: `d${i}` })) });
const enLugar = (u, ambito) => [...u.donde].filter(([, d]) => enAmbito(d, { prov: null, sub: null, ...ambito })).map(([id]) => id);
const contar = (pais, cuantas) => `${cuantas} ${pais === "PE" ? "departamentos" : "regiones"}`;

// 1. Con una ruta en cada lugar del mapa, cada departamento o región lleva todos los suyos, y nunca menos que sus provincias
const esPeru = Object.entries(peru).flatMap(([k, ds]) => ds.map((distrito) => ({ region: k.split("/")[0], provincia: k.split("/")[1], distrito, identifier: "" })));
const uPeru = ubicar(fotoDe(esPeru), "PE");
igual("Perú, sin ubicar", uPeru.sinUbicar.length, 0);
const deps = [...new Set(esPeru.map((l) => l.region))];
for (const dep of deps) {
  const suyos = esPeru.flatMap((l, i) => (l.region === dep || (dep === "LIMA" && l.region === "CALLAO") ? [`d${i}`] : []));
  const sale = enLugar(uPeru, { dep });
  igual(`Departamento ${dep}`, sale, suyos);
  for (const prov of new Set(esPeru.filter((l) => l.region === dep).map((l) => l.provincia))) {
    const deProv = enLugar(uPeru, { dep, prov });
    igual(`Provincia ${claveProv(dep, prov)}`, deProv, esPeru.flatMap((l, i) => ((l.region === dep && l.provincia === prov) || (dep === "LIMA" && prov === "Lima" && l.region === "CALLAO") ? [`d${i}`] : [])));
    igual(`${claveProv(dep, prov)}, fuera de su departamento`, deProv.filter((id) => !sale.includes(id)), []);
  }
}
const esChile = Object.entries(chile).flatMap(([region, cs]) => cs.map((distrito) => ({ region, provincia: null, distrito, identifier: "" })));
const uChile = ubicar(fotoDe(esChile), "CL");
igual("Chile, sin ubicar", uChile.sinUbicar.length, 0);
for (const region of Object.keys(chile)) igual(`Región ${region}`, enLugar(uChile, { dep: region }), esChile.flatMap((l, i) => (l.region === region ? [`d${i}`] : [])));
// Y cada distrito o comuna, solo el suyo
for (const [u, lugares] of [[uPeru, esPeru], [uChile, esChile]])
  lugares.forEach((l, i) => igual(`${l.region}/${l.provincia ?? ""}/${l.distrito}`, enLugar(u, { dep: l.region, prov: l.provincia, sub: claveSub(l.region, l.provincia, l.distrito) }), [`d${i}`]));

// 2. Como lo puede escribir Ripley: [región, provincia, distrito, código] → dónde cae; `null` al final si el mapa no lo tiene
const ESCRITOS = {
  PE: [
    [["Callao", "Prov. Const. del Callao", "Bellavista", "070102"], "CALLAO/Callao/bellavista"],
    [["Lima", "Callao", "Ventanilla", "070106"], "CALLAO/Callao/ventanilla"],
    [["LIMA", "LIMA", "SANTIAGO DE SURCO", "150140"], "LIMA/Lima/santiago de surco"],
    [["Dpto. Cusco", "Cusco", "Wanchaq", "080108"], "CUSCO/Cusco/wanchaq"],
    [["Zona sur", "Tacna", "Tacna", "230101"], "TACNA/Tacna/tacna"],
    [["Zona oriente", null, "Callería", "250101"], "UCAYALI/Coronel Portillo/calleria"],
    [["Ancash", "Antonio Raimondi", "Llamellín", "020301"], "ANCASH/Antonio Raymondi/llamellin"],
    [["Ancash", "Carlos F. Fitzcarrald", "San Luis", "020701"], "ANCASH/Carlos Fermín Fitzcarrald/san luis"],
    [["Ayacucho", "Paucar del Sarasara", "Pausa", "050801"], "AYACUCHO/Paucar del Sara Sara/pausa"],
    [["Tacna", "Tacna", "Crnel. Gregorio Albarracín Lanchipa", "230110"], "TACNA/Tacna/coronel gregorio albarracin lanchipa"],
    // Uno que el mapa no tiene: sigue en su departamento y su provincia
    [["Lima", "Huaral", "Distrito Inventado", "150699"], "LIMA/Huaral", "distrito"],
  ],
  CL: [
    [["Región del Libertador Gral. Bernardo O’Higgins", null, "Rancagua", "6101"], "O'Higgins//rancagua"],
    [["I Región de Tarapacá", null, "Iquique", "1101"], "Tarapacá//iquique"],
    [["Región de Magallanes y la Antártica Chilena", null, "Punta Arenas", "12101"], "Magallanes//punta arenas"],
    [["Aysén del Gral. Carlos Ibáñez del Campo", null, "Coyhaique", "11101"], "Aysén//coyhaique"],
    [["Región Metropolitana de Santiago", null, "Ñuñoa", "13120"], "Metropolitana//nunoa"],
    // Las regiones nuevas, por si Ripley deja la comuna en la antigua
    [["Región del Biobío", null, "Chillán", "8401"], "Ñuble//chillan"],
    [["Los Lagos", null, "Valdivia", "10501"], "Los Ríos//valdivia"],
    [["Tarapacá", null, "Arica", "1201"], "Arica y Parinacota//arica"],
    // Una región que no se entiende: vale la comuna o, si tampoco está, el código
    [["Zona sur", null, "Temuco", ""], "La Araucanía//temuco"],
    [["Zona costa", null, "Isla de Pascua", "5201"], "Valparaíso/", "distrito"],
    [["Valparaíso", null, "Juan Fernández", "5104"], "Valparaíso/", "distrito"],
  ],
};
for (const [pais, casos] of Object.entries(ESCRITOS)) {
  const u = ubicar(fotoDe(casos.map(([[region, provincia, distrito, identifier]]) => ({ region, provincia, distrito, identifier }))), pais);
  casos.forEach(([escrito, debe, falta], i) => {
    const d = u.donde.get(`d${i}`);
    igual(`${pais} ${escrito.join(" | ")}`, d && (falta ? `${d.dep}/${d.prov ?? ""}` : d.sub), debe);
    igual(`${pais} ${escrito.join(" | ")}, aviso`, u.sinUbicar.find((s) => s.id === `d${i}`)?.falta ?? null, falta ?? null);
  });
}

if (fallos.length) {
  console.error(`${fallos.length} fallos:\n- ${fallos.slice(0, 40).join("\n- ")}`);
  process.exit(1);
}
console.log(`Bien: ${contar("PE", deps.length)}, ${Object.keys(peru).length} provincias y ${esPeru.length} distritos; ${contar("CL", Object.keys(chile).length)} y ${esChile.length} comunas; ${ESCRITOS.PE.length + ESCRITOS.CL.length} formas de escribirlos.`);
