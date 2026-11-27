/*
 * Hablar con Silvana. La v2 vive en n8n: se llama a su webhook con el token de
 * quien pregunta (así cada consulta va a su nombre) y, si avisa en qué paso va,
 * se le dice que siga. La v3 vive en el backend y contesta con un flujo de
 * eventos (NDJSON). Las dos devuelven lo mismo: { texto, datos, meta, motivo,
 * pendiente } y lanzan un error con su `motivo` si no se pudo.
 */

import { leerFlujo } from "./api/cliente";
import { leerSesion } from "./api/sesion";

export const ESPERA_MS = 150_000;
const PAUSAS = [250, 500, 1000, 1500, 2500, 4000];
const MARCA = /\s*<!--silvana:([\s\S]*?)-->\s*$/;
const MAXIMO_MENSAJE = 20000;

export type Motivo = "vacia" | "saturado" | "tiempo" | "red" | "modo" | "token" | "fallo" | "espera" | "detenida" | null;

export interface PasoMeta {
  n: number;
  descripcion: string;
  estado: string;
  resumen?: string | null;
  ms?: number | null;
  error?: string | null;
}
/** Lo que se cuenta debajo de una respuesta: el país, los pasos y los avisos (va en una marca oculta del texto guardado) */
export interface MetaAgente {
  pais: string | null;
  intencion?: string | null;
  plan?: string | null;
  modelo?: string | null;
  avisos: string[];
  mensaje_id?: string | null;
  frase?: string | null;
  ms?: number | null;
  tarda?: number | null;
  pasos: PasoMeta[];
  /** En un mensaje del usuario: a qué respondía */
  cita?: string | null;
  responde_a?: string | null;
}

export interface Pendiente {
  tipo: "pregunta" | "eleccion" | "confirmar";
  /** v2: la ejecución que espera la respuesta; v3: el turno */
  reanudar: string | null;
  turnoV3?: string | null;
  dudas: { id: string; pregunta?: string; opciones?: { id: string; texto: string }[] }[];
  confirmacion: { opciones?: { id: string; texto: string }[] } | null;
  peticion: string;
  recordar?: boolean;
}

export interface Respuesta {
  texto: string;
  datos: Record<string, unknown> | null;
  meta: MetaAgente | null;
  motivo: Motivo;
  seguro: boolean;
  pendiente: Pendiente | null;
}

export interface Vuelo {
  corte: AbortController;
  peticion: string;
  detenida: boolean;
}

export class ErrorAgente extends Error {
  constructor(
    mensaje: string,
    readonly motivo: Motivo,
  ) {
    super(mensaje);
  }
}

export const nuevaPeticion = () => (typeof globalThis.crypto?.randomUUID === "function" ? crypto.randomUUID() : `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);

/** La marca oculta con el país, los pasos y los detalles: así se ven también al recargar */
export function separarMeta(texto: string): { texto: string; meta: MetaAgente | null } {
  const t = String(texto ?? "");
  const m = MARCA.exec(t);
  if (!m) return { texto: t, meta: null };
  try {
    return { texto: t.slice(0, m.index), meta: JSON.parse(m[1]) };
  } catch {
    return { texto: t.slice(0, m.index), meta: null };
  }
}
export function conMeta(texto: string, meta: MetaAgente | null) {
  if (!meta) return texto;
  const marca = (m: MetaAgente) => `${texto}\n\n<!--silvana:${JSON.stringify(m).replace(/--/g, "-\\u002d")}-->`;
  let junto = marca(meta);
  if (junto.length > MAXIMO_MENSAJE) junto = marca({ ...meta, pasos: meta.pasos.map(({ resumen: _r, ...p }) => p) });
  return junto.length > MAXIMO_MENSAJE ? texto : junto;
}

/** Por qué falló una respuesta, por lo que dice */
export function motivoPorTexto(texto: string): Motivo {
  const t = String(texto ?? "");
  if (/no obtuve respuesta del modelo|no devolvió ninguna respuesta/i.test(t)) return "vacia";
  if (/está saturado|high demand/i.test(t)) return "saturado";
  if (/tardó demasiado|tardó más de/i.test(t)) return "tiempo";
  if (/modo consultor|interruptor de la cabecera/i.test(t)) return "modo";
  if (/token de ripley|botón "token ripley"|respondió 401/i.test(t)) return "token";
  if (/no pude completar la respuesta|no terminé a tiempo|sin cuota/i.test(t)) return "fallo";
  return null;
}

/** Si un mensaje parece pedir un cambio (para sugerir el modo editor) */
export function pareceCambio(texto: string) {
  const t = String(texto ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9ñ]+/g, " ");
  return /\b(cambia|cambiar|cambiale|modifica|modificar|edita|editar|actualiza|actualizar|sube|subir|subele|baja|bajar|bajale|aumenta|aumentar|reduce|reducir|asigna|asignar|asignale|reasigna|reasignar|pon|ponle|poner|cierra|cerrar|abre|abrir|desactiva|desactivar|apaga|apagar|enciende|encender|habilita|habilitar|deshabilita|deshabilitar|quita|quitar|agrega|agregar|anade|anadir)\b/.test(t);
}

function metaV2(data: Record<string, any>, pasosVistos: PasoMeta[] | null): MetaAgente | null {
  const c = data?.contexto ?? {};
  const pasos = data?.ejecucion?.pasos?.length ? data.ejecucion.pasos : (pasosVistos ?? []);
  if (!c.pais && !pasos.length) return null;
  return {
    pais: c.pais ?? null,
    intencion: c.intencion ?? null,
    plan: data.planificador ?? null,
    modelo: data.modelo_plan?.nombre ?? null,
    avisos: (data.avisos ?? []).filter((a: unknown) => typeof a === "string" && a.trim()),
    mensaje_id: data.mensaje_id ?? null,
    frase: String(data.respuesta_corta ?? data.charla?.texto ?? "").replace(/\s+/g, " ").trim().slice(0, 140) || null,
    ms: data.ejecucion?.ms ?? null,
    pasos: pasos.map((p: any) => ({ n: p.n, descripcion: p.descripcion, estado: p.estado, resumen: p.resumen ?? null, ms: p.ms ?? null, error: p.error ?? null })),
  };
}
function metaV3(d: Record<string, any>): MetaAgente {
  const modelo = [...(d.detalles?.modelos ?? [])].reverse().find((m: any) => m.ok);
  return {
    pais: d.pais ?? null,
    intencion: d.detalles?.clasificacion?.tipo ?? null,
    plan: "v3",
    modelo: modelo ? `${modelo.nombre} · cuenta ${modelo.cuenta}` : null,
    avisos: (d.avisos ?? []).filter((a: unknown) => typeof a === "string" && a.trim()),
    mensaje_id: d.mensaje_id ?? null,
    frase: String(d.frase ?? "").replace(/\s+/g, " ").trim().slice(0, 140) || null,
    ms: d.detalles?.ms ?? null,
    pasos: (d.pasos ?? []).map((p: any) => ({ n: p.n, descripcion: p.que, estado: p.estado, resumen: p.resumen ?? null, ms: p.ms ?? null, error: null })),
  };
}

/** Lo que se ve mientras Silvana trabaja: la frase, la etapa (v3) y los pasos del plan con su estado */
export interface PasoProgreso {
  n: number;
  descripcion: string;
  estado: string;
  espera?: { segundos: number };
}
export interface Progreso {
  texto: string;
  etapa?: string;
  pasos?: PasoProgreso[];
}

/** Una respuesta que cambió algo de verdad (no una vista previa): la v3 lo marca en sus resultados; la v2 lo dice en el texto */
export function esCambioAplicado(datos: Record<string, any> | null | undefined, texto: string) {
  if (Array.isArray(datos?.resultados) && datos.resultados.some((r: any) => r?.aplicado)) return true;
  return /(apliqu[eé] (el|los) cambios?|cambios? aplicados?|ya qued[oó] aplicado)/i.test(texto);
}

/** Los pasos de un progreso, con su descripción (la v3 da «que» en los ya hechos) */
function pasosDe(p: { pasos?: (PasoProgreso & { que?: string })[] } | null | undefined): PasoProgreso[] | undefined {
  return p?.pasos?.map((x) => ({ ...x, descripcion: x.descripcion ?? x.que ?? "" }));
}

/** Lo que dice el «Pensando…» con los pasos del plan */
export function textoProgreso(p: { pasos?: PasoProgreso[] } | null) {
  const pasos = pasosDe(p) ?? [];
  const toca = pasos.find((x) => x.estado === "en_curso") ?? pasos.find((x) => x.estado === "pendiente");
  if (!toca) return "Armando la respuesta…";
  return `Paso ${toca.n} de ${pasos.length} · ${toca.descripcion}${toca.espera ? ` (esperando ${toca.espera.segundos} s por el límite de peticiones)` : ""}…`;
}

const esperar = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
/** Una dirección de «reanudar» que n8n da con localhost se pasa al servidor del webhook */
function direccion(reanudar: string, webhook: string) {
  try {
    const u = new URL(reanudar);
    const w = new URL(webhook);
    return ["localhost", "127.0.0.1", "0.0.0.0"].includes(u.hostname) && u.hostname !== w.hostname ? `${w.origin}${u.pathname}${u.search}` : u.toString();
  } catch {
    return reanudar;
  }
}
const formulario = (datos: Record<string, unknown>) => ({
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ datos: JSON.stringify({ token: leerSesion()?.accessToken, ...datos }) }).toString(),
});

async function post(url: string, opciones: RequestInit, vuelo: Vuelo, seguir = false) {
  for (let intento = 0; ; intento++) {
    const res = await fetch(url, { signal: vuelo.corte.signal, method: "POST", ...opciones });
    if (seguir && [404, 409].includes(res.status) && intento < PAUSAS.length) {
      await esperar(PAUSAS[intento]);
      continue;
    }
    return { res, data: (await res.json().catch(() => ({}))) as Record<string, any> };
  }
}

export interface OpcionesLlamada {
  webhook: string;
  chatId: string;
  texto: string;
  vuelo: Vuelo;
  modo: "consultor" | "editor";
  /** La respuesta a una pregunta pendiente (v2: va a su ejecución; v3: a su turno) */
  aPregunta?: (Pendiente & { datos: Record<string, unknown> }) | null;
  responde?: { id: string; frase: string } | null;
  onProgreso?: (p: Progreso) => void;
}

/** v2: el webhook de n8n */
export async function llamarV2(o: OpcionesLlamada): Promise<Respuesta> {
  const s = leerSesion();
  let reloj = setTimeout(() => o.vuelo.corte.abort(), ESPERA_MS);
  const otraEspera = () => {
    clearTimeout(reloj);
    reloj = setTimeout(() => o.vuelo.corte.abort(), ESPERA_MS);
  };
  let pasosVistos: PasoMeta[] | null = null;
  try {
    let { res, data } = o.aPregunta?.reanudar
      ? await post(o.aPregunta.reanudar, formulario(o.aPregunta.datos), o.vuelo, true)
      : await post(
          o.webhook,
          {
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              pregunta: o.texto,
              token: s?.accessToken,
              // El chat es el sessionId: la memoria de n8n y el historial guardado hablan de la misma conversación
              sessionId: o.chatId,
              peticionId: o.vuelo.peticion,
              usuario_email: s?.usuario.email,
              usuario_nombre: [s?.usuario.nombre, s?.usuario.apellido].filter(Boolean).join(" ").trim(),
              // Una pista para el flujo, no un permiso: quien decide si se puede escribir es el backend
              modo: o.modo,
              ...(o.responde?.id ? { responde_a: String(o.responde.id) } : {}),
            }),
          },
          o.vuelo,
        );
    let siguiendo = Boolean(o.aPregunta);
    while (res.ok && data?.tipo === "progreso" && data.reanudar) {
      pasosVistos = (data.ejecucion?.pasos ?? data.pasos ?? pasosVistos) as PasoMeta[] | null;
      o.onProgreso?.({ texto: textoProgreso(data.ejecucion ?? data), pasos: pasosDe(data.ejecucion ?? data) });
      otraEspera();
      siguiendo = true;
      ({ res, data } = await post(direccion(data.reanudar, o.webhook), formulario({ seguir: true }), o.vuelo, true));
    }
    if (!res.ok) {
      throw new ErrorAgente(
        data.message ||
          (siguiendo && [404, 409].includes(res.status)
            ? "La pregunta o la consulta caducó (Silvana espera 10 minutos): vuelve a escribir tu mensaje."
            : res.status === 404
              ? "El webhook no responde. Comprueba que el flujo esté activo en n8n."
              : `El webhook respondió ${res.status}`),
        res.status >= 502 && res.status <= 504 ? "red" : "fallo",
      );
    }
    const contestacion = String(data.respuesta ?? data.output ?? "").trim();
    if (!contestacion) return { texto: "El agente no devolvió ninguna respuesta. Vuelve a intentarlo; si se repite, pide menos datos de una vez.", datos: null, meta: null, motivo: "vacia", seguro: data.seguro !== false, pendiente: null };
    const esV3 = data?.v === 3;
    const { respuesta: _md, reanudar: _r, ...datosV3 } = esV3 ? data : ({} as Record<string, unknown>);
    return {
      texto: esV3 ? String(data.frase || contestacion) : contestacion,
      datos: esV3 ? datosV3 : null,
      meta: esV3 ? metaV3(data) : metaV2(data, pasosVistos),
      motivo: esV3 ? (data.motivo ?? null) : "motivo" in data ? data.motivo : motivoPorTexto(contestacion),
      seguro: data.seguro !== false,
      pendiente:
        data.reanudar && ["pregunta", "eleccion", "confirmar"].includes(data.tipo)
          ? { reanudar: direccion(data.reanudar, o.webhook), tipo: data.tipo, dudas: data.dudas ?? [], confirmacion: data.confirmacion ?? null, peticion: o.vuelo.peticion }
          : null,
    };
  } catch (e) {
    if (e instanceof ErrorAgente) throw e;
    const err = e as Error;
    throw new ErrorAgente(
      o.vuelo.detenida
        ? "Detuviste la respuesta."
        : err.name === "AbortError"
          ? "El agente tardó más de dos minutos y medio y dejé de esperar. Vuelve a intentarlo; si se repite, pide menos datos de una vez."
          : /failed to fetch|load failed|networkerror/i.test(err.message)
            ? "No se pudo hablar con el agente: el webhook no contestó. Comprueba que el flujo de Silvana esté activo en n8n."
            : `No se pudo hablar con el agente: ${err.message}`,
      o.vuelo.detenida ? "detenida" : err.name === "AbortError" ? "espera" : "red",
    );
  } finally {
    clearTimeout(reloj);
  }
}

const ETAPA_V3: Record<string, string> = {
  clasificar: "Entendiendo el mensaje",
  armar: "Armando el plan",
  calcular: "Preparando el cálculo",
  presentar: "Preparando la respuesta",
  aprender: "Entendiendo lo que me enseñas",
  aplicar: "Aplicando los cambios",
};

/** v3: el backend, con un flujo de eventos que se pinta en vivo */
export async function llamarV3(o: OpcionesLlamada): Promise<Respuesta> {
  let reloj = setTimeout(() => o.vuelo.corte.abort(), ESPERA_MS);
  const otraEspera = () => {
    clearTimeout(reloj);
    reloj = setTimeout(() => o.vuelo.corte.abort(), ESPERA_MS);
  };
  let empezado = false;
  try {
    const contestando = Boolean(o.aPregunta?.turnoV3);
    const ruta = contestando ? `/agente/v3/turnos/${o.aPregunta!.turnoV3}/contestar` : "/agente/v3/mensajes";
    const cuerpo = contestando
      ? { ...o.aPregunta!.datos, peticion_id: o.vuelo.peticion }
      : { mensaje: o.texto, chat_id: o.chatId, peticion_id: o.vuelo.peticion, ...(o.responde?.id ? { responde_a: String(o.responde.id) } : {}) };
    let turno: string | null = null;
    let fin: Record<string, any> | null = null;
    for await (const e of leerFlujo<Record<string, any>>(ruta, cuerpo, o.vuelo.corte.signal)) {
      empezado = true;
      otraEspera();
      if (e.tipo === "turno") turno = e.turno_id;
      else if (e.tipo === "etapa") o.onProgreso?.({ texto: `${ETAPA_V3[e.etapa] ?? "Pensando"}…`, etapa: e.etapa });
      else if (e.tipo === "progreso") o.onProgreso?.({ texto: textoProgreso(e.progreso), pasos: pasosDe(e.progreso) });
      else if (e.tipo === "pregunta" || e.tipo === "respuesta") fin = e;
      else if (e.tipo === "error") throw new ErrorAgente(e.mensaje || "El agente no pudo seguir", "fallo");
    }
    if (!fin) throw new ErrorAgente("La conexión con el agente se cortó antes de la respuesta. Lo que hizo queda en el chat: pídemelo de nuevo si no lo ves.", "fallo");
    const data = (fin.tipo === "pregunta" ? fin.pregunta : fin.respuesta) as Record<string, any>;
    return {
      texto: String(data.frase || data.markdown || ""),
      datos: data,
      meta: metaV3(data),
      motivo: data.motivo ?? null,
      seguro: true,
      pendiente: fin.tipo === "pregunta" && turno ? { turnoV3: turno, reanudar: null, tipo: "pregunta", dudas: data.dudas ?? [], confirmacion: null, peticion: o.vuelo.peticion, recordar: Boolean(data.recordar) } : null,
    };
  } catch (e) {
    if (e instanceof ErrorAgente) throw e;
    const err = e as Error;
    throw new ErrorAgente(
      o.vuelo.detenida ? "Detuviste la respuesta." : err.name === "AbortError" ? "El agente tardó más de dos minutos y medio sin decir nada y dejé de esperar. Vuelve a intentarlo." : `No se pudo hablar con el agente: ${err.message}`,
      // Si el turno ya había empezado no se reintenta solo: haría el trabajo dos veces
      o.vuelo.detenida ? "detenida" : err.name === "AbortError" ? "espera" : empezado ? "fallo" : "red",
    );
  } finally {
    clearTimeout(reloj);
  }
}
