import { api } from "@/lib/api/cliente";
import type { ItemAtajo, TipoBloque } from "@/lib/api/rutas";

/*
 * Lo que sabe el apartado de Atajos de cada operación: cómo se llama, qué
 * campos tiene un ítem (los mismos que guarda su tabla en Supabase, en el
 * camelCase que espera el endpoint) y de dónde salen las sugerencias de cada
 * campo. Es lo mismo que tenía el panel de prueba.
 */

export const NOMBRE_TIPO: Record<TipoBloque, string> = {
  picking: "Picking",
  recepcion: "Recepción",
  despacho: "Despacho",
  opl: "Servicio por OPL",
  masivo: "Activación masiva",
  transferencia: "Transferencia",
  simulacion: "Simulación",
};
export const TIPOS = Object.keys(NOMBRE_TIPO) as TipoBloque[];

export type TipoCampo = "texto" | "entero" | "fecha" | "pais" | "bool";
export interface Campo {
  clave: string;
  et: string;
  tipo: TipoCampo;
  /** Lo exige la base de datos: un ítem sin él no se guarda */
  req?: boolean;
  /** Va más ancho en la tabla (nombres largos de zona o agenda) */
  ancho?: boolean;
}

const VENTANA: Campo[] = [
  { clave: "desde", et: "Desde", tipo: "fecha" },
  { clave: "dias", et: "Días", tipo: "entero" },
];

/*
 * Los tres tipos de agenda se piden por el mismo endpoint pero no con los
 * mismos campos: despacho pide operador, zona y agenda; picking, almacén,
 * servicio y agenda.
 */
export const CAMPOS_POR_TIPO: Record<TipoBloque, Campo[]> = {
  picking: [{ clave: "pais", et: "País", tipo: "pais" }, { clave: "codigo", et: "Almacén", tipo: "texto", req: true, ancho: true }, { clave: "servicio", et: "Servicio", tipo: "texto" }, { clave: "agenda", et: "Agenda", tipo: "texto", ancho: true }, ...VENTANA],
  recepcion: [{ clave: "pais", et: "País", tipo: "pais" }, { clave: "codigo", et: "Oficina", tipo: "texto", req: true, ancho: true }, { clave: "servicio", et: "Servicio", tipo: "texto" }, { clave: "agenda", et: "Agenda", tipo: "texto", ancho: true }, ...VENTANA],
  despacho: [{ clave: "pais", et: "País", tipo: "pais" }, { clave: "codigo", et: "Operador", tipo: "texto", req: true, ancho: true }, { clave: "zona", et: "Zona", tipo: "texto", ancho: true }, { clave: "agenda", et: "Agenda", tipo: "texto", ancho: true }, ...VENTANA],
  opl: [
    { clave: "pais", et: "País", tipo: "pais" },
    { clave: "opl", et: "OPL", tipo: "texto", req: true, ancho: true },
    { clave: "zona", et: "Zona", tipo: "texto" },
    { clave: "agenda", et: "Agenda", tipo: "texto", ancho: true },
    { clave: "servicio", et: "Servicio", tipo: "texto" },
  ],
  masivo: [
    { clave: "pais", et: "País", tipo: "pais" },
    { clave: "servicio", et: "Servicio", tipo: "texto", req: true },
    { clave: "metodo", et: "Método", tipo: "texto" },
    { clave: "origenes", et: "Orígenes", tipo: "texto", ancho: true },
    { clave: "opls", et: "OPLs", tipo: "texto", ancho: true },
    { clave: "soloActivas", et: "Solo activas", tipo: "bool" },
  ],
  transferencia: [
    { clave: "pais", et: "País", tipo: "pais" },
    { clave: "origen", et: "Origen", tipo: "texto", req: true },
    { clave: "destino", et: "Destino", tipo: "texto", ancho: true },
  ],
  simulacion: [
    { clave: "pais", et: "País", tipo: "pais" },
    { clave: "servicio", et: "Servicio", tipo: "texto" },
    { clave: "metodo", et: "Método", tipo: "texto" },
    { clave: "operador", et: "Operador", tipo: "texto", ancho: true },
    { clave: "almacen", et: "Almacén", tipo: "texto" },
    { clave: "region", et: "Región", tipo: "texto" },
    // Chile va de la región a la comuna: allí la provincia se deja vacía
    { clave: "provincia", et: "Provincia (Perú)", tipo: "texto" },
    { clave: "distrito", et: "Distrito o comuna", tipo: "texto", ancho: true },
    { clave: "sku", et: "SKU", tipo: "texto", ancho: true },
    { clave: "cantidad", et: "Cantidad", tipo: "entero" },
    { clave: "fecha", et: "Fecha venta", tipo: "texto" },
    { clave: "hora", et: "Hora", tipo: "texto" },
  ],
};

/* ───────── Sugerencias de cada campo ─────────
 * El campo sigue siendo de texto libre (los endpoints aceptan nombres
 * parciales), pero ofrece las coincidencias del catálogo de Ripley. Se piden al
 * usar el campo y no al pintar la tabla, y cada petición distinta una sola vez.
 */

export interface Sugerida {
  valor: string;
  texto?: string;
  /** Lo que devolvió Ripley de esa opción (una agenda con sus ids), para quien lo quiera guardar */
  datos?: Record<string, unknown>;
}
type Contexto = Record<string, string>;
type Lista = Record<string, unknown>[];
export interface Catalogo {
  /** El campo del que depende (sin él no hay nada que ofrecer) */
  depende?: string;
  /** Se busca con lo escrito (catálogos grandes) en vez de listar todo */
  busca?: boolean;
  cargar: (c: Contexto) => Promise<Sugerida[]>;
}

const cache = new Map<string, Promise<unknown>>();
export function pedir<T>(ruta: string, params: Record<string, string | undefined>): Promise<T> {
  const clave = `${ruta}?${new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][])}`;
  if (!cache.has(clave)) {
    const p = api.get<T>(ruta, params);
    p.catch(() => cache.delete(clave));
    cache.set(clave, p);
  }
  return cache.get(clave) as Promise<T>;
}

/** Exacto primero y luego por parecido: lo guardado puede ser «Chorrillos» y la zona «CT Chorrillos - 99 Min» */
export function porNombre<T extends { nombre?: string }>(lista: T[], nombre: string | undefined) {
  if (!nombre) return null;
  const b = nombre.trim().toLowerCase();
  return lista.find((x) => x.nombre?.toLowerCase() === b) ?? lista.find((x) => x.nombre?.toLowerCase().includes(b)) ?? null;
}
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const pais = (c: Contexto) => c.pais || "PE";

const agendasDe = (ruta: string): Record<string, Catalogo> => ({
  servicio: { depende: "codigo", cargar: async (c) => (await pedir<Lista>(`${ruta}/agendas`, { officeCode: c.codigo, pais: pais(c) })).map((a) => ({ valor: s(a.typeOfService), texto: s(a.nombre) })) },
  agenda: { depende: "codigo", cargar: async (c) => (await pedir<Lista>(`${ruta}/agendas`, { officeCode: c.codigo, pais: pais(c) })).map((a) => ({ valor: s(a.nombre), texto: s(a.typeOfService) })) },
});

async function oplPorCodigo(c: Contexto) {
  const { opls } = await pedir<{ opls: { id: string; code: string; nombre: string }[] }>("/configuracion/tipo-servicio/opl/buscar", { q: c.opl, pais: pais(c) });
  return (opls ?? []).find((o) => o.code === c.opl) ?? opls?.[0] ?? null;
}
async function regionPorNombre(c: Contexto) {
  return porNombre(await pedir<{ id: string; nombre: string }[]>("/simulacion/regiones", { pais: pais(c) }), c.region);
}

export const CATALOGOS: Partial<Record<TipoBloque, Record<string, Catalogo>>> = {
  picking: {
    codigo: { cargar: async (c) => (await pedir<Lista>("/agendas/picking/oficinas", { pais: pais(c) })).map((o) => ({ valor: s(o.code), texto: s(o.name) })) },
    ...agendasDe("/agendas/picking"),
  },
  recepcion: {
    codigo: { busca: true, cargar: async (c) => ((await pedir<{ oficinas?: Lista }>("/agendas/recepcion/oficinas", { q: c.codigo, pais: pais(c) })).oficinas ?? []).map((o) => ({ valor: s(o.code), texto: s(o.nombre) })) },
    ...agendasDe("/agendas/recepcion"),
  },
  despacho: {
    codigo: { cargar: async (c) => (await pedir<Lista>("/agendas/despacho/oficinas", { pais: pais(c) })).map((o) => ({ valor: s(o.code), texto: s(o.name) })) },
    zona: { depende: "codigo", cargar: async (c) => (await pedir<Lista>("/agendas/despacho/zonas", { officeCode: c.codigo, pais: pais(c) })).map((z) => ({ valor: s(z.nombre) })) },
    agenda: {
      depende: "zona",
      cargar: async (c) => {
        const zona = porNombre(await pedir<{ nombre: string; zoneId: string }[]>("/agendas/despacho/zonas", { officeCode: c.codigo, pais: pais(c) }), c.zona);
        return zona ? (await pedir<Lista>("/agendas/despacho/agendas", { zoneId: zona.zoneId, pais: pais(c) })).map((a) => ({ valor: s(a.nombre) })) : [];
      },
    },
  },
  opl: {
    opl: { busca: true, cargar: async (c) => ((await pedir<{ opls?: Lista }>("/configuracion/tipo-servicio/opl/buscar", { q: c.opl, pais: pais(c) })).opls ?? []).map((o) => ({ valor: s(o.code), texto: s(o.nombre) })) },
    zona: {
      depende: "opl",
      cargar: async (c) => {
        const opl = await oplPorCodigo(c);
        return opl ? (await pedir<Lista>("/configuracion/tipo-servicio/opl/zonas", { courier: opl.id, pais: pais(c) })).map((z) => ({ valor: s(z.nombre) })) : [];
      },
    },
    agenda: {
      depende: "zona",
      cargar: async (c) => {
        const opl = await oplPorCodigo(c);
        if (!opl) return [];
        const zona = porNombre(await pedir<{ nombre: string; mainZone: string }[]>("/configuracion/tipo-servicio/opl/zonas", { courier: opl.id, pais: pais(c) }), c.zona);
        return zona ? (await pedir<Lista>("/configuracion/tipo-servicio/opl/agendas", { mainZone: zona.mainZone, pais: pais(c) })).map((a) => ({ valor: s(a.nombre) })) : [];
      },
    },
  },
  masivo: {
    metodo: { cargar: async (c) => (await pedir<Lista>("/configuracion/tipo-servicio/opl-masivo/metodos-entrega", { pais: pais(c) })).map((m) => ({ valor: s(m.code), texto: s(m.nombre) })) },
    servicio: {
      depende: "metodo",
      cargar: async (c) => {
        const metodos = await pedir<{ code: string; servicios?: { code: string; nombre: string }[] }[]>("/configuracion/tipo-servicio/opl-masivo/metodos-entrega", { pais: pais(c) });
        return (metodos.find((m) => m.code === c.metodo)?.servicios ?? []).map((x) => ({ valor: x.code, texto: x.nombre }));
      },
    },
  },
  transferencia: {
    origen: { busca: true, cargar: async (c) => ((await pedir<{ almacenes?: Lista }>("/configuracion/transferencia-sucursales/buscar", { q: c.origen, pais: pais(c) })).almacenes ?? []).map((a) => ({ valor: s(a.code), texto: s(a.nombre) })) },
    destino: { busca: true, cargar: async (c) => ((await pedir<{ almacenes?: Lista }>("/configuracion/transferencia-sucursales/buscar", { q: c.destino, pais: pais(c) })).almacenes ?? []).map((a) => ({ valor: s(a.code), texto: s(a.nombre) })) },
  },
  simulacion: {
    operador: { busca: true, cargar: async (c) => (await pedir<Lista>("/simulacion/opl", { q: c.operador, pais: pais(c) })).map((o) => ({ valor: s(o.code), texto: s(o.nombre) })) },
    almacen: { busca: true, cargar: async (c) => (await pedir<Lista>("/simulacion/almacenes", { q: c.almacen, pais: pais(c) })).map((o) => ({ valor: s(o.code), texto: s(o.nombre) })) },
    metodo: { cargar: async (c) => (await pedir<Lista>("/simulacion/metodos-entrega", { pais: pais(c) })).map((m) => ({ valor: s(m.code), texto: s(m.nombre) })) },
    sku: { busca: true, cargar: async (c) => (await pedir<Lista>("/simulacion/sku", { q: c.sku, pais: pais(c) })).map((x) => ({ valor: s(x.sku), texto: s(x.nombre) })) },
    region: { cargar: async (c) => (await pedir<Lista>("/simulacion/regiones", { pais: pais(c) })).map((r) => ({ valor: s(r.nombre) })) },
    provincia: {
      depende: "region",
      cargar: async (c) => {
        const region = await regionPorNombre(c);
        return region ? (await pedir<Lista>("/simulacion/provincias", { regionId: region.id, pais: pais(c) })).map((p) => ({ valor: s(p.nombre) })) : [];
      },
    },
    distrito: {
      depende: "region",
      cargar: async (c) => {
        const region = await regionPorNombre(c);
        if (!region) return [];
        // La provincia es opcional: sin ella vienen los distritos de la región
        const provincia = c.provincia ? porNombre(await pedir<{ id: string; nombre: string }[]>("/simulacion/provincias", { regionId: region.id, pais: pais(c) }), c.provincia) : null;
        return (await pedir<Lista>("/simulacion/distritos", { regionId: region.id, provinciaId: provincia?.id, pais: pais(c) })).map((d) => ({ valor: s(d.nombre) }));
      },
    },
  },
};

/** Todo lo que cuelga de un campo, y lo que cuelga de eso (cambiar el operador invalida zona y agenda) */
export function dependientesDe(tipo: TipoBloque, clave: string) {
  const cats = CATALOGOS[tipo] ?? {};
  const salida: string[] = [];
  const pendientes = [clave];
  while (pendientes.length) {
    const padre = pendientes.shift()!;
    for (const [campo, cat] of Object.entries(cats)) {
      if (cat.depende === padre && !salida.includes(campo)) {
        salida.push(campo);
        pendientes.push(campo);
      }
    }
  }
  return salida;
}

/* ───────── Ítems ───────── */

export type CamposItem = Record<string, string>;
export interface ItemEditor {
  /** Solo para la clave de React */
  clave: number;
  nota: string;
  campos: CamposItem;
}
let siguiente = 0;
export const itemVacio = (): ItemEditor => ({ clave: ++siguiente, nota: "", campos: {} });

/** Un ítem de Supabase (columnas en snake_case) como lo edita el formulario (camelCase, todo texto) */
export function itemDeTabla(t: ItemAtajo): ItemEditor {
  const propias = ["id", "bloque_id", "orden", "nota", "creado_en"];
  const campos: CamposItem = {};
  for (const [columna, valor] of Object.entries(t)) {
    if (propias.includes(columna) || valor === null || valor === undefined) continue;
    campos[columna.replace(/_([a-z])/g, (_, l: string) => l.toUpperCase())] = String(valor);
  }
  return { clave: ++siguiente, nota: t.nota ?? "", campos };
}

/** Lo escrito, con su tipo: vacío es «no lo indico» y no viaja */
export function camposParaGuardar(tipo: TipoBloque, campos: CamposItem) {
  const salida: Record<string, unknown> = {};
  for (const c of CAMPOS_POR_TIPO[tipo]) {
    const v = (campos[c.clave] ?? "").trim();
    if (!v) continue;
    salida[c.clave] = c.tipo === "entero" ? Number(v) : c.tipo === "bool" ? v === "true" : v;
  }
  return salida;
}

/** Los campos con valor de un ítem, en el orden de su tipo, para leerlos de un vistazo */
export function camposConValor(tipo: TipoBloque, campos: CamposItem) {
  return CAMPOS_POR_TIPO[tipo].filter((c) => (campos[c.clave] ?? "") !== "").map((c) => ({ et: c.et, valor: c.tipo === "bool" ? (campos[c.clave] === "true" ? "sí" : "no") : campos[c.clave] }));
}

/* ───────── El resultado de un ítem, en pocas palabras ─────────
 * Cada operación devuelve una forma distinta; se resume lo que todas tienen en
 * común: el resumen si lo traen y las primeras filas de su primera lista.
 */
export interface Resumen {
  partes: { titulo?: string; filas: string[]; mas: number }[];
  texto?: string;
}
export function resumir(res: unknown): Resumen {
  if (res === null || res === undefined) return { partes: [], texto: "Sin datos" };
  if (typeof res !== "object") return { partes: [], texto: String(res) };
  const o = res as Record<string, unknown>;
  const partes: Resumen["partes"] = [];
  if (o.resumen && typeof o.resumen === "object") {
    partes.push({ filas: [Object.entries(o.resumen as Record<string, unknown>).map(([k, v]) => `${k} ${v}`).join(", ")], mas: 0 });
  }
  for (const [clave, valor] of Object.entries(o)) {
    if (!Array.isArray(valor) || !valor.length) continue;
    partes.push({ titulo: clave, filas: valor.slice(0, 3).map(filaCorta).filter(Boolean), mas: Math.max(0, valor.length - 3) });
  }
  if (o.aviso) partes.push({ filas: [String(o.aviso)], mas: 0 });
  if (!partes.length) {
    const t = JSON.stringify(res);
    return { partes: [], texto: t.length > 240 ? `${t.slice(0, 240)}…` : t };
  }
  return { partes };
}
function filaCorta(fila: unknown) {
  if (fila === null || fila === undefined) return "";
  if (typeof fila !== "object") return String(fila);
  const trozos: string[] = [];
  for (const [clave, valor] of Object.entries(fila as Record<string, unknown>)) {
    if (valor === null || valor === undefined || valor === "") continue;
    if (Array.isArray(valor)) trozos.push(`${clave}: ${valor.length}`);
    else if (typeof valor !== "object") trozos.push(String(valor));
  }
  return trozos.slice(0, 6).join(", ");
}
