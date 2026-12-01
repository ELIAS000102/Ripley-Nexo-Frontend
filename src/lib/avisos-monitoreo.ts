"use client";

import { useSyncExternalStore } from "react";
import type { AlertaG12, NivelMonitorG12 } from "@/lib/api/rutas";

/*
 * Lo que no es interfaz en los avisos del monitoreo de capacidad del G12:
 * las preferencias y los «Enterado» (en este navegador, compartidos entre sus
 * pestañas), el sonido, el aviso del sistema operativo (con su service worker,
 * para los botones «Ver G12» y «Enterado»), el título y el favicon.
 */

/* ───────── Preferencias y «Enterado», en localStorage ───────── */

export interface PreferenciasAvisos {
  /** Avisos de Windows (o del sistema) cuando Nexo no está a la vista */
  sistema: boolean;
  sonido: boolean;
  /** Cada cuántos minutos se recuerda una alerta sin «Enterado» (0: nunca) */
  recordatorio: number;
}
const PREFS = "ripley-track:avisos-monitoreo";
const ENTERADOS = "ripley-track:g12-enterados";
const AVISADOS = "ripley-track:g12-avisados";
const POR_DEFECTO: PreferenciasAvisos = { sistema: true, sonido: true, recordatorio: 10 };
const CAMBIO = "ripley-track:avisos-cambio";

function leer<T>(clave: string, defecto: T): T {
  if (typeof localStorage === "undefined") return defecto;
  try {
    const v = localStorage.getItem(clave);
    return v ? { ...defecto, ...JSON.parse(v) } : defecto;
  } catch {
    return defecto;
  }
}
function escribir(clave: string, valor: unknown) {
  localStorage.setItem(clave, JSON.stringify(valor));
  // La pestaña que escribe no recibe su propio evento «storage»
  dispatchEvent(new Event(CAMBIO));
}
function suscribir(fn: () => void) {
  addEventListener("storage", fn);
  addEventListener(CAMBIO, fn);
  return () => {
    removeEventListener("storage", fn);
    removeEventListener(CAMBIO, fn);
  };
}

// Instantáneas estables para useSyncExternalStore: se recalculan solo si cambió el texto guardado
const cache = new Map<string, { texto: string | null; valor: unknown }>();
function instantanea<T>(clave: string, defecto: T): T {
  const texto = typeof localStorage === "undefined" ? null : localStorage.getItem(clave);
  const c = cache.get(clave);
  if (c && c.texto === texto) return c.valor as T;
  const valor = leer(clave, defecto);
  cache.set(clave, { texto, valor });
  return valor;
}

export function usePreferenciasAvisos(): [PreferenciasAvisos, (p: Partial<PreferenciasAvisos>) => void] {
  const prefs = useSyncExternalStore(suscribir, () => instantanea(PREFS, POR_DEFECTO), () => POR_DEFECTO);
  return [prefs, (p) => escribir(PREFS, { ...leer(PREFS, POR_DEFECTO), ...p })];
}
export const preferenciasAvisos = () => leer(PREFS, POR_DEFECTO);

/** Hasta qué nivel se dio «Enterado» a cada alerta (por id) */
const SIN_ENTERADOS: Record<string, NivelMonitorG12> = {};
export function useEnterados(): Record<string, NivelMonitorG12> {
  return useSyncExternalStore(suscribir, () => instantanea(ENTERADOS, SIN_ENTERADOS), () => SIN_ENTERADOS);
}
/** «Enterado» de estas alertas en su nivel de ahora; se olvidan las que ya no están abiertas */
export function marcarEnterado(alertas: Pick<AlertaG12, "id" | "nivel">[], abiertas: Pick<AlertaG12, "id">[]) {
  const actual = leer<Record<string, NivelMonitorG12>>(ENTERADOS, {});
  const vivas = new Set(abiertas.map((a) => a.id));
  const nuevo: Record<string, NivelMonitorG12> = Object.fromEntries(Object.entries(actual).filter(([id]) => vivas.has(id)));
  for (const a of alertas) nuevo[a.id] = a.nivel;
  localStorage.setItem(ENTERADOS, JSON.stringify(nuevo));
  dispatchEvent(new Event(CAMBIO));
}

/**
 * Para que dos pestañas de Nexo no avisen dos veces de lo mismo: la primera
 * que reclama un aviso se lo queda durante `ventana` ms.
 */
export function reclamarAviso(clave: string, ventana: number): boolean {
  const avisos = leer<Record<string, number>>(AVISADOS, {});
  const ahora = Date.now();
  if (avisos[clave] && ahora - avisos[clave] < ventana) return false;
  const limpios = Object.fromEntries(Object.entries(avisos).filter(([, t]) => ahora - t < 24 * 3600_000));
  localStorage.setItem(AVISADOS, JSON.stringify({ ...limpios, [clave]: ahora }));
  return true;
}

/* ───────── El sonido: dos o tres notas cortas, sin archivos ───────── */

let audio: AudioContext | null = null;
export async function sonar(nivel: NivelMonitorG12) {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") await audio.resume();
    const notas = nivel === "lleno" ? [988, 784, 988] : nivel === "critico" ? [880, 660] : [660];
    notas.forEach((f, i) => {
      const o = audio!.createOscillator();
      const g = audio!.createGain();
      const t = audio!.currentTime + i * 0.2;
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      o.connect(g).connect(audio!.destination);
      o.start(t);
      o.stop(t + 0.2);
    });
  } catch {
    // Sin permiso para sonar (el navegador lo pide tras un clic): se avisa igual, en silencio
  }
}

/* ───────── El aviso del sistema operativo ───────── */

export type PermisoSistema = NotificationPermission | "no-soportado" | "inseguro";
/**
 * El permiso del navegador para los avisos del sistema. «inseguro»: la página
 * no va por https (ni es localhost) y el navegador no los da nunca.
 */
export const permisoSistema = (): PermisoSistema =>
  typeof window === "undefined" || typeof Notification === "undefined" ? "no-soportado" : !window.isSecureContext ? "inseguro" : Notification.permission;

const CAMBIO_PERMISO = "ripley-track:permiso-cambio";
/**
 * El permiso, al día: cambia si lo pides aquí, si lo cambias desde el candado
 * de la barra de direcciones (el navegador lo avisa) o al volver a la pestaña.
 */
function suscribirPermiso(fn: () => void) {
  let estado: PermissionStatus | null = null;
  let vivo = true;
  navigator.permissions
    ?.query({ name: "notifications" })
    .then((e) => {
      if (!vivo) return;
      estado = e;
      e.addEventListener("change", fn);
    })
    .catch(() => null);
  addEventListener(CAMBIO_PERMISO, fn);
  addEventListener("focus", fn);
  document.addEventListener("visibilitychange", fn);
  return () => {
    vivo = false;
    estado?.removeEventListener("change", fn);
    removeEventListener(CAMBIO_PERMISO, fn);
    removeEventListener("focus", fn);
    document.removeEventListener("visibilitychange", fn);
  };
}
export const usePermisoSistema = () => useSyncExternalStore(suscribirPermiso, permisoSistema, () => "default" as PermisoSistema);

/** Pide el permiso (solo se puede si aún no se decidió) y devuelve cómo quedó */
export async function pedirPermiso(): Promise<PermisoSistema> {
  if (permisoSistema() === "default") await Notification.requestPermission().catch(() => null);
  dispatchEvent(new Event(CAMBIO_PERMISO));
  const p = permisoSistema();
  if (p === "granted") registroAvisos();
  return p;
}

let registro: Promise<ServiceWorkerRegistration | null> | null = null;
/** El service worker de los avisos: da los botones «Ver G12» y «Enterado» y abre Nexo al pulsarlos */
export function registroAvisos() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return Promise.resolve(null);
  registro ??= navigator.serviceWorker.register("/sw-avisos.js").catch(() => null);
  return registro;
}

export async function avisoSistema(titulo: string, texto: string, op: { insistente: boolean; alertas: { id: string; nivel: NivelMonitorG12 }[]; prueba?: boolean }) {
  if (permisoSistema() !== "granted") return false;
  const opciones: NotificationOptions & { renotify?: boolean; requireInteraction?: boolean; actions?: { action: string; title: string }[] } = {
    body: texto,
    tag: op.prueba ? "g12-prueba" : "g12-monitoreo",
    renotify: true,
    requireInteraction: op.insistente,
    icon: "/icon.png",
    badge: "/icon.png",
    data: { url: "/reportes/g12", alertas: op.alertas },
    actions: [
      { action: "ver", title: "Ver G12" },
      { action: "enterado", title: "Enterado" },
    ],
  };
  const reg = await registroAvisos();
  if (reg) {
    await reg.showNotification(titulo, opciones);
    return true;
  }
  // Sin service worker: un aviso simple, que al pulsarlo trae Nexo al frente
  const { actions: _sinBotones, ...simple } = opciones; // eslint-disable-line @typescript-eslint/no-unused-vars
  const n = new Notification(titulo, simple);
  n.onclick = () => {
    focus();
    n.close();
  };
  return true;
}

/* ───────── La pestaña: el título y el favicon ───────── */

const PREFIJO = "⚠ ";
let base: string | null = null;
let alterna = false;
/**
 * Con alertas sin «Enterado»: estando en otra pestaña el título alterna entre
 * el aviso y el de siempre; a la vista, solo lleva el ⚠ delante. Sin ellas,
 * vuelve el de siempre (Next lo cambia al navegar: se toma el que haya).
 */
export function marcarTitulo(aviso: string | null) {
  const actual = document.title;
  if (!actual.startsWith(PREFIJO)) base = actual;
  if (!aviso || base === null) {
    if (base !== null && actual.startsWith(PREFIJO)) document.title = base;
    return;
  }
  if (document.visibilityState === "hidden") {
    alterna = !alterna;
    document.title = alterna ? `${PREFIJO}${aviso}` : `${PREFIJO}${base}`;
  } else {
    document.title = `${PREFIJO}${base}`;
  }
}

let faviconOriginal: string | null = null;
let faviconPuesto: string | null = null;
/** El favicon con un punto del color del nivel (ámbar o rojo); sin alertas, el de siempre */
export async function marcarFavicon(nivel: NivelMonitorG12 | null) {
  const enlaces = [...document.querySelectorAll<HTMLLinkElement>('link[rel~="icon"]')];
  if (!enlaces.length) return;
  faviconOriginal ??= enlaces[0].href;
  const clave = nivel ?? "normal";
  if (faviconPuesto === clave) return;
  faviconPuesto = clave;
  if (!nivel || nivel === "normal") {
    enlaces.forEach((l) => (l.href = faviconOriginal!));
    return;
  }
  const img = new Image();
  img.src = faviconOriginal;
  await img.decode().catch(() => null);
  const lienzo = document.createElement("canvas");
  lienzo.width = lienzo.height = 64;
  const c = lienzo.getContext("2d")!;
  if (img.naturalWidth) c.drawImage(img, 0, 0, 64, 64);
  c.beginPath();
  c.arc(48, 16, 15, 0, Math.PI * 2);
  c.fillStyle = "#ffffff";
  c.fill();
  c.beginPath();
  c.arc(48, 16, 12, 0, Math.PI * 2);
  c.fillStyle = nivel === "vigilancia" ? "#ffc807" : "#e41728";
  c.fill();
  const url = lienzo.toDataURL("image/png");
  enlaces.forEach((l) => (l.href = url));
}
