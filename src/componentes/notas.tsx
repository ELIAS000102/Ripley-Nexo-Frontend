"use client";

import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

/** Los avisos que aparecen abajo a la derecha y se van solos */

export type Tono = "bien" | "alerta" | "mal" | "primario";
type Notificar = (titulo: string, texto?: string, tono?: Tono) => void;

interface Nota {
  id: number;
  titulo: string;
  texto?: string;
  tono: Tono;
  saliendo: boolean;
}

const Contexto = createContext<Notificar>(() => {});
let siguiente = 1;

export function NotasProvider({ children }: { children: ReactNode }) {
  const [notas, setNotas] = useState<Nota[]>([]);

  const cerrar = useCallback((id: number) => {
    setNotas((n) => n.map((x) => (x.id === id ? { ...x, saliendo: true } : x)));
    setTimeout(() => setNotas((n) => n.filter((x) => x.id !== id)), 200);
  }, []);

  const notificar = useCallback<Notificar>(
    (titulo, texto, tono = "bien") => {
      const id = siguiente++;
      setNotas((n) => [...n.slice(-4), { id, titulo, texto, tono, saliendo: false }]);
      setTimeout(() => cerrar(id), tono === "mal" ? 8000 : 4500);
    },
    [cerrar],
  );

  return (
    <Contexto.Provider value={notificar}>
      {children}
      <div className="notas" aria-live="polite">
        {notas.map((n) => (
          <div key={n.id} className={`nota${n.saliendo ? " sale" : ""}`} role={n.tono === "mal" ? "alert" : "status"}>
            <span className="marca" style={{ background: `var(--${n.tono})` }} />
            <div style={{ flex: 1 }}>
              <b style={{ fontWeight: 500 }}>{n.titulo}</b>
              {n.texto && (
                <div className="apagado" style={{ fontSize: 12.5 }}>
                  {n.texto}
                </div>
              )}
            </div>
            <button className="btn icono chico fantasma" aria-label="Cerrar" style={{ width: 24, height: 24 }} onClick={() => cerrar(n.id)}>
              ×
            </button>
          </div>
        ))}
      </div>
    </Contexto.Provider>
  );
}

export const useNotificar = () => useContext(Contexto);
