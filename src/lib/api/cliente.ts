/**
 * Cliente del backend de Ripley Nexo.
 *
 * Una sola puerta para todas las llamadas: arma la URL (sin los parámetros
 * vacíos), pone el token, lee el JSON y convierte los errores de NestJS
 * ({ message: string | string[] }) en un ApiError con un texto legible.
 *
 * Ante un 401 renueva la sesión con /auth/refresh una sola vez —aunque fallen
 * varias peticiones a la vez— y repite la petición. Si la renovación también
 * falla, la sesión se olvida y la app vuelve a "Entrar".
 */

import { guardarSesion, leerSesion, olvidarSesion, type Sesion } from "./sesion";

export const CLAVE_EXPIRADA = "ripley-track:sesion-expirada";

export const API_URL =(process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000").replace(/\/$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly datos: unknown = null,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Valor = string | number | boolean | null | undefined;
export type Params = Record<string, Valor>;

export interface Opciones {
  params?: Params;
  /** Se manda como JSON */
  body?: unknown;
  /** Se manda tal cual (subida de archivos) */
  form?: FormData;
  signal?: AbortSignal;
  /** Rutas públicas (login, registro, refresh): sin token ni renovación */
  publica?: boolean;
  /** Cabeceras extra, p. ej. X-Simulacro */
  cabeceras?: Record<string, string>;
}

export function urlCon(ruta: string, params: Params = {}) {
  const url = new URL(API_URL + ruta);
  for (const [clave, valor] of Object.entries(params)) {
    if (valor !== undefined && valor !== null && valor !== "") url.searchParams.set(clave, String(valor));
  }
  return url;
}

/** El texto de un error de NestJS: "message" puede ser una lista (validación) */
function mensajeDeError(datos: unknown, status: number) {
  const m = (datos as { message?: unknown } | null)?.message;
  if (Array.isArray(m)) return m.join(" · ");
  if (typeof m === "string" && m) return m;
  if (status === 0) return "No se pudo conectar con el backend. Comprueba que esté encendido y que la dirección sea la correcta.";
  if (status >= 502 && status <= 504) return "El backend o la API de Ripley no responden. Vuelve a intentarlo en un momento.";
  return `El backend respondió ${status}.`;
}

let renovando: Promise<Sesion | null> | null = null;

/** Renueva el accessToken; varias peticiones caducadas a la vez comparten la misma renovación */
function renovarSesion(): Promise<Sesion | null> {
  const sesion = leerSesion();
  if (!sesion?.refreshToken) return Promise.resolve(null);

  renovando ??= fetch(urlCon("/auth/refresh"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: sesion.refreshToken }),
  })
    .then(async (res) => {
      if (!res.ok) return null;
      const nueva = (await res.json()) as Sesion;
      // /auth/refresh no trae el perfil entero: se conserva el que ya había
      guardarSesion({ ...nueva, usuario: { ...sesion.usuario, ...nueva.usuario } });
      return nueva;
    })
    .catch(() => null)
    .finally(() => {
      renovando = null;
    });

  return renovando;
}

async function llamar(metodo: string, ruta: string, op: Opciones, reintento = false): Promise<Response> {
  const cabeceras: Record<string, string> = { ...op.cabeceras };
  if (op.body !== undefined) cabeceras["Content-Type"] = "application/json";
  const token = op.publica ? null : leerSesion()?.accessToken;
  if (token) cabeceras.Authorization = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(urlCon(ruta, op.params), {
      method: metodo,
      headers: cabeceras,
      body: op.form ?? (op.body !== undefined ? JSON.stringify(op.body) : undefined),
      signal: op.signal,
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new ApiError(mensajeDeError(null, 0), 0);
  }

  if (res.status === 401 && !op.publica && !reintento) {
    const renovada = await renovarSesion();
    if (renovada) return llamar(metodo, ruta, op, true);
    // "Entrar" lo dice: «Tu sesión se cerró a las …»
    try {
      sessionStorage.setItem(CLAVE_EXPIRADA, new Date().toISOString());
    } catch {
      /* modo privado */
    }
    olvidarSesion();
  }
  return res;
}

async function comoJson<T>(res: Response): Promise<T> {
  const datos = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(mensajeDeError(datos, res.status), res.status, datos);
  return datos as T;
}

export const api = {
  get: <T>(ruta: string, params?: Params, op: Opciones = {}) => llamar("GET", ruta, { ...op, params }).then(comoJson<T>),
  post: <T>(ruta: string, body?: unknown, op: Opciones = {}) => llamar("POST", ruta, { ...op, body: body ?? {} }).then(comoJson<T>),
  put: <T>(ruta: string, body?: unknown, op: Opciones = {}) => llamar("PUT", ruta, { ...op, body: body ?? {} }).then(comoJson<T>),
  delete: <T>(ruta: string, params?: Params, op: Opciones = {}) => llamar("DELETE", ruta, { ...op, params }).then(comoJson<T>),
  /** Subida de un archivo (multipart): el navegador pone el Content-Type con su boundary */
  subir: <T>(ruta: string, form: FormData, op: Opciones = {}) => llamar("POST", ruta, { ...op, form }).then(comoJson<T>),
};

/**
 * Abre un flujo GET (text/event-stream) con la sesión: si el token caducó se
 * renueva, como en las demás peticiones. Quien llama lee `res.body`.
 */
export const abrirFlujo = (ruta: string, signal: AbortSignal) =>
  llamar("GET", ruta, { signal, cabeceras: { Accept: "text/event-stream" } });

/**
 * Descarga un Excel del backend y lo guarda con el nombre que da
 * Content-Disposition (el backend lo expone por CORS).
 */
export async function descargar(metodo: "GET" | "POST", ruta: string, op: Opciones = {}, nombrePorDefecto = "descarga.xlsx") {
  const res = await llamar(metodo, ruta, op);
  if (!res.ok) await comoJson(res);
  const nombre = /filename="?([^";]+)"?/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? nombrePorDefecto;
  const url = URL.createObjectURL(await res.blob());
  const enlace = Object.assign(document.createElement("a"), { href: url, download: nombre });
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return nombre;
}

/**
 * Un flujo NDJSON del backend (el chat de Nora): una línea JSON por evento,
 * entregada según llega.
 */
export async function* leerFlujo<E = Record<string, unknown>>(ruta: string, body: unknown, signal?: AbortSignal): AsyncGenerator<E> {
  const res = await llamar("POST", ruta, { body, signal });
  if (!res.ok) await comoJson(res);
  if (!res.body) throw new ApiError("El backend respondió sin contenido.", res.status);

  const lector = res.body.getReader();
  const decodificador = new TextDecoder();
  let resto = "";
  for (;;) {
    const { value, done } = await lector.read();
    if (done) break;
    resto += decodificador.decode(value, { stream: true });
    let corte: number;
    while ((corte = resto.indexOf("\n")) >= 0) {
      const linea = resto.slice(0, corte).trim();
      resto = resto.slice(corte + 1);
      if (linea) yield JSON.parse(linea) as E;
    }
  }
  if (resto.trim()) yield JSON.parse(resto) as E;
}
