"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Flotante, navegarConFlechas } from "@/componentes/flotante";
import { Icono } from "@/componentes/icono";
import { useNotificar } from "@/componentes/notas";
import { usePreguntar } from "@/componentes/preguntar";
import { ddmm, diaSemana, filtrar } from "@/componentes/st/vistas";
import {
  reporteSt,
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
 */

/** Lo que las tablas llaman al hacer clic derecho */
export interface MenuPickingSt {
  alDia: (
    t: TiendaReporteSt,
    i: number,
  ) => (e: MouseEvent<HTMLElement>) => void;
  alaFecha: (i: number) => (e: MouseEvent<HTMLElement>) => void;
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

export function useMenuPicking({
  pais,
  tabla,
  r,
  filtro,
}: {
  pais: Pais;
  /** null fuera de RT y DT: sin menú */
  tabla: TablaPickingSt | null;
  r: ReporteSt | null;
  filtro: string;
}) {
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const cliente = useQueryClient();
  const ancla = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [obj, setObj] = useState<Objetivo | null>(null);
  const [asignado, setAsignado] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const editando = asignado !== null;
  const cerrar = () => {
    setObj(null);
    setAsignado(null);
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
    setObj(o);
  };

  const menu: MenuPickingSt | undefined =
    tabla && r
      ? {
          alDia: (t, i) => (e) =>
            abrir(e, {
              tipo: "dia",
              codigo: t.codigo,
              nombre: t.nombre,
              fecha: r.parametros.fechas[i],
              dia: t[tabla]?.dias[i] ?? null,
            }),
          alaFecha: (i) => (e) =>
            abrir(e, {
              tipo: "fecha",
              fecha: r.parametros.fechas[i],
              tiendas: filtrar(r, filtro)
                .flatMap((g) => g.tiendas)
                .map((t) => ({
                  codigo: t.codigo,
                  nombre: t.nombre,
                  dia: t[tabla]?.dias[i] ?? null,
                })),
            }),
        }
      : undefined;

  /** Manda los cambios y cuenta cómo salieron */
  const enviar = async (cambios: CambioPickingSt[], hecho: string) => {
    if (!tabla) return;
    setGuardando(true);
    try {
      const x = await reporteSt.editarPicking(pais, tabla, cambios);
      const fallas = x.resultados.filter((y) => !y.ok);
      if (x.cambiados)
        notificar(
          hecho,
          fallas.length
            ? `${x.cambiados} de ${x.resultados.length} tiendas cambiadas en Ripley.`
            : x.cambiados > 1
              ? `Cambiado en Ripley en ${x.cambiados} tiendas.`
              : "Cambiado en Ripley.",
          fallas.length ? "alerta" : "bien",
        );
      if (fallas.length)
        notificar(
          fallas.length === 1
            ? "Un día no se cambió"
            : `${fallas.length} días no se cambiaron`,
          fallas
            .slice(0, 3)
            .map((f) => `${f.codigo}: ${f.error}`)
            .join(" · ") + (fallas.length > 3 ? " …" : ""),
          "mal",
        );
      cerrar();
      await cliente.invalidateQueries({ queryKey: ["st-estado", pais] });
    } catch (e) {
      notificar("No se pudo cambiar el picking", (e as Error).message, "mal");
    } finally {
      setGuardando(false);
    }
  };

  const activarTodas = async (o: Extract<Objetivo, { tipo: "fecha" }>) => {
    if (!tabla) return;
    const cerradas = o.tiendas.filter((t) => t.dia && !t.dia.activa);
    cerrar();
    const nombres = cerradas.map((t) => `${t.codigo} ${t.nombre}`);
    if (
      !(await preguntar(
        `Activar el ${nombreDia(o.fecha)} en ${cerradas.length === 1 ? "1 tienda" : `${cerradas.length} tiendas`}`,
        [
          `Se activa en Ripley el picking ${SERVICIO[tabla]} de ${nombres.slice(0, 8).join(", ")}${nombres.length > 8 ? ` y ${nombres.length - 8} más` : ""}.`,
          "Las que ya lo tienen activo no se tocan.",
        ],
        { si: `Activar ${cerradas.length}`, no: "Cancelar" },
      ))
    )
      return;
    if (cerradas.length > 1)
      notificar(
        `Activando el ${nombreDia(o.fecha)}…`,
        `${cerradas.length} tiendas en Ripley; puede tardar un poco.`,
        "primario",
      );
    await enviar(
      cerradas.map((t) => ({ codigo: t.codigo, fecha: o.fecha, activa: true })),
      `${nombreDia(o.fecha)} activado`,
    );
  };

  const n = asignado === null ? NaN : Number(asignado);
  const valido =
    asignado !== null &&
    asignado.trim() !== "" &&
    Number.isInteger(n) &&
    n >= 0;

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
            </p>
            {asignado === null ? (
              <button
                type="button"
                role="menuitem"
                className="item"
                disabled={guardando}
                onClick={() => setAsignado(String(obj.dia!.asignado))}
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
                  if (!valido || guardando) return;
                  void enviar(
                    [{ codigo: obj.codigo, fecha: obj.fecha, asignado: n }],
                    `Asignado de ${obj.codigo} el ${nombreDia(obj.fecha)}: ${nf(n)}`,
                  );
                }}
              >
                <label htmlFor="st-mp-asignado">Asignado nuevo</label>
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
                    disabled={!valido || guardando || n === obj.dia.asignado}
                  >
                    {guardando ? "Guardando…" : "Guardar"}
                  </button>
                </div>
                {valido && n < obj.dia.utilizado && (
                  <small className="st-mp-aviso">
                    Queda por debajo de lo utilizado ({nf(obj.dia.utilizado)}).
                  </small>
                )}
              </form>
            )}
            <button
              type="button"
              role="menuitem"
              className="item"
              disabled={guardando}
              onClick={() =>
                void enviar(
                  [
                    {
                      codigo: obj.codigo,
                      fecha: obj.fecha,
                      activa: !obj.dia!.activa,
                    },
                  ],
                  `${obj.codigo} ${obj.dia!.activa ? "desactivado" : "activado"} el ${nombreDia(obj.fecha)}`,
                )
              }
            >
              <Icono nombre={obj.dia.activa ? "quitar" : "check"} />
              <span>
                <b>{obj.dia.activa ? "Desactivar el día" : "Activar el día"}</b>
                <small>
                  {guardando
                    ? "Guardando en Ripley…"
                    : obj.dia.activa
                      ? "Deja de tomar pedidos ese día"
                      : "Vuelve a tomar pedidos ese día"}
                </small>
              </span>
            </button>
          </>
        )}
      </>
    ) : (
      (() => {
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
              disabled={!cerradas.length || guardando}
              onClick={() => void activarTodas(obj)}
            >
              <Icono nombre="check" />
              <span>
                <b>
                  {filtro.trim()
                    ? "Activar en las tiendas que se ven"
                    : "Activar en todas las tiendas"}
                </b>
                <small>
                  {cerradas.length > 1
                    ? `Se activan las ${cerradas.length} desactivadas; las demás quedan igual`
                    : cerradas.length
                      ? "Se activa la desactivada; las demás quedan igual"
                      : "Ya está activo en todas"}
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
        {contenido}
      </div>
    </Flotante>
  );

  return { menu, vista };
}
