"use client";

import { useEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useColaPicking } from "@/componentes/cola-picking";
import { Flotante, navegarConFlechas } from "@/componentes/flotante";
import { Icono } from "@/componentes/icono";
import { usePreguntar } from "@/componentes/preguntar";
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
 * abiertos lo vuelven a pedir. Mientras corre un cambio propio se puede seguir
 * cambiando: lo nuevo espera en la cola y sale en una tanda al terminar.
 */

/** Lo que la tabla llama al hacer clic derecho */
export interface MenuPickingCds {
  alDia: (cd: CdReporte, jornada: string, fecha: string) => (e: MouseEvent<HTMLElement>) => void;
  alTotal: (cd: CdReporte, fecha: string) => (e: MouseEvent<HTMLElement>) => void;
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
const MODOS: [Modo, string][] = [
  ["fijar", "Cambiar"],
  ["sumar", "Sumar"],
  ["reasignar", "Reasignar"],
];

export function useMenuPickingCds({
  pais,
  r,
  ocupado,
  otro,
  yo,
}: {
  pais: Pais;
  r: ReporteCds | null;
  /** Lo que está en curso en el país: un cambio propio deja seguir (va a la cola); lo demás, no */
  ocupado: ActualizacionCds | null;
  /** Otro reporte del país que actualiza quien mira: mientras tanto tampoco */
  otro: OtroReporteEnCurso | null;
  /** El correo de quien mira: lo suyo se dice «Estás…» */
  yo: string | null;
}) {
  const preguntar = usePreguntar();
  const cliente = useQueryClient();
  const ancla = useRef<HTMLElement | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [obj, setObj] = useState<Objetivo | null>(null);
  const [modo, setModo] = useState<Modo | null>(null);
  const [valor, setValor] = useState("");
  const [destino, setDestino] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const cola = useColaPicking<CambioPickingCds>({
    ocupado,
    yo,
    bloqueo: !!otro,
    mandar: async (cambios) => {
      await reporteCds.editarPicking(pais, cambios);
      await cliente.invalidateQueries({ queryKey: ["cds-estado", pais] });
    },
    // Una reasignación toca también el día de la otra jornada
    clave: (c) =>
      [c.jornada, ...(c.reasignar ? [c.reasignar.jornada] : [])].map((j) => celdaCds(c.cd, j.toUpperCase(), c.fecha)),
  });
  const bloqueado = guardando || !cola.puede;

  const porClave = useMemo(() => {
    const m = new Map<string, RegistroCd>();
    for (const x of r?.registros ?? []) m.set(celdaCds(x.cd, x.jornada, x.fecha), x);
    return m;
  }, [r]);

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
   * Manda los cambios. Los hace el servidor en segundo plano, como una
   * actualización: el progreso se ve arriba y, al terminar, avisa cómo salió.
   * Si hay un cambio propio en curso, esperan en la cola.
   */
  const enviar = async (cambios: CambioPickingCds[]) => {
    setGuardando(true);
    try {
      if (await cola.enviar(cambios)) cerrar();
    } finally {
      setGuardando(false);
    }
  };

  /** Activa o desactiva todas las jornadas del CD en la fecha. Las que están en negativo no se activan */
  const cambiarTodas = async (o: Extract<Objetivo, { tipo: "total" }>, activar: boolean) => {
    const tocan = o.regs.filter((x) => x.activo !== activar && !(activar && enNegativo(x)));
    const negativas = activar ? o.regs.filter((x) => !x.activo && enNegativo(x)) : [];
    cerrar();
    const lista = (xs: RegistroCd[], conCifras = false) =>
      xs.map((x) => `${x.jornada}${conCifras ? ` (${nf(x.utilizado)} utilizado, ${nf(x.asignado)} de capacidad)` : ""}`).join(", ");
    const cuantas = tocan.length === 1 ? "1 jornada" : `${tocan.length} jornadas`;
    const verbo = activar ? "Activar" : "Desactivar";
    if (
      !(await preguntar(
        `${verbo} ${cuantas} de ${nombreCd(o.cd)} el ${nombreDia(o.fecha)}`,
        [
          `Se ${activar ? "activa" : "desactiva"} en Ripley el picking de ${lista(tocan)}.`,
          ...(negativas.length
            ? [
                `${negativas.length === 1 ? "Una está" : `${negativas.length} están`} en negativo y no se ${negativas.length === 1 ? "activa" : "activan"}: ${lista(negativas, true)}. Para activarla, sube antes su capacidad.`,
              ]
            : []),
          activar ? "Las que ya están activas no se tocan." : "Dejan de tomar pedidos ese día. Las que ya están desactivadas no se tocan.",
        ],
        { si: `${verbo} ${tocan.length}`, no: "Cancelar", peligro: !activar },
      ))
    )
      return;
    await enviar(tocan.map((x) => ({ cd: o.cd.code, jornada: x.jornada, fecha: o.fecha, activa: activar })));
  };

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
      guardando={guardando}
      enviar={(c) => void enviar([c])}
    />
  ) : (
    <MenuTotal o={obj} bloqueado={bloqueado} cambiar={(activar) => void cambiarTodas(obj, activar)} />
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
              ? `${ocupado.usuarioEmail === yo ? "Estás" : `${ocupado.usuarioEmail ?? "Alguien"} está`} ${ocupado.tipo === "cambio" ? "cambiando días del picking" : "actualizando el reporte"}: ${cola.mio && !otro ? "lo que cambies ahora espera y sale al terminar." : "espera a que termine."}`
              : `Ya estás ${otro!.que}: espera a que termine.`}
          </p>
        )}
        {contenido}
      </div>
    </Flotante>
  );

  return {
    menu,
    vista: (
      <>
        {vista}
        {cola.barra}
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
  guardando,
  enviar,
}: {
  o: Extract<Objetivo, { tipo: "dia" }>;
  modo: Modo | null;
  setModo: (m: Modo | null) => void;
  valor: string;
  setValor: (v: string) => void;
  destino: string | null;
  setDestino: (j: string) => void;
  bloqueado: boolean;
  guardando: boolean;
  enviar: (c: CambioPickingCds) => void;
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
              {guardando ? "Guardando…" : modo === "fijar" ? "Guardar" : modo === "sumar" ? "Sumar" : "Reasignar"}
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
            {guardando
              ? "Mandando a Ripley…"
              : d.activo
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
