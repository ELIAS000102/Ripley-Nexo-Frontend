"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { abrirFlujo } from "@/lib/api/cliente";
import type { EstadoG12 } from "@/lib/api/rutas";
import { recibirApariencia, releerApariencia } from "@/lib/apariencia";

/**
 * Nexo en vivo: el backend empuja lo que cambia (GET /en-vivo, un flujo
 * text/event-stream) y el panel deja de preguntar cada pocos segundos.
 *
 * - **Una conexión por navegador.** La pestaña que tiene el candado
 *   (navigator.locks) abre el flujo y les pasa cada evento a las demás por un
 *   BroadcastChannel. Si se cierra, otra toma el candado y se conecta.
 * - Cada evento se mete en la caché de react-query con la misma clave que usa
 *   cada página, así que lo que está en pantalla cambia solo.
 * - Mientras no hay conexión (un backend de antes, 404, o se cortó) las
 *   páginas vuelven a preguntar como antes (`useEnVivo().conectado`).
 */

interface EnVivo {
  /** Llegan los cambios: las páginas no necesitan preguntar */
  conectado: boolean;
  /** El backend recibe los avisos de la base (si no, relee él cada 30 s) */
  avisos: boolean;
}

const SIN_CONEXION: EnVivo = { conectado: false, avisos: false };
const Contexto = createContext<EnVivo>(SIN_CONEXION);
export const useEnVivo = () => useContext(Contexto);

type Mensaje = { tipo: "evento"; evento: string; datos: unknown } | { tipo: "conexion"; estado: EnVivo } | { tipo: "pedir" };

const CANDADO = "nexo-en-vivo";
/** El backend manda un latido cada 25 s: sin nada en 60 s, la conexión murió sin avisar */
const SILENCIO_MAXIMO_MS = 60_000;
/** Un backend sin la ruta (404): se vuelve a probar de vez en cuando, por si lo despliegan */
const SIN_RUTA_MS = 5 * 60_000;

export function EnVivoProvider({ children }: { children: ReactNode }) {
  const cliente = useQueryClient();
  const [estado, setEstado] = useState<EnVivo>(SIN_CONEXION);
  useEffect(() => iniciar((evento, datos) => aplicar(cliente, evento, datos), setEstado), [cliente]);
  return <Contexto.Provider value={estado}>{children}</Contexto.Provider>;
}

/** Lo que trae cada evento, a la caché de react-query */
function aplicar(cliente: QueryClient, evento: string, datos: unknown) {
  if (evento === "estado") {
    const { reporte, pais, datos: d } = datos as { reporte: string; pais: string; datos: unknown };
    if (reporte === "g12") {
      // «Mi Excel» es de cada persona y no viene: se conserva el que se leyó. Sin
      // lectura previa no se guarda nada (al abrir el G12 se lee entero).
      cliente.setQueryData<EstadoG12>(["g12-estado", pais], (antes) => {
        if (!antes) return antes;
        const nuevo = d as EstadoG12;
        return { ...nuevo, oracle: nuevo.oracle && antes.oracle ? { ...nuevo.oracle, miExcel: antes.oracle.miExcel } : (nuevo.oracle ?? antes.oracle) };
      });
    } else if (reporte === "cds") cliente.setQueryData(["cds-estado", pais], d);
    else if (reporte === "st") cliente.setQueryData(["st-estado", pais], d);
    else if (reporte === "mapa-rutas") cliente.setQueryData(["mapa-rutas-estado", pais], d);
    else if (reporte === "g12-monitoreo") cliente.setQueryData(["g12-monitoreo", pais], d);
  } else if (evento === "mio") {
    void cliente.invalidateQueries({ queryKey: ["g12-estado"] });
  } else if (evento === "apariencia") {
    recibirApariencia(datos as { apariencia?: unknown });
  }
}

/** Arranca: líder (con el flujo) o seguidora (por el canal). Devuelve cómo parar */
function iniciar(alEvento: (evento: string, datos: unknown) => void, alCambiar: (e: EnVivo) => void): () => void {
  const fin = new AbortController();
  const canal = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CANDADO) : null;
  const candados = typeof navigator !== "undefined" ? navigator.locks : undefined;
  /** Lo último de cada reporte: la líder se lo da a una pestaña que se abre */
  const ultimo = new Map<string, { evento: string; datos: unknown }>();
  let soyLider = false;
  let actual: EnVivo = SIN_CONEXION;

  const publicar = (m: Mensaje) => {
    try {
      canal?.postMessage(m);
    } catch {
      /* canal cerrado */
    }
  };
  const cambiar = (e: EnVivo) => {
    if (e.conectado === actual.conectado && e.avisos === actual.avisos) return;
    actual = e;
    alCambiar(e);
    if (soyLider) publicar({ tipo: "conexion", estado: e });
  };
  const delFlujo = (evento: string, datos: unknown) => {
    if (evento === "hola") {
      cambiar({ conectado: true, avisos: !!(datos as { avisos?: boolean })?.avisos });
      // Mientras no hubo conexión pudo cambiar; a las demás pestañas les llega por localStorage
      void releerApariencia();
      return;
    }
    if (evento === "estado") {
      const d = datos as { reporte: string; pais: string };
      ultimo.set(`${d.reporte}:${d.pais}`, { evento, datos });
    }
    alEvento(evento, datos);
    publicar({ tipo: "evento", evento, datos });
  };

  if (canal) {
    canal.onmessage = (e: MessageEvent<Mensaje>) => {
      const m = e.data;
      if (m.tipo === "evento") alEvento(m.evento, m.datos);
      else if (m.tipo === "conexion" && !soyLider) cambiar(m.estado);
      else if (m.tipo === "pedir" && soyLider) {
        publicar({ tipo: "conexion", estado: actual });
        for (const u of ultimo.values()) publicar({ tipo: "evento", ...u });
      }
    };
    // Si ya hay una líder, que cuente cómo está y lo último que sabe
    publicar({ tipo: "pedir" });
  }

  const liderar = async () => {
    soyLider = true;
    cambiar(SIN_CONEXION);
    await conectarSiempre(fin.signal, delFlujo, () => cambiar(SIN_CONEXION));
  };
  if (canal && candados) candados.request(CANDADO, { signal: fin.signal }, liderar).catch(() => undefined);
  else void liderar();

  return () => {
    if (soyLider) publicar({ tipo: "conexion", estado: SIN_CONEXION });
    fin.abort();
    canal?.close();
  };
}

/** Mantiene el flujo abierto hasta que se pare: si se corta, vuelve a conectarse */
async function conectarSiempre(
  fin: AbortSignal,
  alEvento: (evento: string, datos: unknown) => void,
  alCortarse: () => void,
): Promise<void> {
  let espera = 2000;
  while (!fin.aborted) {
    const conexion = new AbortController();
    const parar = () => conexion.abort();
    fin.addEventListener("abort", parar);
    let sigue = false;
    try {
      const res = await abrirFlujo("/en-vivo", conexion.signal);
      if (res.ok && res.body) {
        sigue = true;
        await leerEventos(res.body, conexion, alEvento);
      } else if (res.status === 404) espera = SIN_RUTA_MS;
    } catch {
      /* se cortó: se reintenta */
    } finally {
      fin.removeEventListener("abort", parar);
      conexion.abort();
    }
    alCortarse();
    if (fin.aborted) return;
    // Tras una conexión que funcionó (el backend la cierra cada 20 min), enseguida
    if (sigue) espera = 1000;
    await dormir(espera, fin);
    if (espera < SIN_RUTA_MS) espera = Math.min(espera * 2, 30_000);
  }
}

/** Lee los eventos `event: x\ndata: {…}\n\n` según llegan */
async function leerEventos(
  cuerpo: ReadableStream<Uint8Array>,
  conexion: AbortController,
  alEvento: (evento: string, datos: unknown) => void,
): Promise<void> {
  const lector = cuerpo.getReader();
  const texto = new TextDecoder();
  let vigia = setTimeout(() => conexion.abort(), SILENCIO_MAXIMO_MS);
  let resto = "";
  try {
    for (;;) {
      const { value, done } = await lector.read();
      if (done) return;
      clearTimeout(vigia);
      vigia = setTimeout(() => conexion.abort(), SILENCIO_MAXIMO_MS);
      resto += texto.decode(value, { stream: true }).replace(/\r\n/g, "\n");
      let corte: number;
      while ((corte = resto.indexOf("\n\n")) >= 0) {
        const bloque = resto.slice(0, corte);
        resto = resto.slice(corte + 2);
        let evento = "message";
        const datos: string[] = [];
        for (const linea of bloque.split("\n")) {
          if (linea.startsWith("event:")) evento = linea.slice(6).trim();
          else if (linea.startsWith("data:")) datos.push(linea.slice(5).replace(/^ /, ""));
        }
        if (!datos.length) continue;
        try {
          alEvento(evento, JSON.parse(datos.join("\n")));
        } catch {
          /* un evento que no se entiende no corta el flujo */
        }
      }
    }
  } finally {
    clearTimeout(vigia);
    lector.cancel().catch(() => undefined);
  }
}

function dormir(ms: number, fin: AbortSignal): Promise<void> {
  return new Promise((listo) => {
    const t = setTimeout(listo, ms);
    fin.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        listo();
      },
      { once: true },
    );
  });
}
