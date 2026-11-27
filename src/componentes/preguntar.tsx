"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Icono } from "./icono";

/**
 * Preguntar antes de algo que no se deshace (quitar, olvidar, pisar lo de
 * otro): un diálogo con el estilo de la página. Devuelve true si se acepta.
 */

interface Pregunta {
  titulo: string;
  motivos: ReactNode[];
  si: string;
  no: string;
  peligro?: boolean;
}
type Preguntar = (titulo: string, motivos: ReactNode[], op?: { si?: string; no?: string; peligro?: boolean }) => Promise<boolean>;

const Contexto = createContext<Preguntar>(async () => false);

export function PreguntarProvider({ children }: { children: ReactNode }) {
  const [pregunta, setPregunta] = useState<(Pregunta & { responder: (v: boolean) => void }) | null>(null);
  const [visible, setVisible] = useState(false);
  const si = useRef<HTMLButtonElement>(null);

  const preguntar = useCallback<Preguntar>(
    (titulo, motivos, op = {}) =>
      new Promise((ok) => {
        setPregunta({ titulo, motivos, si: op.si ?? "Aceptar", no: op.no ?? "Cancelar", peligro: op.peligro, responder: ok });
      }),
    [],
  );

  useEffect(() => {
    if (!pregunta) return;
    const raf = requestAnimationFrame(() => setVisible(true));
    const t = setTimeout(() => si.current?.focus(), 40);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [pregunta]);

  const responder = (v: boolean) => {
    if (!pregunta) return;
    pregunta.responder(v);
    setVisible(false);
    setTimeout(() => setPregunta(null), 180);
  };

  return (
    <Contexto.Provider value={preguntar}>
      {children}
      {pregunta &&
        createPortal(
          <div
            className={`pregunta-velo${visible ? " abierto" : ""}`}
            onPointerDown={(e) => e.target === e.currentTarget && responder(false)}
            onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), responder(false))}
          >
            <div className="pregunta" role="alertdialog" aria-modal="true" aria-labelledby="pregunta-titulo">
              <div className="pregunta-cab">
                <span className={`pregunta-senal${pregunta.peligro ? " peligro" : ""}`} aria-hidden="true">
                  <Icono nombre="info" />
                </span>
                <h3 id="pregunta-titulo">{pregunta.titulo}</h3>
              </div>
              <div className="pregunta-cuerpo">
                {pregunta.motivos.map((m, k) => (
                  <p key={k}>{m}</p>
                ))}
              </div>
              <div className="pregunta-pie">
                <button className="btn fantasma" onClick={() => responder(false)}>
                  {pregunta.no}
                </button>
                <button ref={si} className={`btn ${pregunta.peligro ? "peligro" : "primario"}`} onClick={() => responder(true)}>
                  {pregunta.si}
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </Contexto.Provider>
  );
}

export const usePreguntar = () => useContext(Contexto);
