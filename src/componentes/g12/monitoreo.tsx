"use client";

import { useState } from "react";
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
const unidades = (a: AlertaG12) => `${a.unidades !== null ? nf(a.unidades) : "—"} / ${a.capacidad !== null ? nf(a.capacidad) : "—"}`;

function porQueCerro(a: AlertaG12, salida: number) {
  if (a.motivoCierre === "fecha") return "Pasó a otro día";
  if (a.motivoCierre === "sin_fila") return "Salió del cuadro";
  if (a.motivoCierre === "total") return "Los totales no alertan";
  return `Bajó del ${salida} %`;
}

/** Los tres umbrales (vigilancia, crítico, lleno) encendidos hasta el nivel actual */
function Medidor({ nivel }: { nivel: NivelMonitorG12 }) {
  const n = rangoNivel(nivel);
  return (
    <span className="g12-mon-medidor" aria-hidden="true">
      {[1, 2, 3].map((i) => (
        <i key={i} className={i <= n ? "on" : undefined} />
      ))}
    </span>
  );
}

/**
 * El monitoreo de capacidad de DD Lima sobre la plantilla, en una sola línea:
 * aparece solo cuando hay algo que decir (vigilando, o alertas de hoy). Las
 * alertas abiertas van debajo, una por fila; las cerradas, al desplegar.
 */
export function MonitoreoBanda({ m, pais, hoy, conectados }: { m: MonitoreoG12 | null | undefined; pais: string; hoy: string; conectados: string[] | undefined }) {
  const [verCerradas, setVerCerradas] = useState(false);
  if (!m || (!m.vigilando && !m.alertas.length)) return null;
  const abiertas = m.alertas.filter((a) => !a.cerradaEn).sort((a, b) => rangoNivel(b.nivel) - rangoNivel(a.nivel) || b.porcentaje - a.porcentaje);
  const cerradas = m.alertas.filter((a) => a.cerradaEn);
  const ahora = horaEnPais(pais);
  const enHorario = ahora >= m.ajustes.horarioDesde && ahora <= m.ajustes.horarioHasta;
  const nivel: NivelMonitorG12 = m.vigilando ? m.nivel : "normal";

  const aviso =
    m.vigilando && !enHorario
      ? `Fuera del horario (${m.ajustes.horarioDesde}–${m.ajustes.horarioHasta}): no se mide hasta las ${m.ajustes.horarioDesde}.`
      : m.vigilando && conectados && !conectados.length
        ? "Ningún Excel de carga está conectado: sin uno abierto en la red de Ripley no se puede medir."
        : m.hoy && m.hoy !== hoy
          ? `Las capacidades son del G12 del ${ddmm(m.hoy)}: actualiza Despacho a domicilio Lima para medir con las de hoy.`
          : null;

  const detalle = [
    m.vigilando ? `Cada ${cada(m.ajustes.cadaVigilandoS)} desde las ${hora(new Date(m.vigilandoDesde ?? m.medidoEn ?? Date.now()))}` : null,
    m.medidoEn ? `Medido ${hora(new Date(m.medidoEn))}` : null,
  ].filter(Boolean);

  return (
    <section className={`g12-mon ${nivel}`} aria-label="Monitoreo de capacidad de Despacho a domicilio Lima">
      <div className="g12-mon-barra">
        <Medidor nivel={nivel} />
        <b className="g12-mon-titulo">Capacidad DD Lima</b>
        <span className="g12-mon-estado">{m.vigilando ? NIVEL_MONITOR[m.nivel] : "Sin alertas"}</span>
        {detalle.length > 0 && <span className="g12-mon-detalle">{detalle.join(" · ")}</span>}
        {cerradas.length > 0 && (
          <button type="button" className="g12-mon-plegar" aria-expanded={verCerradas} onClick={() => setVerCerradas((v) => !v)}>
            {cerradas.length === 1 ? "1 cerrada hoy" : `${cerradas.length} cerradas hoy`}
          </button>
        )}
      </div>

      {aviso && <p className="g12-mon-aviso">{aviso}</p>}

      {abiertas.length > 0 && (
        <div className="g12-mon-tabla-caja">
          <table className="g12-mon-tabla">
            <thead>
              <tr>
                <th>Módulo</th>
                <th>Despacho</th>
                <th>Uso</th>
                <th className="g12-mon-der">Unidades</th>
                <th>Nivel</th>
                <th className="g12-mon-der">Desde</th>
              </tr>
            </thead>
            <tbody>
              {abiertas.map((a) => (
                <tr key={a.id} className={a.nivel}>
                  <td className="g12-mon-modulo" title={a.fila}>
                    {a.fila}
                  </td>
                  <td>{fechaG12(a.fecha)}</td>
                  <td>
                    <span className="g12-mon-uso" title={a.porcentajeMaximo > a.porcentaje ? `Máximo de hoy: ${a.porcentajeMaximo}%` : undefined}>
                      <i style={{ ["--p" as string]: `${Math.min(100, a.porcentaje)}%` }} />
                      <b>{a.porcentaje}%</b>
                    </span>
                  </td>
                  <td className="g12-mon-der">{unidades(a)}</td>
                  <td>
                    <span className="g12-mon-nivel">{NIVEL_MONITOR[a.nivel]}</span>
                  </td>
                  <td className="g12-mon-der">{hora(new Date(a.abiertaEn))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {verCerradas && cerradas.length > 0 && (
        <div className="g12-mon-tabla-caja">
          <table className="g12-mon-tabla cerradas">
            <thead>
              <tr>
                <th>Alertas cerradas hoy</th>
                <th>Despacho</th>
                <th className="g12-mon-der">Máximo</th>
                <th>Nivel</th>
                <th className="g12-mon-der">Abierta</th>
                <th className="g12-mon-der">Cerrada</th>
                <th>Motivo</th>
              </tr>
            </thead>
            <tbody>
              {cerradas.map((a) => (
                <tr key={a.id}>
                  <td className="g12-mon-modulo" title={a.fila}>
                    {a.fila}
                  </td>
                  <td>{fechaG12(a.fecha)}</td>
                  <td className="g12-mon-der">{a.porcentajeMaximo}%</td>
                  <td>{NIVEL_MONITOR[a.nivelMaximo]}</td>
                  <td className="g12-mon-der">{hora(new Date(a.abiertaEn))}</td>
                  <td className="g12-mon-der">{hora(new Date(a.cerradaEn!))}</td>
                  <td>{porQueCerro(a, m.ajustes.umbralSalida)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
