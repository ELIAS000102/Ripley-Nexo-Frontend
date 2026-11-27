"use client";

import { useEffect, useState } from "react";
import { Icono } from "../icono";
import type { Progreso } from "@/lib/silvana";
import { MarcaNora } from "./marca";

/** Lo que espera un chat: lo último que contó Nora y desde cuándo */
export interface Espera extends Progreso {
  desde: number;
  /** Se confirmó un cambio: lo que sigue es aplicarlo */
  cambio?: boolean;
  /** Va por un reintento silencioso (el modelo no contestó bien) */
  reintento?: number;
}

/** Las etapas de la v3, en orden, con lo que se dice mientras se está en cada una */
const ETAPAS = [
  { id: "clasificar", titulo: "Entendiendo tu mensaje" },
  { id: "armar", titulo: "Armando el plan" },
  { id: "calcular", titulo: "Calculando" },
  { id: "presentar", titulo: "Preparando la respuesta" },
];
const OTRAS: Record<string, string> = { aprender: "Aprendiendo lo que me enseñas", aplicar: "Aplicando los cambios" };

function Reloj({ desde }: { desde: number }) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((ahora - desde) / 1000));
  return <span className="sv-reloj">{s < 60 ? `${s} s` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} min`}</span>;
}

function IconoPaso({ estado }: { estado: string }) {
  if (estado === "ok") return <span className="sv-paso-icono ok"><Icono nombre="check" /></span>;
  if (estado === "en_curso") return <span className="sv-paso-icono curso" />;
  if (estado === "error") return <span className="sv-paso-icono error"><Icono nombre="cerrar" /></span>;
  if (estado === "vacio" || estado === "omitido") return <span className="sv-paso-icono vacio" />;
  return <span className="sv-paso-icono pendiente" />;
}

/*
 * La tarjeta en vivo mientras Nora trabaja. Cada dato aparece una sola vez:
 * - el título dice qué está haciendo (y el tiempo que lleva);
 * - una sola barra por tramos: los pasos del plan si los hay, si no las etapas;
 * - la lista de pasos con su estado (el que va, con su indicador girando).
 */
export function ProgresoNora({ e, aplicando = false }: { e: Espera; aplicando?: boolean }) {
  const iEtapa = ETAPAS.findIndex((x) => x.id === e.etapa);
  const pasos = e.pasos ?? [];
  const titulo = aplicando
    ? "Aplicando los cambios"
    : e.reintento
      ? "Reintentando la consulta"
      : iEtapa >= 0
        ? ETAPAS[iEtapa].titulo
        : e.etapa && OTRAS[e.etapa]
          ? OTRAS[e.etapa]
          : pasos.length
            ? "Ejecutando el plan"
            : e.texto.replace(/…$/, "");

  // La barra: tramos de los pasos o de las etapas; sin ninguno, una barra que va y viene
  const tramos: ("hecho" | "actual" | "")[] = pasos.length
    ? pasos.map((p) => (p.estado === "en_curso" ? "actual" : ["pendiente"].includes(p.estado) ? "" : "hecho"))
    : iEtapa >= 0
      ? ETAPAS.map((_, k) => (k < iEtapa ? "hecho" : k === iEtapa ? "actual" : ""))
      : [];
  const hechos = tramos.filter((t) => t === "hecho").length;

  return (
    <div className={`msg agente pensando nuevo${aplicando ? " aplicando" : ""}`} aria-live="polite">
      <MarcaNora clase="msg-avatar vivo" alto={17} lapiz={aplicando ? "escribiendo" : null} />
      <div className="msg-contenido">
        <div className="sv-progreso">
          <div className="sv-progreso-cab">
            <span className="sv-titulo" key={titulo}>
              {titulo}
            </span>
            <span className="sv-meta">
              {tramos.length > 0 && (
                <span className="sv-cuenta">
                  {hechos}/{tramos.length}
                </span>
              )}
              <Reloj desde={e.desde} />
            </span>
          </div>

          {tramos.length > 0 ? (
            <div className="sv-tramos" role="progressbar" aria-valuemin={0} aria-valuemax={tramos.length} aria-valuenow={hechos}>
              {tramos.map((t, k) => (
                <i key={k} className={t} />
              ))}
            </div>
          ) : (
            <div className="sv-barra indefinida">
              <i />
            </div>
          )}

          {pasos.length > 0 && (
            <ol className="sv-pasos">
              {pasos.map((p) => (
                <li key={p.n} className={`sv-paso ${p.estado}`}>
                  <IconoPaso estado={p.estado} />
                  <span className="sv-paso-texto">{p.descripcion}</span>
                  {p.espera ? <small>espera {p.espera.segundos} s</small> : null}
                </li>
              ))}
            </ol>
          )}
          {e.reintento ? <p className="sv-nota">El modelo no respondió bien; intento {e.reintento} de 3.</p> : null}
        </div>
      </div>
    </div>
  );
}
