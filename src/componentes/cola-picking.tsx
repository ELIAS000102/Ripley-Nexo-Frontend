"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNotificar } from "@/componentes/notas";
import { ApiError } from "@/lib/api/cliente";

/*
 * Los cambios del picking (ST: RT y DT; CDs) se mandan a Ripley de una tanda
 * cada vez y, mientras una corre, el país está tomado. Antes eso dejaba el
 * menú bloqueado hasta que terminara: se cambiaba de uno en uno, esperando.
 *
 * Con la cola, mientras corre un cambio de quien mira (o se está mandando),
 * lo que cambie después espera aquí y sale en una sola tanda en cuanto
 * termina. Si lo que corre es de otra persona o una actualización, se espera
 * como antes: no se cambia nada.
 */

interface EnCurso {
  tipo?: string | null;
  usuarioEmail?: string | null;
}

/** Tras un 409 (el país seguía tomado) se vuelve a probar con calma */
const REINTENTO_MS = 3000;

export function useColaPicking<C>({
  ocupado,
  yo,
  mandar,
  clave,
  grupo = () => "",
  bloqueo = false,
}: {
  /** Lo que está en curso en el país, o null */
  ocupado: EnCurso | null;
  /** El correo de quien mira */
  yo: string | null;
  /** Manda una tanda; lanza si no se pudo */
  mandar: (cambios: C[]) => Promise<void>;
  /** Los días que toca un cambio: dos que tocan el mismo no van en la misma tanda */
  clave: (c: C) => string | string[];
  /** Solo van juntos los del mismo grupo (en el ST, la tabla) */
  grupo?: (c: C) => string;
  /** Algo más que impide cambiar (otro reporte en curso, por ejemplo) */
  bloqueo?: boolean;
}) {
  const notificar = useNotificar();
  const [cola, setCola] = useState<C[]>([]);
  const [mandando, setMandando] = useState(false);
  const [reintento, setReintento] = useState(false);
  // Lo último de cada cosa, para el temporizador
  const ultimo = useRef({ mandar, clave, grupo, cola });
  useEffect(() => {
    ultimo.current = { mandar, clave, grupo, cola };
  });

  const mio = !!ocupado && ocupado.tipo === "cambio" && !!yo && ocupado.usuarioEmail === yo;
  const libre = !ocupado && !mandando && !bloqueo;
  /** Se puede cambiar: nada en curso, o un cambio propio (lo nuevo espera en la cola) */
  const puede = !bloqueo && (libre || mio || mandando);

  /** Manda una tanda. Con `deLaCola`, si el país seguía tomado (409), vuelve al principio de la cola */
  const mandarTanda = async (tanda: C[], deLaCola: boolean) => {
    setMandando(true);
    try {
      await ultimo.current.mandar(tanda);
      setReintento(false);
      return true;
    } catch (e) {
      if (deLaCola && e instanceof ApiError && e.status === 409) {
        setCola((c) => [...tanda, ...c]);
        setReintento(true);
      } else notificar("No se pudo cambiar el picking", (e as Error).message, "mal");
      return false;
    } finally {
      setMandando(false);
    }
  };

  // Cuando termina lo que corría, sale lo que espera: una tanda, sin días repetidos y de un solo grupo
  useEffect(() => {
    if (!libre || !cola.length) return;
    const t = setTimeout(
      () => {
        const { cola: c, clave: k, grupo: g } = ultimo.current;
        if (!c.length) return;
        const suyo = g(c[0]);
        const vistos = new Set<string>();
        const tanda: C[] = [];
        const resto: C[] = [];
        for (const x of c) {
          const dias = [k(x)].flat();
          if (g(x) !== suyo || dias.some((d) => vistos.has(d))) resto.push(x);
          else {
            dias.forEach((d) => vistos.add(d));
            tanda.push(x);
          }
        }
        setCola(resto);
        void mandarTanda(tanda, true);
      },
      reintento ? REINTENTO_MS : 0,
    );
    return () => clearTimeout(t);
    // mandarTanda usa lo último por la referencia
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libre, cola.length, reintento]);

  /**
   * Manda los cambios, o los deja en la cola si hay uno propio en curso.
   * Devuelve false si no se pudo (ya se avisó).
   */
  const enviar = async (cambios: C[]) => {
    if (!cambios.length) return true;
    if (libre && !cola.length) return mandarTanda(cambios, false);
    if (!puede) return false;
    setCola((c) => [...c, ...cambios]);
    return true;
  };

  const n = cola.length;
  const barra =
    typeof document !== "undefined"
      ? createPortal(
          <div className={`pendientes${n ? "" : " cerrado"}`} role="status" aria-label="Cambios en cola">
            <span>
              {n === 1 ? "1 cambio espera" : `${n} cambios esperan`} a que termine el que está en curso: salen
              solos después
            </span>
            <button className="btn fantasma chico" onClick={() => setCola([])}>
              Quitarlos
            </button>
          </div>,
          document.body,
        )
      : null;

  return { enviar, puede, mio, mandando, enCola: n, barra };
}
