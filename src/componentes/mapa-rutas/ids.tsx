"use client";

import { useState } from "react";
import { Icono } from "@/componentes/icono";
import { useNotificar } from "@/componentes/notas";
import { mapaRutas, type ResumenIdsMapa } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { fechaHora, nf } from "@/lib/formato";

/*
 * Los ids de Ripley del mapa: los que se guardaron al actualizar las rutas y con
 * los que se vuelve a preguntar sin buscar otra vez el OPL ni sus zonas. Aquí se
 * ven y se leen de nuevo, todos o los de un OPL, cuando en Ripley cambió algo.
 */

export interface LecturaIds {
  /** El código del OPL, o null si son todos */
  opl: string | null;
  estado: "leyendo" | "lista";
  hechas: number;
  total: number;
  actual: string;
  cambios: string[];
  errores: string[];
}

/** Lee los ids contando el avance; al terminar, `alTerminar` trae lo nuevo al editor */
export function useActualizarIds(pais: Pais, alTerminar: () => Promise<void>) {
  const notificar = useNotificar();
  const [lectura, setLectura] = useState<LecturaIds | null>(null);
  const actualizar = async (opl: string | null) => {
    setLectura({ opl, estado: "leyendo", hechas: 0, total: 0, actual: "", cambios: [], errores: [] });
    try {
      let fin = false;
      for await (const ev of mapaRutas.actualizarIds(pais, opl)) {
        if (ev.tipo === "error") throw new Error(ev.mensaje);
        if (ev.tipo === "avance") setLectura((x) => x && { ...x, hechas: ev.hechas, total: ev.total, actual: ev.actual });
        else {
          fin = true;
          await alTerminar();
          setLectura((x) => x && { ...x, estado: "lista", cambios: ev.cambios, errores: ev.errores });
          notificar(
            opl ? `Ids del OPL ${opl} actualizados` : "Ids de Ripley actualizados",
            ev.cambios.length ? "Algo cambió en Ripley: pulsa «Actualizar rutas» en «Rutas › Por ruta» para leer sus rutas." : "No cambió nada en Ripley.",
            ev.errores.length ? "alerta" : undefined,
          );
        }
      }
      if (!fin) throw new Error("La lectura se cortó antes de terminar. Vuelve a intentarlo.");
    } catch (e) {
      setLectura(null);
      notificar("No se actualizaron los ids", (e as Error).message, "mal");
    }
  };
  return { lectura, actualizar };
}

const plural = (x: number, uno: string, varios: string) => `${nf(x)} ${x === 1 ? uno : varios}`;

export function SeccionIds({
  ids,
  error,
  lectura,
  ocupado,
  onActualizar,
}: {
  ids: ResumenIdsMapa | undefined;
  error: string | null;
  lectura: LecturaIds | null;
  /** Se están actualizando las rutas */
  ocupado: boolean;
  onActualizar: (opl: string | null) => void;
}) {
  const opls = ids?.opls ?? [];
  const guardados = opls.filter((o) => o.leidoEn).length;
  const leyendo = lectura?.estado === "leyendo" ? lectura : null;
  const pct = leyendo ? (leyendo.total ? Math.round((leyendo.hechas / leyendo.total) * 100) : 0) : opls.length ? Math.round((guardados / opls.length) * 100) : 0;
  const bloqueado = !!leyendo || ocupado || !!ids?.falta || !opls.length;
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <div className="g12-seccion-titulo">
          <h2>Ids de Ripley</h2>
          <p>Se guardan al actualizar las rutas. Con ellos se vuelven a pedir sin buscar otra vez cada OPL ni sus zonas.</p>
        </div>
        <div className="g12-comp-cuentas">
          <button type="button" className="btn secundario" disabled={bloqueado} onClick={() => onActualizar(null)}>
            {leyendo ? <span className="giro-chico" /> : <Icono nombre="recargar" />}
            {leyendo ? "Actualizando…" : "Actualizar ids"}
          </button>
        </div>
      </header>

      {ids?.falta && (
        <div className="aviso-linea error" role="alert">
          <Icono nombre="info" estilo={{ width: 16, flexShrink: 0 }} />
          <div>
            <b>Los ids todavía no se guardan.</b> {ids.falta}
          </div>
        </div>
      )}
      {lectura?.estado === "lista" && lectura.errores.length > 0 && <Lista error titulo="Estos conservan los ids que tenían" lineas={lectura.errores} />}
      {lectura?.estado === "lista" && lectura.cambios.length > 0 && <Lista titulo="Cambió en Ripley" lineas={lectura.cambios} />}

      <div className="g12-c-seccion">
        {!ids ? (
          <p className="g12-conexion-sub">{error ?? "Cargando…"}</p>
        ) : !opls.length ? (
          <p className="g12-conexion-sub">Todavía no hay OPL guardados en el mapa.</p>
        ) : (
          <div className="mr-ids-resumen">
            <div className="g12-ids-barra" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={leyendo ? "Avance de la lectura de los ids" : "OPL con sus ids guardados"}>
              <span style={{ width: `${pct}%` }} />
            </div>
            <p className="g12-conexion-sub" aria-live="polite">
              {leyendo ? (
                <>
                  {leyendo.total ? (
                    <>
                      <b>{leyendo.hechas}</b> de {leyendo.total} ·{" "}
                    </>
                  ) : null}
                  {leyendo.actual || "Preparando la lectura"}
                </>
              ) : (
                <>
                  <b>{nf(guardados)}</b> de {plural(opls.length, "OPL con sus ids guardados", "OPL con sus ids guardados")}
                  {ids.rutas > 0 && (
                    <>
                      {" "}
                      · <b>{nf(ids.rutas)}</b> {ids.rutas === 1 ? "ruta" : "rutas"} en <b>{nf(ids.distritos)}</b> {ids.distritos === 1 ? "distrito" : "distritos"}
                    </>
                  )}
                  {guardados < opls.length && ". Los que faltan se buscan en la próxima actualización de las rutas"}.
                </>
              )}
            </p>
          </div>
        )}
        {opls.length > 0 && (
          <div className="g12-desliza">
            <table className="g12-editor mr-ids">
              <thead>
                <tr>
                  <th>OPL</th>
                  <th>Id del OPL (courier)</th>
                  <th className="nu">Zonas</th>
                  <th className="nu">Rutas</th>
                  <th>Leídos</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {opls.map((o) => (
                  <tr key={o.code}>
                    <td>
                      <span className="st-cod">{o.code}</span> {o.nombre}
                    </td>
                    <td className="mono">{o.id ?? "—"}</td>
                    <td className="nu">{nf(o.zonas)}</td>
                    <td className="nu">{o.rutas ? nf(o.rutas) : <span className="tenue">—</span>}</td>
                    <td>{o.leidoEn ? fechaHora(new Date(o.leidoEn)) : <span className="tenue">Por buscar</span>}</td>
                    <td className="acciones">
                      <button type="button" className="btn icono fantasma chico" disabled={bloqueado} title="Actualizar solo sus ids" aria-label={`Actualizar los ids de ${o.nombre}`} onClick={() => onActualizar(o.code)}>
                        {leyendo?.opl === o.code ? <span className="giro-chico" /> : <Icono nombre="recargar" />}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <details className="g12-ayuda">
          <summary>¿Cuándo hace falta actualizarlos?</summary>
          <p>
            Cuando en Ripley se crea, borra o renombra una zona, se rehace un OPL o aparece un tipo de servicio: las rutas se piden con los ids guardados y una zona nueva no se ve hasta actualizarlos. Si una zona guardada deja de responder, se buscan solos. Las rutas no se leen aquí: después
            pulsa «Actualizar rutas».
          </p>
        </details>
      </div>
    </div>
  );
}

function Lista({ titulo, lineas, error }: { titulo: string; lineas: string[]; error?: boolean }) {
  return (
    <div className={`aviso-linea${error ? " error" : ""}`} role={error ? "alert" : "status"}>
      <Icono nombre="info" estilo={{ width: 16, flexShrink: 0 }} />
      <div>
        <b>{titulo}</b>
        <ul style={{ paddingLeft: 18, marginTop: 4 }}>
          {lineas.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
