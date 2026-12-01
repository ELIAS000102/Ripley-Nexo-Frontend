"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Icono } from "./icono";
import { useNotificar } from "./notas";
import { NIVEL_MONITOR, rangoNivel } from "./g12/monitoreo";
import { ApiError } from "@/lib/api/cliente";
import { g12, type AlertaG12, type MonitoreoG12, type NivelMonitorG12 } from "@/lib/api/rutas";
import { avisoSistema, marcarEnterado, marcarFavicon, marcarTitulo, permisoSistema, preferenciasAvisos, reclamarAviso, registroAvisos, sonar, useEnterados } from "@/lib/avisos-monitoreo";

/*
 * El vigía del monitoreo de capacidad del G12, en todo Nexo.
 *
 * Pregunta cada minuto (también con la pestaña en segundo plano) por el
 * monitoreo de DD Lima y, mientras haya alertas sin «Enterado»:
 * - en Nexo, en cualquier página: un aviso fijo en la barra de arriba, una
 *   marca en «G12» del menú y un aviso emergente cuando una alerta se abre o
 *   sube de nivel;
 * - en otra pestaña o en otro programa (Excel…): el título y el favicon de la
 *   pestaña lo dicen, y sale un aviso del sistema operativo con «Ver G12» y
 *   «Enterado», que se repite cada pocos minutos hasta que se atienda.
 * «Enterado» calla la alerta hasta que suba de nivel; una alerta nueva vuelve a
 * avisar. Lo vigilado es Perú: DD Lima es el único cuadro con monitoreo.
 */

const PAIS = "PE";
const RECORDATORIO_REVISION = 30_000;

interface Vigia {
  m: MonitoreoG12 | null;
  abiertas: AlertaG12[];
  pendientes: AlertaG12[];
  nivel: NivelMonitorG12 | null;
  enterado: () => void;
}
const Contexto = createContext<Vigia>({ m: null, abiertas: [], pendientes: [], nivel: null, enterado: () => {} });
export const useVigiaG12 = () => useContext(Contexto);

/**
 * El monitoreo, por su ruta ligera. Con un backend anterior a esa ruta (404),
 * se toma del reporte G12 entero, que también lo trae: así funciona en
 * cualquier orden de despliegue.
 */
let sinRuta = false;
async function leerMonitoreo(): Promise<MonitoreoG12 | null> {
  if (!sinRuta) {
    try {
      return await g12.monitoreo(PAIS);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) throw e;
      sinRuta = true;
    }
  }
  return (await g12.ver(PAIS)).monitoreo ?? null;
}

const porGravedad = (a: AlertaG12, b: AlertaG12) => rangoNivel(b.nivel) - rangoNivel(a.nivel) || b.porcentaje - a.porcentaje;
const peor = (l: AlertaG12[]) => l.reduce<NivelMonitorG12 | null>((n, a) => (!n || rangoNivel(a.nivel) > rangoNivel(n) ? a.nivel : n), null);
const resumen = (l: AlertaG12[]) => `${l[0].fila} al ${l[0].porcentaje}%${l.length > 1 ? ` y ${l.length - 1} más` : ""}`;

export function VigiaG12Provider({ children }: { children: ReactNode }) {
  const notificar = useNotificar();
  const router = useRouter();
  const enterados = useEnterados();
  const consulta = useQuery({
    queryKey: ["g12-monitoreo", PAIS],
    queryFn: leerMonitoreo,
    refetchInterval: 60_000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
    retry: false,
  });
  const m = consulta.data ?? null;
  const abiertas = useMemo(() => (m?.alertas ?? []).filter((a) => !a.cerradaEn).sort(porGravedad), [m]);
  // Sin «Enterado», o con uno de un nivel más bajo que el de ahora
  const pendientes = useMemo(() => abiertas.filter((a) => !enterados[a.id] || rangoNivel(enterados[a.id]) < rangoNivel(a.nivel)), [abiertas, enterados]);
  const nivel = peor(abiertas);

  const enterado = useCallback(() => marcarEnterado(abiertas, abiertas), [abiertas]);

  /** Avisa de estas alertas: emergente si Nexo está a la vista; del sistema si no */
  const anunciar = useCallback(
    (lista: AlertaG12[], recordatorio: boolean) => {
      const prefs = preferenciasAvisos();
      const n = peor(lista)!;
      const titulo = `${recordatorio ? "Sigue en " : ""}${NIVEL_MONITOR[n].toLowerCase()} · DD Lima`;
      const texto = `${resumen(lista)}. ${recordatorio ? "Todavía sin «Enterado»." : "El Excel de carga mide ahora cada 2 minutos."}`;
      if (prefs.sonido) sonar(n);
      const aLaVista = document.visibilityState === "visible" && document.hasFocus();
      if (!aLaVista && prefs.sistema && permisoSistema() === "granted") {
        avisoSistema(`⚠ ${titulo.charAt(0).toUpperCase()}${titulo.slice(1)}`, texto, { insistente: n !== "vigilancia", alertas: lista.map((a) => ({ id: a.id, nivel: a.nivel })) });
      } else {
        notificar(`${titulo.charAt(0).toUpperCase()}${titulo.slice(1)}`, texto, n === "vigilancia" ? "alerta" : "mal");
      }
    },
    [notificar],
  );

  // Alertas nuevas o que subieron de nivel: se avisa una vez (entre todas las pestañas)
  const ultimoAviso = useRef(0);
  useEffect(() => {
    const nuevas = pendientes.filter((a) => reclamarAviso(`${a.id}:${a.nivel}`, 6 * 3600_000));
    if (!nuevas.length) return;
    ultimoAviso.current = Date.now();
    anunciar(nuevas, false);
  }, [pendientes, anunciar]);

  // Recordatorio: cada tantos minutos mientras queden sin «Enterado»
  useEffect(() => {
    if (!pendientes.length) return;
    const t = setInterval(() => {
      const cada = preferenciasAvisos().recordatorio;
      if (!cada || Date.now() - ultimoAviso.current < cada * 60_000) return;
      ultimoAviso.current = Date.now();
      if (reclamarAviso("recordatorio", cada * 60_000 - 5_000)) anunciar(pendientes, true);
    }, RECORDATORIO_REVISION);
    return () => clearInterval(t);
  }, [pendientes, anunciar]);

  // El título (alterna en otra pestaña) y el favicon (un punto del color del nivel)
  useEffect(() => {
    const aviso = pendientes.length ? `${NIVEL_MONITOR[peor(pendientes)!]} · DD Lima` : null;
    marcarTitulo(aviso);
    const t = aviso ? setInterval(() => marcarTitulo(aviso), 1500) : null;
    return () => {
      if (t) clearInterval(t);
    };
  }, [pendientes]);
  useEffect(() => {
    marcarFavicon(nivel);
  }, [nivel]);
  useEffect(() => () => marcarTitulo(null), []);

  // Los botones del aviso del sistema llegan desde el service worker
  useEffect(() => {
    registroAvisos();
    if (typeof navigator === "undefined" || !navigator.serviceWorker) return;
    const alMensaje = (e: MessageEvent) => {
      if (e.data?.tipo === "g12-enterado") marcarEnterado(e.data.alertas ?? [], abiertas);
      if (e.data?.tipo === "g12-ver") router.push("/reportes/g12");
    };
    navigator.serviceWorker.addEventListener("message", alMensaje);
    return () => navigator.serviceWorker.removeEventListener("message", alMensaje);
  }, [abiertas, router]);

  const valor = useMemo(() => ({ m, abiertas, pendientes, nivel, enterado }), [m, abiertas, pendientes, nivel, enterado]);
  return <Contexto.Provider value={valor}>{children}</Contexto.Provider>;
}

/** El aviso fijo de la barra de arriba: no se cierra mientras haya alertas abiertas */
export function AvisoMonitoreo() {
  const { abiertas, pendientes, nivel, enterado } = useVigiaG12();
  // El permiso se lee al pintar; tras pedirlo, se vuelve a pintar
  const [, repintar] = useState(0);
  const permiso = permisoSistema();
  if (!abiertas.length || !nivel) return null;
  const top = abiertas[0];
  const sinAtender = pendientes.length > 0;
  return (
    <div className={`aviso-mon ${nivel}${sinAtender ? " pendiente" : ""}`} role="status">
      <Link href="/reportes/g12" className="aviso-mon-cuerpo" title={abiertas.map((a) => `${a.fila}: ${a.porcentaje}% (${NIVEL_MONITOR[a.nivel]})`).join("\n")}>
        <span className="aviso-mon-punto" aria-hidden="true" />
        <span className="aviso-mon-que">DD Lima</span>
        <b>{NIVEL_MONITOR[nivel]}</b>
        <span className="aviso-mon-fila">
          {top.fila} {top.porcentaje}%
        </span>
        {abiertas.length > 1 && <span className="aviso-mon-mas">+{abiertas.length - 1}</span>}
      </Link>
      {sinAtender && (
        <button type="button" className="aviso-mon-boton" onClick={enterado} title="Deja de insistir hasta que suba de nivel o se abra otra">
          <Icono nombre="check" />
          <span>Enterado</span>
        </button>
      )}
      {sinAtender && permiso === "default" && (
        <button
          type="button"
          className="aviso-mon-boton suave"
          title="Para enterarte aunque estés en otra pestaña o en Excel"
          onClick={async () => {
            await Notification.requestPermission();
            registroAvisos();
            repintar((n) => n + 1);
          }}
        >
          <Icono nombre="campana" />
          <span>Avisarme fuera de Nexo</span>
        </button>
      )}
    </div>
  );
}

/** La marca en «G12» del menú, del color del nivel */
export function MarcaMenuG12() {
  const { nivel, pendientes } = useVigiaG12();
  if (!nivel) return null;
  return <i className={`menu-alerta ${nivel}${pendientes.length ? " pendiente" : ""}`} title={`Monitoreo de capacidad: ${NIVEL_MONITOR[nivel].toLowerCase()}`} />;
}
