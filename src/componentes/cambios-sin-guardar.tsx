"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNotificar } from "@/componentes/notas";
import { ApiError } from "@/lib/api/cliente";

/*
 * Los cambios del picking (ST: RT y DT; CDs) se preparan uno a uno con el clic
 * derecho y se quedan sin guardar: la tabla enseña cómo quedaría cada día,
 * marcado. Con «Guardar» salen todos a Ripley en tandas agrupadas (el backend
 * los junta por agenda: una lectura y un PUT por tienda o jornada).
 *
 * Una tanda toma el turno del país, así que van una tras otra: dos cambios del
 * mismo día (la capacidad y activarlo, por ejemplo) o de tablas distintas van
 * en tandas seguidas. Si lo que corre es de otra persona o una actualización,
 * se puede seguir preparando, pero se guarda cuando termine.
 */

interface EnCurso {
  tipo?: string | null;
  usuarioEmail?: string | null;
}

/** Tras un 409 (el país seguía tomado) se vuelve a probar con calma */
const REINTENTO_MS = 3000;
/** Lo que el backend acepta de una vez */
const POR_TANDA = 300;

export function useCambiosSinGuardar<C>({
  ocupado,
  yo,
  mandar,
  claves,
  grupo = () => "",
  bloqueo = null,
}: {
  /** Lo que está en curso en el país, o null */
  ocupado: EnCurso | null;
  /** El correo de quien mira */
  yo: string | null;
  /** Manda una tanda; lanza si no se pudo */
  mandar: (cambios: C[]) => Promise<void>;
  /** Los días que toca un cambio: dos que tocan el mismo no van en la misma tanda */
  claves: (c: C) => string[];
  /** Solo van juntos los del mismo grupo (en el ST, la tabla) */
  grupo?: (c: C) => string;
  /** Algo más que impide guardar (otro reporte en curso, por ejemplo): el motivo */
  bloqueo?: string | null;
}) {
  const notificar = useNotificar();
  const [lista, setLista] = useState<C[]>([]);
  // Lo que se pidió guardar y todavía no salió (lo que se prepare después espera otro «Guardar»)
  const [porGuardar, setPorGuardar] = useState<C[]>([]);
  // Lo que ya aceptó el backend y todavía corre en Ripley: la tabla lo sigue enseñando hasta que el reporte se corrija
  const [enCamino, setEnCamino] = useState<C[]>([]);
  const [mandando, setMandando] = useState(false);
  const [reintento, setReintento] = useState(false);
  // Lo último de cada cosa, para el temporizador
  const ultimo = useRef({ mandar, claves, grupo, lista, porGuardar });
  useEffect(() => {
    ultimo.current = { mandar, claves, grupo, lista, porGuardar };
  });

  const mio = !!ocupado && ocupado.tipo === "cambio" && !!yo && ocupado.usuarioEmail === yo;
  const libre = !ocupado && !mandando && !bloqueo;
  const guardando = porGuardar.length > 0;
  const motivo = bloqueo
    ? bloqueo
    : ocupado && !mio
      ? `${ocupado.usuarioEmail ?? "Alguien"} está ${ocupado.tipo === "cambio" ? "cambiando días del picking" : "actualizando el reporte"}: se guarda cuando termine`
      : null;

  // Va saliendo lo que se pidió guardar: una tanda cada vez que el país queda libre
  useEffect(() => {
    if (!libre || !porGuardar.length) return;
    const t = setTimeout(
      async () => {
        const { lista: l, porGuardar: p, claves: k, grupo: g, mandar: m } = ultimo.current;
        const quedan = p.filter((x) => l.includes(x));
        if (!quedan.length) return setPorGuardar([]);
        const suyo = g(quedan[0]);
        const vistos = new Set<string>();
        const tanda: C[] = [];
        for (const x of quedan) {
          const dias = k(x);
          if (tanda.length >= POR_TANDA || g(x) !== suyo || dias.some((d) => vistos.has(d))) continue;
          dias.forEach((d) => vistos.add(d));
          tanda.push(x);
        }
        setMandando(true);
        try {
          await m(tanda);
          setReintento(false);
          setLista((xs) => xs.filter((x) => !tanda.includes(x)));
          setEnCamino((xs) => [...xs, ...tanda]);
          setPorGuardar((xs) => xs.filter((x) => !tanda.includes(x)));
        } catch (e) {
          if (e instanceof ApiError && e.status === 409) setReintento(true);
          else {
            // Lo que falta sigue sin guardar: se puede volver a intentar
            setPorGuardar([]);
            notificar("No se pudo guardar el picking", (e as Error).message, "mal");
          }
        } finally {
          setMandando(false);
        }
      },
      reintento ? REINTENTO_MS : 0,
    );
    return () => clearTimeout(t);
    // Lo demás se lee por la referencia
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [libre, porGuardar.length, reintento]);

  // Cuando ya no corre nada, el reporte trae cómo quedó: lo en camino deja de hacer falta
  useEffect(() => {
    if (ocupado || mandando || porGuardar.length || !enCamino.length) return;
    const t = setTimeout(() => setEnCamino([]), 1500);
    return () => clearTimeout(t);
  }, [ocupado, mandando, porGuardar.length, enCamino.length]);

  // Salir de la página con cambios sin guardar: el navegador pregunta
  useEffect(() => {
    if (!lista.length) return;
    const avisar = (ev: BeforeUnloadEvent) => ev.preventDefault();
    addEventListener("beforeunload", avisar);
    return () => removeEventListener("beforeunload", avisar);
  }, [lista.length]);

  // Al cerrarse, la barra se va con el último número que tuvo (no con «0 cambios»)
  const [ultimoN, setUltimoN] = useState(0);
  if (lista.length && lista.length !== ultimoN) setUltimoN(lista.length);
  const n = lista.length || ultimoN;
  const abierta = lista.length > 0;
  const cuantos = n === 1 ? "1 cambio" : `${n} cambios`;
  const barra =
    typeof document !== "undefined"
      ? createPortal(
          <div className={`pendientes${abierta ? "" : " cerrado"}`} role="region" aria-label="Cambios sin guardar">
            <span>
              {guardando
                ? `Guardando en Ripley… faltan ${cuantos}`
                : `${cuantos} sin guardar${motivo ? ` · ${motivo}` : mio ? " · se guardan cuando termine el que está en curso" : ""}`}
            </span>
            <button className="btn fantasma chico" disabled={guardando} onClick={() => setLista([])}>
              Descartar
            </button>
            <button className="btn primario chico" disabled={guardando || !!bloqueo} onClick={() => setPorGuardar(lista)}>
              {guardando ? "Guardando…" : `Guardar ${cuantos}`}
            </button>
          </div>,
          document.body,
        )
      : null;

  /** Lo que enseñan las tablas: lo que va en camino y lo sin guardar, en orden */
  const vista = enCamino.length ? [...enCamino, ...lista] : lista;
  return { lista, setLista, vista, guardando, barra };
}
