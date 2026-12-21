"use client";

import { useState, type ReactNode } from "react";
import { Icono } from "@/componentes/icono";
import { NOMBRE_PAIS } from "@/hooks/use-pais";
import type { EstadoMapaRutas, FotoMapaRutas } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { duracion, fechaHora, hora } from "@/lib/formato";

/*
 * Quién actualizó las rutas del mapa y cuándo, y el avance de la que está en
 * curso, como en los reportes (mismas piezas que el Reporte de CDs).
 */

export const ESTADO_ACT: Record<string, string> = { cancelada: "se canceló", abandonada: "se interrumpió", fallida: "falló" };

export function EstadoRutasLinea({ e, foto, yo, pais }: { e: EstadoMapaRutas | undefined; foto: FotoMapaRutas | null; yo: string | null; pais: Pais }) {
  const a = e?.enCurso;
  const u = e?.ultima;
  const otro = e?.otroReporte;
  let estado: ReactNode = null;
  if (a)
    estado = (
      <>
        <span className="etiqueta primaria g12-chip-curso">Actualizando</span>
        <span className="g12-estado-texto">
          {a.usuarioEmail === yo ? (
            "El mapa cambia aquí cuando termina"
          ) : (
            <>
              por <b>{a.usuarioEmail ?? "alguien"}</b>: nadie más puede actualizar mientras tanto
            </>
          )}
        </span>
      </>
    );
  else if (otro)
    estado = (
      <>
        <span className="etiqueta alerta">En espera</span>
        <span className="g12-estado-texto">
          Ya estás {otro.que} de {NOMBRE_PAIS[pais]}: podrás actualizar las rutas cuando termine
        </span>
      </>
    );
  else if (u) {
    const nombre = u.estado === "terminada" ? (u.error ? "Actualizado con errores" : "Actualizado") : ({ cancelada: "Cancelada", abandonada: "Interrumpida", fallida: "Falló" } as Record<string, string>)[u.estado] ?? u.estado;
    const tono = u.estado === "terminada" ? (u.error ? "alerta" : "bien") : "mal";
    estado = (
      <>
        <span className={`etiqueta ${tono}`}>{nombre}</span>
        <span className="g12-estado-texto">
          por <b>{u.usuarioEmail ?? "—"}</b> · {fechaHora(new Date(u.fin ?? u.inicio))}
          {u.parametros?.opl ? ` · solo el OPL ${u.parametros.opl}` : u.parametros?.grupos?.length ? ` · ${u.parametros.grupos.length === 1 ? "el grupo" : "los grupos"} ${u.parametros.grupos.map((g) => g.nombre).join(", ")}` : ""}
        </span>
        {u.error && (
          <span className="g12-estado-texto" style={{ color: u.estado === "terminada" ? "var(--alerta)" : "var(--mal)" }}>
            {u.error}
          </span>
        )}
      </>
    );
  } else if (foto)
    estado = (
      <>
        <span className="etiqueta bien">Foto</span>
        <span className="g12-estado-texto">
          por <b>{foto.usuarioEmail ?? "—"}</b> · {fechaHora(new Date(foto.generado))}
        </span>
      </>
    );
  else if (e)
    estado = <span className="g12-estado-texto">Todavía no se han leído las rutas de {NOMBRE_PAIS[pais]}</span>;
  return (
    <div className="g12-estado cds-estado" aria-live="polite">
      {estado}
    </div>
  );
}

/** La actualización en curso: quién, desde cuándo y cada OPL con sus zonas */
export function ProgresoRutas({ e, yo, ahora, onCancelar }: { e: EstadoMapaRutas | undefined; yo: string | null; ahora: number; onCancelar: () => void }) {
  const a = e?.enCurso ?? null;
  // La última que se vio sigue en pantalla mientras la tarjeta se cierra
  const [ultimo, setUltimo] = useState(a);
  if (a && a !== ultimo) setUltimo(a);
  const x = a ?? ultimo;
  if (!x) return <div className="g12-progreso cerrado" />;
  const pasos = x.pasos ?? [];
  const mio = x.usuarioEmail === yo;
  const actual = pasos.find((p) => p.hechas > 0 && p.hechas < p.total) ?? pasos.find((p) => p.hechas < p.total);
  const grupos = x.parametros?.grupos ?? [];
  const que = x.parametros?.opl
    ? `actualizando las rutas del OPL ${x.parametros.opl}`
    : grupos.length
      ? `actualizando las rutas ${grupos.length === 1 ? "del grupo" : "de los grupos"} ${grupos.map((g) => g.nombre).join(", ")}`
      : "actualizando las rutas del mapa";
  return (
    <div className={`g12-progreso${a ? "" : " cerrado"}`} aria-live="polite">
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
              Desde las {hora(new Date(x.inicio))} · lleva {ahora ? duracion(Math.max(0, ahora - +new Date(x.inicio))) : "…"}
              {actual ? (
                <>
                  {" "}
                  · ahora: <b>{actual.titulo}</b>
                </>
              ) : x.actual ? (
                ` · ${x.actual}…`
              ) : null}
            </small>
          </div>
          <span className="g12-progreso-cifra" title="Zonas leídas">
            {x.hechas}
            <small>/{x.total || "…"}</small>
          </span>
          {mio && a && (
            <button type="button" className="btn secundario chico g12-cancelar" onClick={onCancelar}>
              Cancelar
            </button>
          )}
        </div>
        <div className="g12-progreso-barra" role="progressbar" aria-label="Zonas leídas" aria-valuemin={0} aria-valuemax={x.total} aria-valuenow={x.hechas}>
          <span style={{ width: `${Math.max(3, Math.round((x.hechas / Math.max(x.total, 1)) * 100))}%` }} />
        </div>
        {pasos.length > 0 && (
          <ol className="g12-pasos">
            {pasos.map((p) => {
              const est = p.total && p.hechas >= p.total ? (p.errores ? "fallo" : "hecho") : p === actual ? "actual" : "pendiente";
              return (
                <li key={p.clave} className={est} title={`${p.hechas} de ${p.total || "?"} zonas${p.errores ? ` · ${p.errores} no respondieron` : ""}`}>
                  <i aria-hidden="true">
                    {est === "hecho" && <Icono nombre="check" />}
                    {est === "fallo" && <Icono nombre="cerrar" />}
                  </i>
                  {p.titulo}{" "}
                  <span className="st-paso-cifra">
                    {p.hechas}/{p.total || "…"}
                  </span>
                </li>
              );
            })}
          </ol>
        )}
        <p className="g12-progreso-pie">
          Lo hace el servidor: puedes cambiar de país o cerrar la pestaña. El mapa cambia aquí para todo el equipo cuando termina.
        </p>
      </div>
    </div>
  );
}
