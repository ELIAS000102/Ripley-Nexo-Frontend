#!/usr/bin/env node
/*
 * Fase 0 del mapa de rutas (docs/plan-mapa-rutas.md del backend): cruza los nombres de
 * Ripley con los del mapa y dice qué no coincide, con una sugerencia para cada uno.
 *
 * Uso:
 *   node scripts/cruzar-rutas-mapa.mjs diagnostico-PE.json [--salida informe.md]
 *
 * El JSON es la respuesta de GET /mapa-rutas/diagnostico?pais=PE (o CL). Solo lee
 * archivos: no llama a nada.
 *
 * Perú: departamento → provincia → distrito. Chile: región → comuna.
 * Los nombres se comparan sin tildes, mayúsculas ni signos.
 */

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const LIB = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "lib");

const clave = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Distancia de edición, para sugerir el nombre más parecido */
function distancia(a, b) {
  const fila = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let previo = fila[0];
    fila[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const guardado = fila[j];
      fila[j] = Math.min(fila[j] + 1, fila[j - 1] + 1, previo + (a[i - 1] === b[j - 1] ? 0 : 1));
      previo = guardado;
    }
  }
  return fila[b.length];
}

function parecido(nombre, candidatos) {
  const k = clave(nombre);
  let mejor = null;
  for (const c of candidatos) {
    const kc = clave(c);
    const d = kc.includes(k) || k.includes(kc) ? 0.5 : distancia(k, kc);
    if (!mejor || d < mejor.d) mejor = { c, d };
  }
  return mejor && mejor.d <= Math.max(3, Math.ceil(clave(nombre).length * 0.4)) ? mejor.c : null;
}

/** Los pares de campos de cada objeto de los archivos del mapa (son JSON, un objeto tras otro) */
function leerPares(archivo, a, b) {
  const texto = readFileSync(join(LIB, archivo), "utf8");
  const re = new RegExp(`"${a}": "([^"]*)", "${b}": "([^"]*)"`, "g");
  return [...texto.matchAll(re)].map((m) => [m[1], m[2]]);
}

/** Los lugares del mapa, como un árbol de nombres: región → (provincia →) distrito */
function mapaPeru() {
  const indice = readFileSync(join(LIB, "mapa-peru-detalle", "index.ts"), "utf8");
  const archivos = new Map([...indice.matchAll(/"([A-ZÑ ]+)": \(\) => import\("\.\/([a-z-]+)"\)/g)].map((m) => [m[2], m[1]]));
  const lugares = [];
  for (const f of readdirSync(join(LIB, "mapa-peru-detalle"))) {
    const dep = archivos.get(f.replace(/\.ts$/, ""));
    if (!dep) continue;
    for (const [distrito, provincia] of leerPares(join("mapa-peru-detalle", f), "nombre", "provincia"))
      lugares.push({ region: dep, provincia, distrito });
  }
  for (const [distrito, provincia] of leerPares("mapa-lima-distritos.ts", "nombre", "provincia"))
    lugares.push({ region: clave(provincia) === "callao" ? "CALLAO" : "LIMA", provincia, distrito });
  // Provincias sin distritos en el detalle (no debería haber, pero se cuentan igual)
  for (const [provincia, dep] of leerPares("mapa-peru-provincias.ts", "nombre", "departamento"))
    lugares.push({ region: dep, provincia, distrito: null });
  return lugares;
}

function mapaChile() {
  return leerPares("mapa-chile-comunas.ts", "nombre", "region").map(([distrito, region]) => ({
    region,
    provincia: null,
    distrito,
  }));
}

function cruzar(diagnostico) {
  const pais = diagnostico.pais ?? "PE";
  const conProvincias = pais === "PE";
  const ripley = diagnostico.geografia?.distritos ?? [];
  const mapa = conProvincias ? mapaPeru() : mapaChile();

  const nombres = (lista, nivel) => {
    const m = new Map();
    for (const l of lista) {
      const partes = (conProvincias ? [l.region, l.provincia, l.distrito] : [l.region, l.distrito]).slice(0, nivel + 1);
      if (partes.some((p) => p === null || p === undefined)) continue;
      const k = partes.map(clave).join(" / ");
      if (!m.has(k)) m.set(k, partes);
    }
    return m;
  };

  const niveles = conProvincias
    ? [
        { nombre: "Departamentos", nivel: 0 },
        { nombre: "Provincias", nivel: 1 },
        { nombre: "Distritos", nivel: 2 },
      ]
    : [
        { nombre: "Regiones", nivel: 0 },
        { nombre: "Comunas", nivel: 1 },
      ];

  const informe = [`# Cruce de nombres Ripley ↔ mapa (${pais})`, ""];
  informe.push(`Ripley: ${ripley.length} ${conProvincias ? "distritos" : "comunas"} en ${diagnostico.geografia?.regiones ?? "?"} regiones.`, "");

  const resumen = [];
  for (const { nombre, nivel } of niveles) {
    const enRipley = nombres(ripley, nivel);
    const enMapa = nombres(mapa, nivel);
    const soloRipley = [...enRipley].filter(([k]) => !enMapa.has(k));
    const soloMapa = [...enMapa].filter(([k]) => !enRipley.has(k));
    const unidos = enRipley.size - soloRipley.length;
    resumen.push(`| ${nombre} | ${enRipley.size} | ${enMapa.size} | ${unidos} | ${soloRipley.length} | ${soloMapa.length} |`);

    if (!soloRipley.length && !soloMapa.length) continue;
    informe.push(`## ${nombre}`, "");
    if (soloRipley.length) {
      informe.push("**En Ripley y no en el mapa** (con el nombre del mapa más parecido bajo el mismo padre):", "");
      informe.push("| Ripley | Sugerencia en el mapa |", "| --- | --- |");
      for (const [k, partes] of soloRipley) {
        const padre = k.split(" / ").slice(0, -1).join(" / ");
        // Bajo el mismo padre; si el padre tampoco está en el mapa, en toda la región
        const bajo = (prefijo) =>
          [...enMapa].filter(([km]) => km.split(" / ").slice(0, -1).join(" / ").startsWith(prefijo)).map(([, p]) => p[p.length - 1]);
        const mismos = bajo(padre);
        const hermanos = mismos.length || !padre ? mismos : bajo(padre.split(" / ")[0]);
        const sugerencia = parecido(partes[partes.length - 1], hermanos);
        informe.push(`| ${partes.join(" › ")} | ${sugerencia ?? "—"} |`);
      }
      informe.push("");
    }
    if (soloMapa.length) {
      informe.push("**En el mapa y no en Ripley:**", "");
      informe.push(soloMapa.map(([, p]) => `- ${p.join(" › ")}`).join("\n"), "");
    }
  }

  informe.splice(4, 0, "| Nivel | Ripley | Mapa | Unidos | Solo Ripley | Solo mapa |", "| --- | --- | --- | --- | --- | --- |", ...resumen, "");

  const opl = diagnostico.opl;
  if (opl) {
    const c = opl.cruceServicios ?? {};
    informe.push(`## OPL ${opl.code} — ${opl.nombre}`, "");
    informe.push(`- ${opl.zonas?.length ?? 0} zonas, ${opl.distritos} distritos (${opl.activos} activos).`);
    informe.push(`- Departamentos: ${Object.entries(opl.departamentos ?? {}).map(([d, n]) => `${d} (${n})`).join(", ") || "—"}.`);
    informe.push(`- Distritos de sus rutas sin lugar en el árbol de Ripley: ${opl.sinLugar?.length ?? 0}.`);
    informe.push(
      `- Cruce con los servicios: ${c.coinciden ?? 0} de ${c.rutasEnZonas ?? 0} rutas tienen el mismo id en la activación masiva (${c.rutasEnServicios ?? 0} rutas del OPL allí).`,
    );
    for (const m of c.metodos ?? [])
      informe.push(`  - ${m.metodo}/${m.servicio}: ${m.delOpl} del OPL de ${m.total}${m.error ? ` — error: ${m.error}` : ""}`);
    informe.push("");
  }

  return informe.join("\n");
}

const [, , archivo, ...resto] = process.argv;
if (!archivo) {
  console.error("Uso: node scripts/cruzar-rutas-mapa.mjs diagnostico-PE.json [--salida informe.md]");
  process.exit(1);
}
const salida = resto[resto.indexOf("--salida") + 1];
const texto = cruzar(JSON.parse(readFileSync(archivo, "utf8")));
if (resto.includes("--salida") && salida) {
  writeFileSync(salida, texto);
  console.log(`Informe en ${salida}`);
} else console.log(texto);
