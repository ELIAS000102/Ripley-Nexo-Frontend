"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useCambiosSinGuardar } from "@/componentes/cambios-sin-guardar";
import { Flotante, navegarConFlechas } from "@/componentes/flotante";
import { Icono } from "@/componentes/icono";
import { nombreDia } from "@/componentes/st/editar-picking";
import {
  reporteCds,
  type ActualizacionCds,
  type CambioPickingCds,
  type CdReporte,
  type OtroReporteEnCurso,
  type RegistroCd,
  type ReporteCds,
} from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { nf } from "@/lib/formato";

/*
 * Los días del picking de los CDs se cambian desde el reporte, con el clic
 * derecho, como RT y DT en el ST:
 * - en el día de una jornada: su capacidad (fijarla, sumarle o reasignarla a
 *   otra jornada del mismo día), o activarlo o desactivarlo;
 * - en el total del CD: activar o desactivar todas sus jornadas de esa fecha.
 *
 * Una capacidad que queda en negativo (por debajo de lo utilizado) desactiva
 * el día sola, y un día en negativo no se activa, ni uno a uno ni en masa.
 * Va a Ripley por el backend, que corrige el reporte guardado: los paneles
 * abiertos lo vuelven a pedir.
 *
 * Cada cambio se queda sin guardar: la tabla enseña el día como quedaría,
 * marcado, y el menú parte de ahí. «Guardar» los manda todos juntos.
 */

/** Lo que la tabla llama al hacer clic derecho */
export interface MenuPickingCds {
  alDia: (cd: CdReporte, jornada: string, fecha: string) => (e: MouseEvent<HTMLElement>) => void;
  alTotal: (cd: CdReporte, fecha: string) => (e: MouseEvent<HTMLElement>) => void;
  /** Si el día de la jornada tiene un cambio sin guardar (para marcarlo) */
  pendiente: (cd: string, jornada: string, fecha: string) => boolean;
}

type Objetivo =
  | { tipo: "dia"; cd: CdReporte; jornada: string; fecha: string; reg: RegistroCd | null; otras: RegistroCd[] }
  | { tipo: "total"; cd: CdReporte; fecha: string; regs: RegistroCd[] };
type Modo = "fijar" | "sumar" | "reasignar";

/** La clave de las celdas de un día (`*` en la jornada: las del total), para marcarlas */
export const celdaCds = (cd: string, jornada: string, fecha: string) => `${cd}|${jornada}|${fecha}`;
const nombreCd = (cd: CdReporte) => cd.alias?.[0] || cd.nombre || cd.code;
/** Más utilizado que capacidad: así no se activa */
export const enNegativo = (x: Pick<RegistroCd, "asignado" | "utilizado">) => x.asignado < x.utilizado;
/** Los días (celdas) que toca un cambio: el suyo y, al reasignar, el de la otra jornada */
const celdasDe = (c: CambioPickingCds) =>
  [c.jornada, ...(c.reasignar ? [c.reasignar.jornada] : [])].map((j) => celdaCds(c.cd, j, c.fecha));
const esCapacidad = (c: CambioPickingCds) => c.activa === undefined;
const conCapacidad = (x: RegistroCd, asignado: number): RegistroCd => ({
  ...x,
  asignado,
  // Como el backend: por debajo de lo utilizado, el día se desactiva
  activo: asignado < x.utilizado ? false : x.activo,
  porcentaje: asignado > 0 ? Math.round((x.utilizado / asignado) * 100) : 0,
});

/** Los días como quedarían con los cambios sin guardar, en su orden */
function efectivos(registros: RegistroCd[], lista: CambioPickingCds[]) {
  const m = new Map(registros.map((x) => [celdaCds(x.cd, x.jornada, x.fecha), x]));
  const poner = (k: string, f: (x: RegistroCd) => RegistroCd) => {
    const x = m.get(k);
    if (x) m.set(k, f(x));
  };
  for (const c of lista) {
    const [k, otra] = celdasDe(c);
    if (c.activa !== undefined) poner(k, (x) => ({ ...x, activo: c.activa! }));
    else if (c.asignado !== undefined) poner(k, (x) => conCapacidad(x, c.asignado!));
    else if (c.sumar !== undefined) poner(k, (x) => conCapacidad(x, x.asignado + c.sumar!));
    else if (c.reasignar) {
      poner(k, (x) => conCapacidad(x, x.asignado - c.reasignar!.cantidad));
      poner(otra, (x) => conCapacidad(x, x.asignado + c.reasignar!.cantidad));
    }
  }
  return m;
}

const MODOS: [Modo, string][] = [
  ["fijar", "Cambiar"],
  ["sumar", "Sumar"],
  ["reasignar", "Reasignar"],
];

export function useMenuPickingCds<R extends ReporteCds>({
  pais,
  r,
  ocupado,
  otro,
  yo,
}: {
  pais: Pais;
  r: R | null;
  /** Lo que está en curso en el país: se puede preparar, y se guarda cuando termine */
  ocupado: ActualizacionCds | null;
  /** Otro reporte del país que actualiza quien mira: mientras tanto tampoco */
  otro: OtroReporteEnCurso | null;
  /** El correo de quien mira: lo suyo se dice «Estás…» */
  yo: string | null;
}) {
  const cliente = useQueryClient();
  const ancla = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [obj, setObj] = useState<Objetivo | null>(null);
  const [modo, setModo] = useState<Modo | null>(null);
  const [valor, setValor] = useState("");
  const [destino, setDestino] = useState<string | null>(null);
  const cambios = useCambiosSinGuardar<CambioPickingCds>({
    ocupado,
    yo,
    bloqueo: otro ? `ya estás ${otro.que}: se guarda cuando termine` : null,
    mandar: async (tanda) => {
      await reporteCds.editarPicking(pais, tanda);
      await cliente.invalidateQueries({ queryKey: ["cds-estado", pais] });
    },
    claves: celdasDe,
  });
  const { lista, setLista } = cambios;
  const bloqueado = cambios.guardando;

  // Los días como están en el reporte y como quedarían
  const originales = useMemo(
    () => new Map((r?.registros ?? []).map((x) => [celdaCds(x.cd, x.jornada, x.fecha), x])),
    [r],
  );
  const enVista = cambios.vista;
  const porClave = useMemo(() => efectivos(r?.registros ?? [], enVista), [r, enVista]);
  const rPrevia = useMemo(
    () => (r && enVista.length ? { ...r, registros: r.registros.map((x) => porClave.get(celdaCds(x.cd, x.jornada, x.fecha)) ?? x) } : r),
    [r, enVista, porClave],
  );

  const cerrar = () => {
    setObj(null);
    setModo(null);
  };

  // Las celdas del día (o del total) se quedan marcadas mientras el menú está abierto
  useEffect(() => {
    if (!obj) return;
    const k = celdaCds(obj.cd.code, obj.tipo === "dia" ? obj.jornada : "*", obj.fecha);
    const celdas = [...document.querySelectorAll<HTMLElement>(`[data-cds="${CSS.escape(k)}"]`)];
    celdas.forEach((c, i) => {
      c.classList.add("cds-sobre");
      if (i === 0) c.classList.add("cds-sobre-ini");
      if (i === celdas.length - 1) c.classList.add("cds-sobre-fin");
    });
    const t = setTimeout(
      () => panel.current?.querySelector<HTMLElement>("input, .item:not(:disabled)")?.focus({ preventScroll: true }),
      40,
    );
    return () => {
      celdas.forEach((c) => c.classList.remove("cds-sobre", "cds-sobre-ini", "cds-sobre-fin"));
      clearTimeout(t);
    };
  }, [obj, modo]);

  const abrir = (e: MouseEvent<HTMLElement>, o: Objetivo) => {
    e.preventDefault();
    ancla.current = e.currentTarget;
    setModo(null);
    setValor("");
    setDestino(null);
    setObj(o);
  };

  const menu: MenuPickingCds | undefined = r
    ? {
        alDia: (cd, jornada, fecha) => (e) => {
          const otras = [...porClave.values()].filter(
            (x) => x.cd === cd.code && x.fecha === fecha && x.jornada !== jornada && !x.sinDato,
          );
          abrir(e, { tipo: "dia", cd, jornada, fecha, reg: porClave.get(celdaCds(cd.code, jornada, fecha)) ?? null, otras });
        },
        pendiente: (cd, jornada, fecha) => {
          const k = celdaCds(cd, jornada, fecha);
          return lista.some((c) => celdasDe(c).includes(k));
        },
        alTotal: (cd, fecha) => (e) =>
          abrir(e, {
            tipo: "total",
            cd,
            fecha,
            regs: [...porClave.values()].filter((x) => x.cd === cd.code && x.fecha === fecha && !x.sinDato),
          }),
      }
    : undefined;

  /**
   * Deja los cambios sin guardar. Activar o desactivar reemplaza al que hubiera
   * del mismo día (y si el día queda como está, no queda nada pendiente). Un
   * cambio de capacidad sobre un día que ya tenía otro pasa a capacidades
   * fijas, con lo que se ve en la tabla: así lo que se guarda es lo que se ve.
   */
  const agregar = (nuevos: CambioPickingCds[]) => {
    const registros = r?.registros ?? [];
    setLista((xs) => {
      let salida = [...xs];
      for (const c of nuevos) {
        const ef = efectivos(registros, salida);
        const celdas = celdasDe(c);
        if (c.activa !== undefined) {
          salida = salida.filter((x) => esCapacidad(x) || celdasDe(x)[0] !== celdas[0]);
          if (efectivos(registros, salida).get(celdas[0])?.activo !== c.activa) salida.push(c);
          continue;
        }
        const choca = (x: CambioPickingCds) => esCapacidad(x) && celdasDe(x).some((k) => celdas.includes(k));
        if (!salida.some(choca)) {
          salida.push(c);
          continue;
        }
        const fijas = new Map<string, number>();
        for (const x of salida.filter(choca)) for (const k of celdasDe(x)) fijas.set(k, ef.get(k)!.asignado);
        salida = salida.filter((x) => !choca(x));
        const actual = (k: string) => ef.get(k)!.asignado;
        if (c.asignado !== undefined) fijas.set(celdas[0], c.asignado);
        else if (c.sumar !== undefined) fijas.set(celdas[0], actual(celdas[0]) + c.sumar);
        else if (c.reasignar) {
          fijas.set(celdas[0], actual(celdas[0]) - c.reasignar.cantidad);
          fijas.set(celdas[1], actual(celdas[1]) + c.reasignar.cantidad);
        }
        for (const [k, asignado] of fijas) {
          const o = originales.get(k);
          if (!o) continue;
          const otraCapacidad = salida.some((x) => esCapacidad(x) && celdasDe(x).includes(k));
          if (o.asignado === asignado && !otraCapacidad) continue;
          salida.push({ cd: o.cd, jornada: o.jornada, fecha: o.fecha, asignado });
        }
      }
      return salida;
    });
    cerrar();
  };

  /** Lo que tiene sin guardar un día, dicho corto */
  const sinGuardar = (cd: string, jornada: string, fecha: string) => {
    const k = celdaCds(cd, jornada, fecha);
    const suyos = lista.filter((c) => celdasDe(c).includes(k));
    if (!suyos.length) return null;
    const o = originales.get(k);
    return suyos
      .map((c) =>
        c.activa !== undefined
          ? c.activa
            ? "activar"
            : "desactivar"
          : c.asignado !== undefined
            ? `capacidad ${o ? `${nf(o.asignado)} → ` : ""}${nf(c.asignado)}`
            : c.sumar !== undefined
              ? `sumar ${nf(c.sumar)}`
              : c.reasignar && c.jornada === jornada
                ? `reasignar ${nf(c.reasignar.cantidad)} a ${c.reasignar.jornada}`
                : `recibe ${nf(c.reasignar!.cantidad)} de ${c.jornada}`,
      )
      .join(" y ");
  };
  const quitar = (cd: string, jornada: string, fecha: string) => {
    const k = celdaCds(cd, jornada, fecha);
    setLista((xs) => xs.filter((c) => !celdasDe(c).includes(k)));
    cerrar();
  };

  /** Activa o desactiva todas las jornadas del CD en la fecha. Las que están en negativo no se activan */
  const cambiarTodas = (o: Extract<Objetivo, { tipo: "total" }>, activar: boolean) =>
    agregar(
      o.regs
        .filter((x) => x.activo !== activar && !(activar && enNegativo(x)))
        .map((x) => ({ cd: o.cd.code, jornada: x.jornada, fecha: o.fecha, activa: activar })),
    );

  const contenido = !obj ? null : obj.tipo === "dia" ? (
    <MenuDia
      o={obj}
      modo={modo}
      setModo={(m) => {
        setModo(m);
        setValor(m === "fijar" && obj.reg ? String(obj.reg.asignado) : "");
        setDestino(m === "reasignar" && obj.otras.length === 1 ? obj.otras[0].jornada : null);
      }}
      valor={valor}
      setValor={setValor}
      destino={destino}
      setDestino={setDestino}
      bloqueado={bloqueado}
      enviar={(c) => agregar([c])}
      sinGuardar={sinGuardar(obj.cd.code, obj.jornada, obj.fecha)}
      quitar={() => quitar(obj.cd.code, obj.jornada, obj.fecha)}
    />
  ) : (
    <MenuTotal o={obj} bloqueado={bloqueado} cambiar={(activar) => cambiarTodas(obj, activar)} />
  );

  const vista = (
    <Flotante
      key={obj ? `${obj.fecha}|${obj.cd.code}|${obj.tipo === "dia" ? obj.jornada : "*"}` : "-"}
      abierto={!!obj}
      onCerrar={cerrar}
      ancla={ancla}
      clase="panel-menu"
      ancho={310}
    >
      <div
        ref={panel}
        role="menu"
        className="menu-flotante st-menu-picking"
        onKeyDown={(ev) => {
          if ((ev.target as HTMLElement).tagName !== "INPUT") navegarConFlechas(ev, ".item");
        }}
      >
        {obj && (ocupado || otro) && (
          <p className="st-mp-ocupado" role="status">
            <span className="giro-chico" aria-hidden="true" />
            {ocupado
              ? `${ocupado.usuarioEmail === yo ? "Estás" : `${ocupado.usuarioEmail ?? "Alguien"} está`} ${ocupado.tipo === "cambio" ? "cambiando días del picking" : "actualizando el reporte"}: puedes preparar cambios; se guardan cuando termine.`
              : `Ya estás ${otro!.que}: puedes preparar cambios; se guardan cuando termine.`}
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

/* ───────── El menú de un día: capacidad (cambiar, sumar, reasignar) y activarlo ───────── */
function MenuDia({
  o,
  modo,
  setModo,
  valor,
  setValor,
  destino,
  setDestino,
  bloqueado,
  enviar,
  sinGuardar,
  quitar,
}: {
  o: Extract<Objetivo, { tipo: "dia" }>;
  modo: Modo | null;
  setModo: (m: Modo | null) => void;
  valor: string;
  setValor: (v: string) => void;
  destino: string | null;
  setDestino: (j: string) => void;
  bloqueado: boolean;
  enviar: (c: CambioPickingCds) => void;
  /** Lo que tiene sin guardar el día, o null */
  sinGuardar: string | null;
  quitar: () => void;
}) {
  const cab = (
    <div className="st-mp-cab">
      <b>
        {nombreCd(o.cd)} · {o.jornada}
      </b>
      <small>Picking · {nombreDia(o.fecha)}</small>
    </div>
  );
  const d = o.reg;
  if (!d || d.sinDato)
    return (
      <>
        {cab}
        <p className="st-mp-nota">Ripley no tiene este día en la agenda: no hay nada que cambiar.</p>
      </>
    );

  const base = { cd: o.cd.code, jornada: o.jornada, fecha: o.fecha };
  const n = valor.trim() === "" ? NaN : Number(valor);
  const entero = Number.isInteger(n) && Math.abs(n) <= 1_000_000;
  const dest = o.otras.find((x) => x.jornada === destino) ?? null;
  // Cómo queda la capacidad (y la de la otra jornada al reasignar)
  const queda = !entero ? null : modo === "fijar" ? n : modo === "sumar" ? d.asignado + n : modo === "reasignar" ? d.asignado - n : null;
  const valido =
    entero &&
    (modo === "fijar" ? n !== d.asignado : modo === "sumar" ? n > 0 : modo === "reasignar" ? n > 0 && !!dest : false);
  const negativo = queda !== null && queda < d.utilizado;

  const mandar = () => {
    if (!valido || bloqueado) return;
    if (modo === "fijar") enviar({ ...base, asignado: n });
    else if (modo === "sumar") enviar({ ...base, sumar: n });
    else if (modo === "reasignar" && dest) enviar({ ...base, reasignar: { jornada: dest.jornada, cantidad: n } });
  };

  let aviso: ReactNode = null;
  if (valido && queda !== null) {
    const destinoQueda = dest && modo === "reasignar" ? dest.asignado + n : null;
    aviso = (
      <small className={`cds-mp-queda${negativo ? " mal" : ""}`}>
        {modo === "reasignar" && dest ? (
          <>
            {o.jornada} queda en <b>{nf(queda)}</b> y {dest.jornada} en <b>{nf(destinoQueda!)}</b>.
          </>
        ) : (
          <>
            Queda en <b>{nf(queda)}</b>.
          </>
        )}
        {negativo
          ? ` Por debajo de lo utilizado (${nf(d.utilizado)}): ${d.activo ? "el día se desactiva" : "el día sigue desactivado"}.`
          : ""}
      </small>
    );
  }

  return (
    <>
      {cab}
      <p className="st-mp-estado">
        Capacidad <b>{nf(d.asignado)}</b> · Utilizado <b>{nf(d.utilizado)}</b> ·{" "}
        <span className={d.activo ? "si" : "no"}>{d.activo ? "Activo" : "Desactivado"}</span>
        {enNegativo(d) && (
          <>
            {" "}
            · <span className="no">En negativo ({nf(d.asignado - d.utilizado)})</span>
          </>
        )}
      </p>
      {sinGuardar && (
        <p className="st-mp-pendiente">
          <span>
            Sin guardar: <b>{sinGuardar}</b>
          </span>
          <button type="button" className="btn fantasma chico" onClick={quitar}>
            Quitar
          </button>
        </p>
      )}
      {modo === null ? (
        <>
          <button type="button" role="menuitem" className="item" disabled={bloqueado} onClick={() => setModo("fijar")}>
            <Icono nombre="lapiz" />
            <span>
              <b>Cambiar la capacidad</b>
              <small>Ahora es {nf(d.asignado)}; puede quedar en negativo</small>
            </span>
          </button>
          <button type="button" role="menuitem" className="item" disabled={bloqueado} onClick={() => setModo("sumar")}>
            <Icono nombre="mas" />
            <span>
              <b>Sumar a la capacidad</b>
              <small>Se suma sobre la que tenga en Ripley</small>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            className="item"
            disabled={bloqueado || !o.otras.length}
            onClick={() => setModo("reasignar")}
          >
            <Icono nombre="transferir" />
            <span>
              <b>Reasignar a otra jornada</b>
              <small>{o.otras.length ? "Se descuenta de esta y se suma a otra del mismo día" : "No hay otra jornada ese día"}</small>
            </span>
          </button>
        </>
      ) : (
        <form
          className="st-mp-form"
          onSubmit={(ev) => {
            ev.preventDefault();
            mandar();
          }}
        >
          <div className="cds-mp-modos" role="tablist" aria-label="Cómo cambiar la capacidad">
            {MODOS.filter(([m]) => m !== "reasignar" || o.otras.length).map(([m, t]) => (
              <button key={m} type="button" role="tab" aria-selected={modo === m} onClick={() => setModo(m)}>
                {t}
              </button>
            ))}
          </div>
          {modo === "reasignar" && (
            <>
              <span className="cds-mp-etiqueta">A qué jornada del {nombreDia(o.fecha)}</span>
              <div className="cds-mp-jornadas">
                {o.otras.map((x) => (
                  <button
                    key={x.jornada}
                    type="button"
                    aria-pressed={destino === x.jornada}
                    onClick={() => setDestino(x.jornada)}
                    title={`${nf(x.utilizado)} utilizado de ${nf(x.asignado)}${x.activo ? "" : " · desactivado"}`}
                  >
                    <b>{x.jornada}</b>
                    <small>
                      {nf(x.asignado)}
                      {x.activo ? "" : " · off"}
                    </small>
                  </button>
                ))}
              </div>
            </>
          )}
          <label htmlFor="cds-mp-valor">
            {modo === "fijar" ? "Capacidad nueva" : modo === "sumar" ? "Cuánto sumar" : `Cuánto descontar de ${o.jornada}`}
          </label>
          <div className="st-mp-fila">
            <input
              id="cds-mp-valor"
              type="number"
              min={modo === "fijar" ? undefined : 1}
              step={1}
              inputMode="numeric"
              value={valor}
              onChange={(ev) => setValor(ev.target.value)}
            />
            <button type="submit" className="btn primario chico" disabled={!valido || bloqueado}>
              {modo === "fijar" ? "Cambiar" : modo === "sumar" ? "Sumar" : "Reasignar"}
            </button>
          </div>
          {aviso}
        </form>
      )}
      <button
        type="button"
        role="menuitem"
        className="item"
        disabled={bloqueado || (!d.activo && enNegativo(d))}
        onClick={() => enviar({ ...base, activa: !d.activo })}
      >
        <Icono nombre={d.activo ? "quitar" : "check"} />
        <span>
          <b>{d.activo ? "Desactivar el día" : "Activar el día"}</b>
          <small>
            {d.activo
                ? "Deja de tomar pedidos ese día"
                : enNegativo(d)
                  ? `Está en negativo: sube la capacidad a ${nf(d.utilizado)} o más para activarlo`
                  : "Vuelve a tomar pedidos ese día"}
          </small>
        </span>
      </button>
    </>
  );
}

/* ───────── El menú del total de un CD: todas sus jornadas de la fecha ───────── */
function MenuTotal({
  o,
  bloqueado,
  cambiar,
}: {
  o: Extract<Objetivo, { tipo: "total" }>;
  bloqueado: boolean;
  cambiar: (activar: boolean) => void;
}) {
  const activas = o.regs.filter((x) => x.activo).length;
  const negativas = o.regs.filter((x) => !x.activo && enNegativo(x)).length;
  const activables = o.regs.filter((x) => !x.activo && !enNegativo(x)).length;
  const desactivadas = o.regs.length - activas;
  return (
    <>
      <div className="st-mp-cab">
        <b>Total {nombreCd(o.cd)}</b>
        <small>
          Picking · {nombreDia(o.fecha)} · {o.regs.length} {o.regs.length === 1 ? "jornada" : "jornadas"}
        </small>
      </div>
      <p className="st-mp-estado">
        <span className="si">
          {activas} {activas === 1 ? "activa" : "activas"}
        </span>{" "}
        ·{" "}
        <span className="no">
          {desactivadas} {desactivadas === 1 ? "desactivada" : "desactivadas"}
        </span>
        {negativas ? ` · ${negativas} en negativo` : ""}
      </p>
      <button type="button" role="menuitem" className="item" disabled={!activables || bloqueado} onClick={() => cambiar(true)}>
        <Icono nombre="check" />
        <span>
          <b>Activar todas las jornadas</b>
          <small>
            {activables
              ? `${activables > 1 ? `Se activan las ${activables} desactivadas` : "Se activa la desactivada"}${negativas ? `; ${negativas === 1 ? "la que está" : `las ${negativas} que están`} en negativo no` : ""}`
              : negativas
                ? "Las desactivadas están en negativo: no se activan"
                : "Ya están todas activas"}
          </small>
        </span>
      </button>
      <button type="button" role="menuitem" className="item" disabled={!activas || bloqueado} onClick={() => cambiar(false)}>
        <Icono nombre="quitar" />
        <span>
          <b>Desactivar todas las jornadas</b>
          <small>
            {activas
              ? `${activas > 1 ? `Se desactivan las ${activas} activas` : "Se desactiva la activa"}; dejan de tomar pedidos ese día`
              : "Ya están todas desactivadas"}
          </small>
        </span>
      </button>
    </>
  );
}
