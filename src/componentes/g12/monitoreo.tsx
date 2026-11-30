"use client";

import { Icono } from "../icono";
import type { AlertaG12, MonitoreoG12, NivelMonitorG12 } from "@/lib/api/rutas";
import { hora, nf } from "@/lib/formato";
import { fechaG12 } from "./plantilla";

export const NIVEL_MONITOR: Record<NivelMonitorG12, string> = { normal: "Normal", vigilancia: "Vigilancia", critico: "Crítico", lleno: "Lleno" };
const RANGO: Record<NivelMonitorG12, number> = { normal: 0, vigilancia: 1, critico: 2, lleno: 3 };
export const rangoNivel = (n: NivelMonitorG12) => RANGO[n];

/** El nivel de cada módulo con una alerta abierta (los demás no llevan marca) */
export function nivelesAbiertos(m: MonitoreoG12 | null | undefined): Map<string, NivelMonitorG12> {
  return new Map((m?.alertas ?? []).filter((a) => !a.cerradaEn).map((a) => [a.fila, a.nivel]));
}

const ZONA: Record<string, string> = { PE: "America/Lima", CL: "America/Santiago" };
/** "HH:MM" ahora en el país */
function horaEnPais(pais: string) {
  return new Intl.DateTimeFormat("en-GB", { timeZone: ZONA[pais] ?? ZONA.PE, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date());
}
const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const cada = (s: number) => (s % 60 ? `${s} s` : `${s / 60} min`);

function porQueCerro(a: AlertaG12, salida: number) {
  if (a.motivoCierre === "fecha") return "el módulo pasó a otro día";
  if (a.motivoCierre === "sin_fila") return "el módulo ya no está en el cuadro";
  return `bajó del ${salida} %`;
}

/**
 * La banda del monitoreo de capacidad de DD Lima sobre la plantilla: solo cuando
 * hay algo que decir (vigilando, o alertas de hoy). Un aviso a la vez: el que
 * explica por qué no se está midiendo, si pasa.
 */
export function MonitoreoBanda({ m, pais, hoy, conectados }: { m: MonitoreoG12 | null | undefined; pais: string; hoy: string; conectados: string[] | undefined }) {
  if (!m || (!m.vigilando && !m.alertas.length)) return null;
  const abiertas = m.alertas.filter((a) => !a.cerradaEn).sort((a, b) => rangoNivel(b.nivel) - rangoNivel(a.nivel) || b.porcentaje - a.porcentaje);
  const cerradas = m.alertas.filter((a) => a.cerradaEn);
  const ahora = horaEnPais(pais);
  const enHorario = ahora >= m.ajustes.horarioDesde && ahora <= m.ajustes.horarioHasta;

  const aviso =
    m.vigilando && !enHorario
      ? `Fuera del horario (${m.ajustes.horarioDesde}–${m.ajustes.horarioHasta}): no se mide hasta las ${m.ajustes.horarioDesde}.`
      : m.vigilando && conectados && !conectados.length
        ? "Ningún Excel de carga está conectado: sin uno abierto en la red de Ripley no se puede medir."
        : m.hoy && m.hoy !== hoy
          ? `Las capacidades son del G12 del ${ddmm(m.hoy)}: actualiza Despacho a domicilio Lima para medir con las de hoy.`
          : null;

  return (
    <section className={`g12-mon ${m.vigilando ? m.nivel : "calma"}`} aria-label="Monitoreo de capacidad de Despacho a domicilio Lima">
      <header className="g12-mon-cab">
        <span className={`g12-mon-icono${m.vigilando ? " vivo" : ""}`} aria-hidden="true">
          <Icono nombre="pulso" />
        </span>
        <div className="g12-mon-titulo">
          <b>Monitoreo de capacidad · DD Lima</b>
          <small>
            {m.vigilando
              ? `Midiendo cada ${cada(m.ajustes.cadaVigilandoS)} desde las ${hora(new Date(m.vigilandoDesde ?? m.medidoEn ?? Date.now()))}`
              : "Sin alertas abiertas"}
            {m.medidoEn ? ` · última medición ${hora(new Date(m.medidoEn))}` : ""}
          </small>
        </div>
        {m.vigilando && <span className={`g12-mon-nivel ${m.nivel}`}>{NIVEL_MONITOR[m.nivel]}</span>}
      </header>

      {aviso && (
        <p className="g12-mon-aviso">
          <Icono nombre="info" />
          {aviso}
        </p>
      )}

      {abiertas.length > 0 && (
        <ul className="g12-mon-lista">
          {abiertas.map((a) => (
            <li key={a.id} className={a.nivel}>
              <span className="g12-mon-fila" title={a.fila}>
                {a.fila}
              </span>
              <span className="g12-mon-fecha">{fechaG12(a.fecha)}</span>
              <span className="g12-mon-uso">
                <i style={{ ["--p" as string]: `${Math.min(100, a.porcentaje)}%` }} />
                <b>{a.porcentaje}%</b>
                <small>
                  {a.unidades !== null ? nf(a.unidades) : "—"} de {a.capacidad !== null ? nf(a.capacidad) : "—"}
                </small>
              </span>
              <span className={`g12-mon-nivel ${a.nivel}`}>{NIVEL_MONITOR[a.nivel]}</span>
              <small className="g12-mon-desde">
                desde las {hora(new Date(a.abiertaEn))}
                {a.porcentajeMaximo > a.porcentaje ? ` · llegó al ${a.porcentajeMaximo}%` : ""}
              </small>
            </li>
          ))}
        </ul>
      )}

      {cerradas.length > 0 && (
        <details className="g12-mon-cerradas">
          <summary>
            {cerradas.length === 1 ? "1 alerta cerrada hoy" : `${cerradas.length} alertas cerradas hoy`}
          </summary>
          <ul>
            {cerradas.map((a) => (
              <li key={a.id}>
                <b>{a.fila}</b> {fechaG12(a.fecha)} · llegó al {a.porcentajeMaximo}% ({NIVEL_MONITOR[a.nivelMaximo].toLowerCase()}) · de {hora(new Date(a.abiertaEn))} a {hora(new Date(a.cerradaEn!))}: {porQueCerro(a, m.ajustes.umbralSalida)}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
