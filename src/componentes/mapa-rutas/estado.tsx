"use client";

import type { ReactNode } from "react";
import { Ahora, pasoActual, TarjetaProgreso, useUltima } from "@/componentes/progreso";
import { NOMBRE_PAIS } from "@/hooks/use-pais";
import type { ActualizacionMapaRutas, EstadoMapaRutas, FotoMapaRutas, GrupoMapaRutas } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { duracion, fechaHora } from "@/lib/formato";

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

/**
 * Los pasos llegan por OPL y se enseñan por grupo, sumando sus zonas: con decenas
 * de OPL, uno por uno llenaba la pantalla. Sin la configuración aún, ninguno.
 */
function porGrupo(pasos: ActualizacionMapaRutas["pasos"], grupos: GrupoMapaRutas[] | undefined): ActualizacionMapaRutas["pasos"] {
  if (!grupos) return [];
  const grupoDe = new Map(grupos.flatMap((g) => g.opls.map((o) => [o.code, g] as const)));
  const juntos = new Map<string, ActualizacionMapaRutas["pasos"][number]>();
  for (const p of pasos) {
    const g = grupoDe.get(p.clave);
    const clave = g?.id ?? "";
    const y = juntos.get(clave) ?? { clave, titulo: g?.nombre ?? "Otros", total: 0, hechas: 0, errores: 0 };
    juntos.set(clave, { ...y, total: y.total + p.total, hechas: y.hechas + p.hechas, errores: y.errores + p.errores });
  }
  return [...juntos.values()];
}

/** La actualización en curso: quién, desde cuándo y cada grupo con sus zonas (o el OPL, si es uno solo) */
export function ProgresoRutas({ e, grupos: configurados, yo, ahora, onCancelar }: { e: EstadoMapaRutas | undefined; grupos: GrupoMapaRutas[] | undefined; yo: string | null; ahora: number; onCancelar: () => void }) {
  const a = e?.enCurso ?? null;
  const x = useUltima(a);
  if (!x) return <div className="g12-progreso cerrado" />;
  const pasos = x.parametros?.opl ? (x.pasos ?? []) : porGrupo(x.pasos ?? [], configurados);
  const actual = pasoActual(pasos);
  const grupos = x.parametros?.grupos ?? [];
  return (
    <TarjetaProgreso
      x={{ ...x, pasos }}
      abierta={!!a}
      yo={yo}
      que={
        x.parametros?.opl
          ? `actualizando las rutas del OPL ${x.parametros.opl}`
          : grupos.length
            ? `actualizando las rutas ${grupos.length === 1 ? "del grupo" : "de los grupos"} ${grupos.map((g) => g.nombre).join(", ")}`
            : "actualizando las rutas del mapa"
      }
      lleva={ahora ? duracion(Math.max(0, ahora - +new Date(x.inicio))) : "…"}
      detalle={actual ? <Ahora paso={actual} /> : x.actual ? ` · ${x.actual}…` : null}
      cifra="Zonas leídas"
      unidad="zonas"
      conError="no respondieron"
      totalPorSaber
      pie="Lo hace el servidor: puedes cambiar de país o cerrar la pestaña. El mapa cambia aquí para todo el equipo cuando termina."
      onCancelar={onCancelar}
    />
  );
}
