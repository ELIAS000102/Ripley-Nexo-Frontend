"use client";

import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { Desplegable } from "@/componentes/controles";
import type { CambioRuta, RutaDistrito, TamanoBulto } from "@/lib/api/rutas";

/*
 * Editar una ruta de despacho (lo que reparte un OPL en un distrito): el estado,
 * los días, la última milla y el volumen. Lo usan la tabla de «Rutas de
 * despacho» y el cuadro del mapa, para que se edite igual en los dos. Cada
 * control enseña el valor con los cambios puestos (`v`), marca lo que difiere
 * de Ripley (`f`) y avisa con lo que cambió; guardar es cosa de la pantalla.
 */

const DIAS_LARGOS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];

/** Lo editable de un distrito */
export type Parcial = Omit<CambioRuta, "distrito" | "mainRoute" | "antes">;
export const claveRuta = (f: RutaDistrito) => `${f.mainZone}|${f.mainRoute}|${f.distrito.id}`;

/** Del más chico al más grande, sin fiarse del orden en que lleguen: Free Shipping no trae orden y va primero (es el más chico) */
export const porTamano = (tamanos: TamanoBulto[]) => [...tamanos].sort((x, y) => (x.orden ?? 0) - (y.orden ?? 0) || x.nombre.localeCompare(y.nombre, "es"));

/** Cómo queda la ruta con sus cambios */
export function aplicar(f: RutaDistrito, c: Parcial | undefined, tamanos: TamanoBulto[]): RutaDistrito {
  if (!c) return f;
  const tam = (id: string | undefined, previo: RutaDistrito["volumenMin"]) => {
    if (id === undefined) return previo;
    const t = tamanos.find((x) => x.id === id);
    return t ? { id: t.id, nombre: t.nombre, code: t.code } : previo;
  };
  return {
    ...f,
    activa: c.activa ?? f.activa,
    frecuencia: c.frecuencia ?? f.frecuencia,
    ultimaMilla: c.ultimaMilla ?? f.ultimaMilla,
    formato: c.formato ? { id: c.formato, nombre: c.formato === 2 ? "Horas" : "Días" } : f.formato,
    volumenMin: tam(c.volumenMin, f.volumenMin),
    volumenMax: tam(c.volumenMax, f.volumenMax),
  };
}

/** Solo lo que de verdad difiere de Ripley (volver a dejarlo como estaba lo quita) */
export function limpiar(f: RutaDistrito, c: Parcial): Parcial | undefined {
  const fuera: Parcial = { ...c };
  if (fuera.activa === f.activa) delete fuera.activa;
  if (fuera.frecuencia && fuera.frecuencia.join() === f.frecuencia.join()) delete fuera.frecuencia;
  if (fuera.ultimaMilla === f.ultimaMilla) delete fuera.ultimaMilla;
  if (fuera.formato === (f.formato?.id ?? undefined)) delete fuera.formato;
  if (fuera.volumenMin === f.volumenMin?.id) delete fuera.volumenMin;
  if (fuera.volumenMax === f.volumenMax?.id) delete fuera.volumenMax;
  return Object.keys(fuera).length ? fuera : undefined;
}

const ordenDe = (tamanos: TamanoBulto[], id?: string) => {
  const t = tamanos.find((x) => x.id === id);
  return t ? (t.orden ?? 0) : null;
};
export function volumenAlReves(v: RutaDistrito, tamanos: TamanoBulto[]) {
  const desde = ordenDe(tamanos, v.volumenMin?.id);
  const hasta = ordenDe(tamanos, v.volumenMax?.id);
  return desde !== null && hasta !== null && desde > hasta;
}

export interface ControlRuta {
  /** Como está en Ripley */
  f: RutaDistrito;
  /** Con los cambios puestos */
  v: RutaDistrito;
  c: Parcial | undefined;
  onCambio: (parte: Parcial) => void;
  deshabilitado: boolean;
  /** De qué ruta es, para el lector de pantalla */
  de: string;
}

export function EstadoRuta({ v, c, onCambio, deshabilitado, de, textos }: Omit<ControlRuta, "f"> & { textos: [si: string, no: string] }) {
  return (
    <button
      type="button"
      className={`etiqueta ruta-estado ${v.activa ? "bien" : "neutra"}${c?.activa !== undefined ? " cambiada" : ""}`}
      disabled={deshabilitado}
      aria-label={`${v.activa ? "Desactivar" : "Activar"} ${de}`}
      title={`${v.activa ? "Desactivar" : "Activar"} ${de}`}
      onClick={() => onCambio({ activa: !v.activa })}
    >
      {v.activa ? textos[0] : textos[1]}
    </button>
  );
}

/** Un día de la semana (1 = lunes … 7 = domingo) */
export function DiaRuta({ f, v, onCambio, deshabilitado, de, dia, children }: Omit<ControlRuta, "c"> & { dia: number; children: ReactNode }) {
  const si = v.frecuencia.includes(dia);
  const nombre = DIAS_LARGOS[dia - 1];
  return (
    <button
      type="button"
      className={`ruta-dia${si ? " si" : ""}${si !== f.frecuencia.includes(dia) ? " cambiada" : ""}`}
      disabled={deshabilitado}
      aria-pressed={si}
      aria-label={`${si ? "Quitar" : "Poner"} el ${nombre} en ${de}`}
      title={`${si ? "Reparte" : "No reparte"} el ${nombre}: clic para cambiarlo`}
      onClick={() => onCambio({ frecuencia: si ? v.frecuencia.filter((d) => d !== dia) : [...v.frecuencia, dia].sort((a, b) => a - b) })}
    >
      {children}
    </button>
  );
}

export function MillaRuta({ v, c, onCambio, deshabilitado, de }: Omit<ControlRuta, "f">) {
  const una = v.ultimaMilla === 1;
  return (
    <div className={`ruta-milla${c?.ultimaMilla !== undefined || c?.formato !== undefined ? " cambiada" : ""}`}>
      <input
        className="g12-input num"
        type="number"
        min={0}
        max={999}
        value={v.ultimaMilla}
        disabled={deshabilitado}
        aria-label={`Última milla de ${de}`}
        onChange={(e) => onCambio({ ultimaMilla: Math.max(0, Math.min(999, Math.trunc(Number(e.target.value) || 0))) })}
      />
      <Desplegable
        mini
        ancho={110}
        valor={String(v.formato?.id ?? 1)}
        etiqueta={`Unidad de la última milla de ${de}`}
        deshabilitado={deshabilitado}
        onCambio={(x) => onCambio({ formato: x === "2" ? 2 : 1 })}
        opciones={[
          { valor: "1", texto: una ? "día" : "días" },
          { valor: "2", texto: una ? "hora" : "horas" },
        ]}
      />
    </div>
  );
}

export function VolumenRuta({ v, c, onCambio, deshabilitado, de, tamanos }: Omit<ControlRuta, "f"> & { tamanos: TamanoBulto[] }) {
  const alReves = !!c && volumenAlReves(v, tamanos);
  const opciones = tamanos.map((t) => ({ valor: t.id, texto: t.nombre }));
  const extremo = (campo: "volumenMin" | "volumenMax", vacio: string) => {
    const t = v[campo];
    return (
      <span className={c?.[campo] !== undefined ? "cambiada" : ""}>
        <Desplegable
          mini
          ancho={170}
          valor={t?.id ?? null}
          actual={t ? { valor: t.id, texto: t.nombre } : null}
          vacio={vacio}
          etiqueta={`Volumen ${vacio.toLowerCase()} de ${de}`}
          deshabilitado={deshabilitado || !tamanos.length}
          onCambio={(x) => onCambio({ [campo]: x })}
          opciones={opciones}
        />
      </span>
    );
  };
  return (
    <div className={`ruta-vol${alReves ? " mal" : ""}`}>
      <div className="ruta-vol-elige">
        {extremo("volumenMin", "Mínimo")}
        <span className="tenue-celda">→</span>
        {extremo("volumenMax", "Máximo")}
      </div>
      <BarraVolumen v={v} tamanos={tamanos} />
      {alReves && <small className="ruta-vol-aviso">El mínimo es mayor que el máximo</small>}
    </div>
  );
}

/** Qué tamaños cubre el rango, entre todos los estándar (Free Shipping, el primero) */
function BarraVolumen({ v, tamanos }: { v: RutaDistrito; tamanos: TamanoBulto[] }) {
  const desde = ordenDe(tamanos, v.volumenMin?.id);
  const hasta = ordenDe(tamanos, v.volumenMax?.id);
  if (!tamanos.length || desde === null || hasta === null) return null;
  return (
    <span className="ruta-vol-barra" aria-hidden title={tamanos.map((t) => t.nombre).join(" · ")}>
      {tamanos.map((t) => {
        const o = t.orden ?? 0;
        return <i key={t.id} className={o >= desde && o <= hasta ? "si" : ""} />;
      })}
    </span>
  );
}

/** La barra de abajo con lo que está sin guardar; `cuantos`: «2 distritos» */
export function BarraPendientes({ hay, cuantos, detalle, guardando, bloqueada, onDescartar, onGuardar }: { hay: boolean; cuantos: string; detalle?: string | null; guardando: boolean; bloqueada: boolean; onDescartar: () => void; onGuardar: () => void }) {
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className={`pendientes${hay ? "" : " cerrado"}`} role="region" aria-label="Cambios sin guardar">
      <span>{guardando ? `Guardando ${cuantos} en Ripley…` : `${cuantos} sin guardar${detalle ? ` · ${detalle}` : ""}`}</span>
      <button className="btn fantasma chico" disabled={guardando} onClick={onDescartar}>
        Descartar
      </button>
      <button className="btn primario chico" disabled={guardando || bloqueada} onClick={onGuardar}>
        {guardando ? <span className="giro-chico" /> : null}
        {guardando ? "Guardando…" : `Guardar ${cuantos}`}
      </button>
    </div>,
    document.body,
  );
}
