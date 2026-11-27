"use client";

import { useEffect, useState } from "react";
import { Icono } from "../icono";
import type { Progreso } from "@/lib/silvana";
import { MarcaSilvana } from "./marca";

/** Lo que espera un chat: lo último que contó Silvana y desde cuándo */
export interface Espera extends Progreso {
  desde: number;
  /** Se confirmó un cambio: lo que sigue es aplicarlo */
  cambio?: boolean;
  /** Va por un reintento silencioso (el modelo no contestó bien) */
  reintento?: number;
}

/** Las etapas de la v3, en orden. «aprender» y «aplicar» son caminos aparte: solo se cuenta la frase */
const ETAPAS = [
  { id: "clasificar", texto: "Entender" },
  { id: "armar", texto: "Planear" },
  { id: "calcular", texto: "Calcular" },
  { id: "presentar", texto: "Responder" },
];

function Reloj({ desde }: { desde: number }) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const s = Math.max(0, Math.floor((ahora - desde) / 1000));
  return <span className="sv-reloj">{s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`}</span>;
}

function IconoPaso({ estado }: { estado: string }) {
  if (estado === "ok") return <span className="sv-paso-icono ok"><Icono nombre="check" /></span>;
  if (estado === "en_curso") return <span className="sv-paso-icono curso" />;
  if (estado === "error") return <span className="sv-paso-icono error"><Icono nombre="cerrar" /></span>;
  if (estado === "vacio" || estado === "omitido") return <span className="sv-paso-icono vacio" />;
  return <span className="sv-paso-icono pendiente" />;
}

/** La tarjeta en vivo mientras Silvana consulta: etapa, pasos del plan y tiempo */
export function ProgresoSilvana({ e, aplicando = false }: { e: Espera; aplicando?: boolean }) {
  const iEtapa = ETAPAS.findIndex((x) => x.id === e.etapa);
  const pasos = e.pasos ?? [];
  const hechos = pasos.filter((p) => !["pendiente", "en_curso"].includes(p.estado)).length;
  const avance = pasos.length ? Math.round((hechos / pasos.length) * 100) : null;

  return (
    <div className={`msg agente pensando nuevo${aplicando ? " aplicando" : ""}`} aria-live="polite">
      <MarcaSilvana clase="msg-avatar vivo" lapiz={aplicando ? "escribiendo" : null} />
      <div className="msg-contenido">
        <div className="msg-cab">
          <b>Silvana</b>
          <span>{aplicando ? "aplicando cambios" : "trabajando"}</span>
        </div>
        <div className="sv-progreso">
          <div className="sv-progreso-cab">
            <span className="sv-brillo" key={e.texto}>
              {e.texto}
            </span>
            <Reloj desde={e.desde} />
          </div>

          {iEtapa >= 0 && (
            <ol className="sv-etapas" aria-label="Etapas">
              {ETAPAS.map((x, k) => (
                <li key={x.id} className={k < iEtapa ? "hecha" : k === iEtapa ? "actual" : ""}>
                  <i>{k < iEtapa ? <Icono nombre="check" /> : k + 1}</i>
                  <span>{x.texto}</span>
                </li>
              ))}
            </ol>
          )}

          <div className={`sv-barra${avance === null ? " indefinida" : ""}`}>
            <i style={avance === null ? undefined : { width: `${Math.max(6, avance)}%` }} />
          </div>

          {pasos.length > 0 && (
            <ol className="sv-pasos">
              {pasos.map((p) => (
                <li key={p.n} className={`sv-paso ${p.estado}`}>
                  <IconoPaso estado={p.estado} />
                  <span className="sv-paso-texto">{p.descripcion}</span>
                  {p.espera ? <small>esperando {p.espera.segundos} s</small> : p.estado === "en_curso" ? <small>en curso</small> : null}
                </li>
              ))}
            </ol>
          )}
          {e.reintento ? <p className="sv-nota">El modelo no respondió bien; lo intento de nuevo ({e.reintento} de 3).</p> : null}
        </div>
      </div>
    </div>
  );
}
