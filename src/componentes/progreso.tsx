"use client";

import { useState, type ReactNode } from "react";
import { Icono } from "./icono";
import { hora } from "@/lib/formato";

interface Paso {
  clave: string;
  titulo: string;
  hechas: number;
  total: number;
  errores: number;
}
/** Lo que corre en el servidor, tal como lo cuenta el estado del reporte */
interface EnCurso {
  usuarioEmail: string | null;
  pais: string;
  inicio: string;
  hechas: number;
  total: number;
  pasos?: Paso[];
}

/** La última actualización que se vio: sigue en pantalla mientras la tarjeta se cierra */
export function useUltima<T>(a: T | null): T | null {
  const [ultima, setUltima] = useState(a);
  if (a && a !== ultima) setUltima(a);
  return a ?? ultima;
}

/** El paso por el que va: el que está a medias o, si ninguno, el primero sin terminar */
export const pasoActual = (pasos: Paso[]) => pasos.find((p) => p.hechas > 0 && p.hechas < p.total) ?? pasos.find((p) => p.hechas < p.total);

/**
 * La actualización en curso de un reporte: quién, desde cuándo, cada paso con
 * su avance y «Cancelar» para quien la lanzó. La usan el ST, el de CDs y las
 * rutas del mapa; el G12 tiene la suya (sus pasos son cuadros, sin cifras).
 */
export function TarjetaProgreso({
  x,
  abierta,
  yo,
  que,
  lleva,
  detalle,
  cifra,
  unidad,
  conError,
  totalPorSaber = false,
  pie,
  onCancelar,
}: {
  x: EnCurso;
  abierta: boolean;
  yo: string | null;
  /** «actualizando el Reporte ST»: va tras «Estás» o «Alguien está» */
  que: string;
  lleva: string;
  /** Tras el tiempo que lleva: por dónde va */
  detalle: ReactNode;
  /** Qué cuenta la cifra: «Tiendas terminadas» */
  cifra: string;
  unidad: string;
  /** Lo que se dice de los fallidos de un paso: «no respondieron» */
  conError: string;
  /** Un paso con total 0 aún no se sabe cuánto es (y no «ya está») */
  totalPorSaber?: boolean;
  pie: string;
  onCancelar: () => void;
}) {
  const pasos = x.pasos ?? [];
  const mio = x.usuarioEmail === yo;
  const actual = pasoActual(pasos);
  return (
    <div className={`g12-progreso${abierta ? "" : " cerrado"}`} aria-live="polite">
      <div className="g12-progreso-dentro">
        <div className="g12-progreso-cab">
          <span className="giro-chico g12-giro" aria-hidden="true" />
          <div className="g12-progreso-titulo">
            <div>
              {mio ? (
                <b>Estás {que}</b>
              ) : (
                <>
                  <b>{x.usuarioEmail ?? "Alguien"}</b> está {que}
                </>
              )}{" "}
              <span className="etiqueta neutra">{x.pais}</span>
            </div>
            <small>
              Desde las {hora(new Date(x.inicio))} · lleva {lleva}
              {detalle}
            </small>
          </div>
          <span className="g12-progreso-cifra" title={cifra}>
            {x.hechas}
            <small>/{x.total || "…"}</small>
          </span>
          {mio && abierta && (
            <button type="button" className="btn secundario chico g12-cancelar" onClick={onCancelar}>
              Cancelar
            </button>
          )}
        </div>
        <div className="g12-progreso-barra" role="progressbar" aria-label={cifra} aria-valuemin={0} aria-valuemax={x.total} aria-valuenow={x.hechas}>
          <span style={{ width: `${Math.max(3, Math.round((x.hechas / Math.max(x.total, 1)) * 100))}%` }} />
        </div>
        {pasos.length > 0 && (
          <ol className="g12-pasos">
            {pasos.map((p) => {
              const terminado = p.hechas >= p.total && (p.total > 0 || !totalPorSaber);
              const est = terminado ? (p.errores ? "fallo" : "hecho") : p === actual ? "actual" : "pendiente";
              return (
                <li key={p.clave} className={est} title={`${p.hechas} de ${p.total || (totalPorSaber ? "?" : 0)} ${unidad}${p.errores ? ` · ${p.errores} ${conError}` : ""}`}>
                  <i aria-hidden="true">
                    {est === "hecho" && <Icono nombre="check" />}
                    {est === "fallo" && <Icono nombre="cerrar" />}
                  </i>
                  {p.titulo}{" "}
                  <span className="st-paso-cifra">
                    {p.hechas}/{p.total || (totalPorSaber ? "…" : 0)}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <p className="g12-progreso-pie">{pie}</p>
      </div>
    </div>
  );
}

/** « · ahora: Lima» */
export const Ahora = ({ paso }: { paso: { titulo: string } | undefined }) =>
  paso ? (
    <>
      {" "}
      · ahora: <b>{paso.titulo}</b>
    </>
  ) : null;
