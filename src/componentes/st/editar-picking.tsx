"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useCambiosSinGuardar } from "@/componentes/cambios-sin-guardar";
import { Flotante, navegarConFlechas } from "@/componentes/flotante";
import { Icono } from "@/componentes/icono";
import { ddmm, diaSemana, filtrar } from "@/componentes/st/vistas";
import {
  reporteSt,
  type ActualizacionSt,
  type CambioPickingSt,
  type DiaSt,
  type ReporteSt,
  type TablaPickingSt,
  type TiendaReporteSt,
} from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { nf } from "@/lib/formato";

/*
 * Los días de RT y DT se cambian desde el reporte, con el clic derecho:
 * - en el día de una tienda: su asignado, o activarlo o desactivarlo;
 * - en la fecha de la columna: activarla en todas las tiendas (las que se ven).
 * Va a Ripley por el backend, que corrige el reporte guardado: los paneles
 * abiertos lo vuelven a pedir.
 *
 * Cada cambio se queda sin guardar: la tabla enseña el día como quedaría,
 * marcado, y el menú parte de ahí. «Guardar» los manda todos juntos.
 */

/** Lo que las tablas llaman al hacer clic derecho */
export interface MenuPickingSt {
  alDia: (
    t: TiendaReporteSt,
    i: number,
  ) => (e: MouseEvent<HTMLElement>) => void;
  alaFecha: (i: number) => (e: MouseEvent<HTMLElement>) => void;
  /** Si el día de la tienda tiene un cambio sin guardar (para marcarlo) */
  pendiente: (codigo: string, i: number) => boolean;
}

/** Un cambio sin guardar: el de la API y su tabla */
type PendienteSt = CambioPickingSt & { tabla: TablaPickingSt };
const claveSt = (tabla: string, codigo: string, fecha: string) => `${tabla}|${codigo}|${fecha}`;

/** El día como quedaría con el cambio */
function conCambio(d: DiaSt, c: Pick<CambioPickingSt, "asignado" | "activa">): DiaSt {
  const asignado = c.asignado ?? d.asignado;
  return {
    ...d,
    asignado,
    activa: c.activa ?? d.activa,
    disponible: asignado - d.utilizado,
    porcentaje: asignado ? Math.round((d.utilizado / asignado) * 100) : null,
  };
}

/** Los totales de una fecha, de los días abiertos (como en el backend) */
function totalizar(fechas: string[], filas: (DiaSt | null | undefined)[][]) {
  return fechas.map((fecha, i) => {
    let asignado = 0;
    let utilizado = 0;
    let abiertas = 0;
    for (const f of filas) {
      const d = f[i];
      if (!d?.activa) continue;
      asignado += d.asignado;
      utilizado += d.utilizado;
      abiertas++;
    }
    return {
      fecha,
      asignado,
      utilizado,
      disponible: asignado - utilizado,
      porcentaje: asignado > 0 ? Math.round((utilizado / asignado) * 100) : null,
      abiertas,
    };
  });
}

/** El reporte (el de `dePicking`) como quedaría con los cambios sin guardar de la tabla */
function previa(r: ReporteSt | null, tabla: TablaPickingSt | null, lista: PendienteSt[]): ReporteSt | null {
  const mios = new Map(lista.filter((c) => c.tabla === tabla).map((c) => [claveSt(c.tabla, c.codigo, c.fecha), c]));
  if (!r || !tabla || !mios.size) return r;
  const fechas = r.parametros.fechas;
  const grupos = r.grupos.map((g) => {
    const tiendas = g.tiendas.map((t) => {
      const a = t[tabla];
      if (!a) return t;
      const dias = a.dias.map((d, i) => {
        const c = d && mios.get(claveSt(tabla, t.codigo, fechas[i]));
        return c ? conCambio(d, c) : d;
      });
      return { ...t, [tabla]: { ...a, dias } };
    });
    const totales = totalizar(
      fechas,
      tiendas.map((t) => t[tabla]?.dias ?? []),
    );
    return { ...g, tiendas, totales: { ...g.totales, [tabla]: totales } };
  });
  const totales = totalizar(
    fechas,
    grupos.flatMap((g) => g.tiendas.map((t) => t[tabla]?.dias ?? [])),
  );
  return { ...r, grupos, totales: { ...r.totales, [tabla]: totales } };
}

interface TiendaDia {
  codigo: string;
  nombre: string;
  dia: DiaSt | null;
}
type Objetivo =
  | ({ tipo: "dia"; fecha: string } & TiendaDia)
  | { tipo: "fecha"; fecha: string; tiendas: TiendaDia[] };

const SERVICIO: Record<TablaPickingSt, string> = {
  pickingRt: "RT",
  pickingDt: "DT",
};
export const nombreDia = (f: string) => `${diaSemana(f)} ${ddmm(f)}`;
/** Más utilizado que asignado: así Ripley no lo enciende */
const enNegativo = (d: DiaSt) => d.asignado < d.utilizado;

export function useMenuPicking({
  pais,
  tabla,
  r,
  filtro,
  ocupado,
  yo,
}: {
  pais: Pais;
  /** null fuera de RT y DT: sin menú */
  tabla: TablaPickingSt | null;
  r: ReporteSt | null;
  filtro: string;
  /** Lo que está en curso en el país: se puede preparar, y se guarda cuando termine */
  ocupado: ActualizacionSt | null;
  /** El correo de quien mira: lo suyo se dice «Estás…» */
  yo: string | null;
}) {
  const cliente = useQueryClient();
  const ancla = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [obj, setObj] = useState<Objetivo | null>(null);
  const [asignado, setAsignado] = useState<string | null>(null);
  // El formulario del asignado también activa el día (uno en negativo, que Ripley no enciende así)
  const [yActivar, setYActivar] = useState(false);
  const cambios = useCambiosSinGuardar<PendienteSt>({
    ocupado,
    yo,
    mandar: async (tanda) => {
      await reporteSt.editarPicking(
        pais,
        tanda[0].tabla,
        tanda.map(({ codigo, fecha, asignado, activa }) => ({ codigo, fecha, asignado, activa })),
      );
      await cliente.invalidateQueries({ queryKey: ["st-estado", pais] });
    },
    claves: (c) => [claveSt(c.tabla, c.codigo, c.fecha)],
    grupo: (c) => c.tabla,
  });
  const { lista, setLista } = cambios;
  // Los días como están en el reporte, para saber si un cambio deja el día como estaba
  const originales = useMemo(() => {
    const m = new Map<string, DiaSt>();
    if (!r || !tabla) return m;
    for (const t of r.grupos.flatMap((g) => g.tiendas))
      t[tabla]?.dias.forEach((d, i) => d && m.set(claveSt(tabla, t.codigo, r.parametros.fechas[i]), d));
    return m;
  }, [r, tabla]);
  const rPrevia = useMemo(() => previa(r, tabla, cambios.vista), [r, tabla, cambios.vista]);
  const pendientes = useMemo(() => new Map(lista.map((c) => [claveSt(c.tabla, c.codigo, c.fecha), c])), [lista]);
  const bloqueado = cambios.guardando;

  const editando = asignado !== null;
  const cerrar = () => {
    setObj(null);
    setAsignado(null);
    setYActivar(false);
  };

  // El día o la fecha del menú se queda marcado mientras está abierto
  useEffect(() => {
    const el = ancla.current;
    if (!obj || !el) return;
    el.classList.add("st-menu-sobre");
    const t = setTimeout(
      () =>
        panel.current
          ?.querySelector<HTMLElement>("input, .item:not(:disabled)")
          ?.focus({ preventScroll: true }),
      40,
    );
    return () => {
      el.classList.remove("st-menu-sobre");
      clearTimeout(t);
    };
  }, [obj, editando]);

  const abrir = (e: MouseEvent<HTMLElement>, o: Objetivo) => {
    e.preventDefault();
    ancla.current = e.currentTarget;
    setAsignado(null);
    setYActivar(false);
    setObj(o);
  };

  const menu: MenuPickingSt | undefined =
    tabla && rPrevia
      ? {
          alDia: (t, i) => (e) =>
            abrir(e, {
              tipo: "dia",
              codigo: t.codigo,
              nombre: t.nombre,
              fecha: rPrevia.parametros.fechas[i],
              dia: t[tabla]?.dias[i] ?? null,
            }),
          alaFecha: (i) => (e) =>
            abrir(e, {
              tipo: "fecha",
              fecha: rPrevia.parametros.fechas[i],
              tiendas: filtrar(rPrevia, filtro)
                .flatMap((g) => g.tiendas)
                .map((t) => ({
                  codigo: t.codigo,
                  nombre: t.nombre,
                  dia: t[tabla]?.dias[i] ?? null,
                })),
            }),
          pendiente: (codigo, i) => pendientes.has(claveSt(tabla, codigo, rPrevia.parametros.fechas[i])),
        }
      : undefined;

  /**
   * Deja los cambios sin guardar. Uno sobre un día que ya tenía otro se
   * junta con él, y si el día queda como estaba, deja de estar pendiente.
   */
  const agregar = (nuevos: CambioPickingSt[]) => {
    if (!tabla) return;
    setLista((xs) => {
      const salida = [...xs];
      for (const c of nuevos) {
        const k = claveSt(tabla, c.codigo, c.fecha);
        const i = salida.findIndex((x) => claveSt(x.tabla, x.codigo, x.fecha) === k);
        const junto: PendienteSt = { ...(i >= 0 ? salida[i] : { tabla, codigo: c.codigo, fecha: c.fecha }), ...c };
        const o = originales.get(k);
        if (o && junto.asignado === o.asignado) delete junto.asignado;
        if (o && junto.activa === o.activa) delete junto.activa;
        const vacio = junto.asignado === undefined && junto.activa === undefined;
        if (i >= 0) salida.splice(i, 1);
        if (!vacio) salida.push(junto);
      }
      return salida;
    });
    cerrar();
  };
  const quitar = (codigo: string, fecha: string) => {
    if (!tabla) return;
    setLista((xs) => xs.filter((x) => claveSt(x.tabla, x.codigo, x.fecha) !== claveSt(tabla, codigo, fecha)));
  };

  /**
   * Activa o desactiva la fecha en todas las tiendas (las que se ven). Ripley
   * no enciende un día en negativo (más utilizado que asignado): a esos se les
   * sube antes el asignado a lo utilizado (lo dice el menú).
   */
  const cambiarTodas = (o: Extract<Objetivo, { tipo: "fecha" }>, activar: boolean) =>
    agregar(
      o.tiendas
        .filter((t) => t.dia && t.dia.activa !== activar)
        .map((t) =>
          activar && enNegativo(t.dia!)
            ? { codigo: t.codigo, fecha: o.fecha, asignado: t.dia!.utilizado, activa: true }
            : { codigo: t.codigo, fecha: o.fecha, activa: activar },
        ),
    );

  /** Lo que tiene sin guardar el día del menú, dicho corto, con cómo estaba */
  const pendienteDe = (codigo: string, fecha: string) => {
    const c = tabla ? pendientes.get(claveSt(tabla, codigo, fecha)) : undefined;
    if (!c || !tabla) return null;
    const o = originales.get(claveSt(tabla, codigo, fecha));
    return [
      c.asignado !== undefined ? `asignado ${o ? `${nf(o.asignado)} → ` : ""}${nf(c.asignado)}` : null,
      c.activa !== undefined ? (c.activa ? "activar" : "desactivar") : null,
    ]
      .filter(Boolean)
      .join(" y ");
  };

  const n = asignado === null ? NaN : Number(asignado);
  const valido =
    asignado !== null &&
    asignado.trim() !== "" &&
    Number.isInteger(n) &&
    n >= 0 &&
    // Para activarlo, que no quede en negativo
    !(yActivar && obj?.tipo === "dia" && obj.dia && n < obj.dia.utilizado);

  const contenido =
    !obj || !tabla ? null : obj.tipo === "dia" ? (
      <>
        <div className="st-mp-cab">
          <b>
            {obj.codigo} · {obj.nombre}
          </b>
          <small>
            Picking {SERVICIO[tabla]} · {nombreDia(obj.fecha)}
          </small>
        </div>
        {!obj.dia ? (
          <p className="st-mp-nota">
            Ripley no tiene este día en la agenda: no hay nada que cambiar.
          </p>
        ) : (
          <>
            <p className="st-mp-estado">
              Asignado <b>{nf(obj.dia.asignado)}</b> · Utilizado{" "}
              <b>{nf(obj.dia.utilizado)}</b> ·{" "}
              <span className={obj.dia.activa ? "si" : "no"}>
                {obj.dia.activa ? "Activo" : "Desactivado"}
              </span>
              {enNegativo(obj.dia) && (
                <>
                  {" "}
                  ·{" "}
                  <span className="no">
                    En negativo ({nf(obj.dia.disponible)})
                  </span>
                </>
              )}
            </p>
            {pendienteDe(obj.codigo, obj.fecha) && (
              <p className="st-mp-pendiente">
                <span>
                  Sin guardar: <b>{pendienteDe(obj.codigo, obj.fecha)}</b>
                </span>
                <button
                  type="button"
                  className="btn fantasma chico"
                  onClick={() => {
                    quitar(obj.codigo, obj.fecha);
                    cerrar();
                  }}
                >
                  Quitar
                </button>
              </p>
            )}
            {asignado === null ? (
              <button
                type="button"
                role="menuitem"
                className="item"
                disabled={bloqueado}
                onClick={() => {
                  setYActivar(false);
                  setAsignado(String(obj.dia!.asignado));
                }}
              >
                <Icono nombre="lapiz" />
                <span>
                  <b>Cambiar el asignado</b>
                  <small>Ahora es {nf(obj.dia.asignado)}</small>
                </span>
              </button>
            ) : (
              <form
                className="st-mp-form"
                onSubmit={(ev) => {
                  ev.preventDefault();
                  if (!valido || bloqueado) return;
                  agregar([
                    {
                      codigo: obj.codigo,
                      fecha: obj.fecha,
                      asignado: n,
                      ...(yActivar ? { activa: true } : {}),
                    },
                  ]);
                }}
              >
                <label htmlFor="st-mp-asignado">
                  {yActivar
                    ? `Asignado para activarlo (${nf(obj.dia.utilizado)} o más)`
                    : "Asignado nuevo"}
                </label>
                <div className="st-mp-fila">
                  <input
                    id="st-mp-asignado"
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    value={asignado}
                    onChange={(ev) => setAsignado(ev.target.value)}
                  />
                  <button
                    type="submit"
                    className="btn primario chico"
                    disabled={
                      !valido ||
                      bloqueado ||
                      (!yActivar && n === obj.dia.asignado)
                    }
                  >
                    {yActivar ? "Cambiar y activar" : "Cambiar"}
                  </button>
                </div>
                {yActivar ? (
                  <small className="st-mp-aviso">
                    En negativo Ripley no lo activa: al guardar, primero va
                    el asignado y después se activa.
                  </small>
                ) : (
                  valido &&
                  n < obj.dia.utilizado && (
                    <small className="st-mp-aviso">
                      Queda por debajo de lo utilizado ({nf(obj.dia.utilizado)}
                      ).
                    </small>
                  )
                )}
              </form>
            )}
            {!yActivar && (
              <button
                type="button"
                role="menuitem"
                className="item"
                disabled={bloqueado}
                onClick={() => {
                  // En negativo, antes hay que subir el asignado: se abre el formulario
                  if (!obj.dia!.activa && enNegativo(obj.dia!)) {
                    setYActivar(true);
                    setAsignado(String(obj.dia!.utilizado));
                    return;
                  }
                  agregar([
                    {
                      codigo: obj.codigo,
                      fecha: obj.fecha,
                      activa: !obj.dia!.activa,
                    },
                  ]);
                }}
              >
                <Icono nombre={obj.dia.activa ? "quitar" : "check"} />
                <span>
                  <b>
                    {obj.dia.activa ? "Desactivar el día" : "Activar el día"}
                  </b>
                  <small>
                    {obj.dia.activa
                        ? "Deja de tomar pedidos ese día"
                        : enNegativo(obj.dia)
                          ? `Está en negativo: primero hay que subir el asignado a ${nf(obj.dia.utilizado)} o más`
                          : "Vuelve a tomar pedidos ese día"}
                  </small>
                </span>
              </button>
            )}
          </>
        )}
      </>
    ) : (
      (() => {
        const negativas = obj.tiendas.filter(
          (t) => t.dia && !t.dia.activa && enNegativo(t.dia),
        ).length;
        const cerradas = obj.tiendas.filter((t) => t.dia && !t.dia.activa);
        const activas = obj.tiendas.filter((t) => t.dia?.activa).length;
        const sinDia = obj.tiendas.filter((t) => !t.dia).length;
        return (
          <>
            <div className="st-mp-cab">
              <b>{nombreDia(obj.fecha)}</b>
              <small>
                Picking {SERVICIO[tabla]} ·{" "}
                {filtro.trim()
                  ? `las ${obj.tiendas.length} tiendas que se ven`
                  : `${obj.tiendas.length} tiendas`}
              </small>
            </div>
            <p className="st-mp-estado">
              <span className="si">
                {activas} {activas === 1 ? "activa" : "activas"}
              </span>{" "}
              ·{" "}
              <span className="no">
                {cerradas.length}{" "}
                {cerradas.length === 1 ? "desactivada" : "desactivadas"}
              </span>
              {sinDia ? ` · ${sinDia} sin el día en Ripley` : ""}
            </p>
            <button
              type="button"
              role="menuitem"
              className="item"
              disabled={!cerradas.length || bloqueado}
              onClick={() => cambiarTodas(obj, true)}
            >
              <Icono nombre="check" />
              <span>
                <b>
                  {filtro.trim()
                    ? "Activar en las tiendas que se ven"
                    : "Activar en todas las tiendas"}
                </b>
                <small>
                  {!cerradas.length
                    ? "Ya está activo en todas"
                    : `${cerradas.length > 1 ? `Se activan las ${cerradas.length} desactivadas` : "Se activa la desactivada"}${negativas ? ` (${negativas} en negativo: antes se les sube el asignado a lo utilizado)` : ""}; las demás quedan igual`}
                </small>
              </span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="item"
              disabled={!activas || bloqueado}
              onClick={() => cambiarTodas(obj, false)}
            >
              <Icono nombre="quitar" />
              <span>
                <b>
                  {filtro.trim()
                    ? "Desactivar en las tiendas que se ven"
                    : "Desactivar en todas las tiendas"}
                </b>
                <small>
                  {!activas
                    ? "Ya está desactivado en todas"
                    : `${activas > 1 ? `Se desactivan las ${activas} activas` : "Se desactiva la activa"}; dejan de tomar pedidos ese día`}
                </small>
              </span>
            </button>
          </>
        );
      })()
    );

  const vista = (
    <Flotante
      key={obj ? `${obj.fecha}|${obj.tipo === "dia" ? obj.codigo : "*"}` : "-"}
      abierto={!!obj}
      onCerrar={cerrar}
      ancla={ancla}
      clase="panel-menu"
      ancho={300}
    >
      <div
        ref={panel}
        role="menu"
        className="menu-flotante st-menu-picking"
        onKeyDown={(ev) => navegarConFlechas(ev, ".item")}
      >
        {ocupado && obj && (
          <p className="st-mp-ocupado" role="status">
            <span className="giro-chico" aria-hidden="true" />
            {`${ocupado.usuarioEmail === yo ? "Estás" : `${ocupado.usuarioEmail ?? "Alguien"} está`} ${ocupado.tipo === "cambio" ? "cambiando días del picking" : "actualizando el reporte"}: puedes preparar cambios; se guardan cuando termine.`}
          </p>
        )}
        {contenido}
      </div>
    </Flotante>
  );

  return {
    menu,
    /** El reporte como quedaría con los cambios sin guardar: el que enseñan las tablas */
    r: rPrevia,
    vista: (
      <>
        {vista}
        {cambios.barra}
      </>
    ),
  };
}
