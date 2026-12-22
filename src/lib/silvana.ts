/*
 * Hablar con Nora. Vive en el backend y contesta con un flujo de eventos
 * (NDJSON): el turno, cada etapa, cada paso y al final la respuesta o una
 * pregunta. Aquí se convierte en { texto, datos, meta, motivo, pendiente }, o
 * en un error con su `motivo` si no se pudo.
 */

import { leerFlujo } from "./api/cliente";

export const ESPERA_MS = 150_000;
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

/** Una pregunta de Nora que espera respuesta: el turno se queda ahí hasta que se conteste */
export interface Pendiente {
  turno: string;
  dudas: { id: string; pregunta?: string; opciones?: { id: string; texto: string }[] }[];
  peticion: string;
  recordar?: boolean;
}

export interface Respuesta {
  texto: string;
  datos: Record<string, unknown> | null;
  meta: MetaAgente | null;
  motivo: Motivo;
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

function metaDe(d: Record<string, any>): MetaAgente {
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

/** Lo que se ve mientras Nora trabaja: la frase, la etapa y los pasos del plan con su estado */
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

/** Una respuesta que cambió algo de verdad (no una vista previa): lo marcan sus resultados */
export function esCambioAplicado(datos: Record<string, any> | null | undefined) {
  return Array.isArray(datos?.resultados) && datos.resultados.some((r: any) => r?.aplicado);
}

/** Los pasos de un progreso, con su descripción (el backend da «que» en los ya hechos) */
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

export interface OpcionesLlamada {
  chatId: string;
  texto: string;
  vuelo: Vuelo;
  /** La respuesta a una pregunta pendiente: va a su turno */
  aPregunta?: (Pendiente & { datos: Record<string, unknown> }) | null;
  responde?: { id: string; frase: string } | null;
  onProgreso?: (p: Progreso) => void;
}

const ETAPAS: Record<string, string> = {
  clasificar: "Entendiendo el mensaje",
  armar: "Armando el plan",
  calcular: "Preparando el cálculo",
  presentar: "Preparando la respuesta",
  aprender: "Entendiendo lo que me enseñas",
  aplicar: "Aplicando los cambios",
};

/** Manda un mensaje (o la respuesta a una pregunta) y va contando el progreso según llega */
export async function llamarAgente(o: OpcionesLlamada): Promise<Respuesta> {
  let reloj = setTimeout(() => o.vuelo.corte.abort(), ESPERA_MS);
  const otraEspera = () => {
    clearTimeout(reloj);
    reloj = setTimeout(() => o.vuelo.corte.abort(), ESPERA_MS);
  };
  let empezado = false;
  try {
    const ruta = o.aPregunta ? `/agente/v3/turnos/${o.aPregunta.turno}/contestar` : "/agente/v3/mensajes";
    const cuerpo = o.aPregunta
      ? { ...o.aPregunta.datos, peticion_id: o.vuelo.peticion }
      : { mensaje: o.texto, chat_id: o.chatId, peticion_id: o.vuelo.peticion, ...(o.responde?.id ? { responde_a: String(o.responde.id) } : {}) };
    let turno: string | null = null;
    let fin: Record<string, any> | null = null;
    for await (const e of leerFlujo<Record<string, any>>(ruta, cuerpo, o.vuelo.corte.signal)) {
      empezado = true;
      otraEspera();
      if (e.tipo === "turno") turno = e.turno_id;
      else if (e.tipo === "etapa") o.onProgreso?.({ texto: `${ETAPAS[e.etapa] ?? "Pensando"}…`, etapa: e.etapa });
      else if (e.tipo === "progreso") o.onProgreso?.({ texto: textoProgreso(e.progreso), pasos: pasosDe(e.progreso) });
      else if (e.tipo === "pregunta" || e.tipo === "respuesta") fin = e;
      else if (e.tipo === "error") throw new ErrorAgente(e.mensaje || "El agente no pudo seguir", "fallo");
    }
    if (!fin) throw new ErrorAgente("La conexión con el agente se cortó antes de la respuesta. Lo que hizo queda en el chat: pídemelo de nuevo si no lo ves.", "fallo");
    const data = (fin.tipo === "pregunta" ? fin.pregunta : fin.respuesta) as Record<string, any>;
    return {
      texto: String(data.frase || data.markdown || ""),
      datos: data,
      meta: metaDe(data),
      motivo: data.motivo ?? null,
      pendiente: fin.tipo === "pregunta" && turno ? { turno, dudas: data.dudas ?? [], peticion: o.vuelo.peticion, recordar: Boolean(data.recordar) } : null,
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
