"use client";

import { useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { BotonImagen } from "../boton-imagen";
import { Icono } from "../icono";
import { g12, type AgendaDetalleG12, type ClaveG12, type FilaG12, type PeticionG12, type ReporteG12 } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { fechaHora, nf } from "@/lib/formato";
import { diasDeFila, nivelDe, UMBRAL_ALTO, type NivelCupo } from "./consumo-fechas";
import { etiquetasPedido, fechaG12, tarjetaComoPng, type ContextoImagen } from "./plantilla";

/*
 * La capacidad de una fila del G12, fecha por fecha (2026-12-28): la otra vista
 * de su detalle, junto a la simulación. Una tarjeta por origen:
 * - Despacho a domicilio Lima: lo que el Oracle ya tiene para cada día contra
 *   el cupo a mano de ese día.
 * - El resto: cada agenda que se consultó en Ripley, con lo ocupado y lo
 *   asignado de sus próximos días. El reporte solo trae el día que usa la fila;
 *   los demás se piden con el cuadro, una vez por generación (como en "Datos").
 */

/** Los días que se enseñan desde hoy, como en "Datos"; si la fila usa uno más lejano, también ese */
const DIAS = 14;
const SEMANA = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const TIPO: Record<string, [string, string]> = { picking: ["PCK", "Picking"], recepcion: ["REC", "Recepción"], despacho: ["DES", "Despacho"] };
const diaSemana = (iso: string) => SEMANA[new Date(`${iso}T12:00:00Z`).getUTCDay()];
const sumarDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

interface Rotulo {
  consumo: string;
  cupo: string;
  /** La etiqueta del día que usa la fila */
  suya: string;
}
interface Dia {
  fecha: string;
  consumo: number;
  cupo: number | null;
  porcentaje: number | null;
  nivel: NivelCupo;
  cerrado?: boolean;
}

type AgendaLeida = Extract<NonNullable<PeticionG12["datos"]>, unknown[]>[number];
interface AgendaFila {
  tipo: string;
  pedido: Record<string, string | number | null>;
  nombre: string | null;
  /** El servicio y la zona que respondió Ripley, si no son los que ya se pidieron */
  sub: string;
  /** El día que la fila toma de esta agenda; null si no la usa */
  dia: string | null;
  usada: boolean;
  dias: Dia[];
  aviso: string | null;
}

/** Si el detalle de una fila muestra algo en «Capacidad» */
export const tieneCapacidad = (f: FilaG12) => f.detalle.agendas.length > 0 || f.detalle.capacidadFija !== null || (!!f.cuposPorFecha && !f.esTotal);

const esMismo = (a: unknown, b: unknown) => String(a ?? "").trim().toLowerCase() === String(b ?? "").trim().toLowerCase();
const mismoPedido = (a: AgendaFila["pedido"], b: AgendaFila["pedido"]) => (["codigo", "servicio", "zona", "agenda"] as const).every((k) => esMismo(a?.[k], b?.[k]));
const loNuevo = (pedido: AgendaFila["pedido"], servicio?: string | null, zona?: string | null) =>
  [!esMismo(servicio, pedido?.servicio) && servicio, !esMismo(zona, pedido?.zona) && zona].filter(Boolean).join(" · ");
const diaDe = (fecha: string, ocupado: number, asignado: number, activo: boolean): Dia => ({ fecha, consumo: ocupado, cupo: asignado, cerrado: !activo, ...nivelDe(ocupado, asignado) });

/** Lo que solo trae el reporte: la agenda con el día que usa la fila */
const deDetalle = (a: AgendaDetalleG12): AgendaFila => ({
  tipo: a.tipo,
  pedido: a.pedido,
  nombre: a.agenda,
  sub: loNuevo(a.pedido, a.servicio, a.zona),
  dia: a.dia,
  usada: !!a.agenda && !!a.dia,
  dias: a.dia && a.activo !== null ? [diaDe(a.dia, a.ocupado ?? 0, a.asignado ?? 0, a.activo)] : [],
  aviso: a.aviso ?? null,
});

/** Todas las agendas que se consultaron para la fila, con sus días; las que usa la fila, primero */
function agendasDeFila(f: FilaG12, peticiones: PeticionG12[], hoy: string): AgendaFila[] {
  const usadas = f.detalle.agendas;
  const vistas = new Set<AgendaDetalleG12>();
  const salida: AgendaFila[] = [];
  const hasta = sumarDias(hoy, DIAS - 1);

  for (const p of peticiones) {
    if (p.fila !== f.nombre || !(p.tipo in TIPO)) continue;
    const suyas = usadas.filter((a) => a.tipo === p.tipo && mismoPedido(a.pedido, p.pedido));
    const leidas = Array.isArray(p.datos) ? (p.datos as AgendaLeida[]) : [];
    if (!leidas.length) {
      suyas.forEach((a) => vistas.add(a));
      salida.push({ tipo: p.tipo, pedido: p.pedido, nombre: null, sub: "", dia: null, usada: false, dias: [], aviso: p.mensaje ?? "La agenda no se encontró en Ripley." });
      continue;
    }
    for (const a of leidas) {
      const suya = suyas.find((x) => !vistas.has(x) && x.agenda === a.agenda && esMismo(x.servicio, a.servicio) && esMismo(x.zona, a.zona));
      if (suya) vistas.add(suya);
      const dia = suya?.dia ?? null;
      salida.push({
        tipo: p.tipo,
        pedido: p.pedido,
        nombre: a.agenda,
        sub: loNuevo(p.pedido, a.servicio, a.zona),
        dia,
        usada: !!dia,
        dias: a.dias
          .filter((d) => (d.fecha >= hoy && d.fecha <= hasta) || d.fecha === dia)
          .sort((x, y) => x.fecha.localeCompare(y.fecha))
          .map((d) => diaDe(d.fecha, d.ocupado, d.asignado, d.activo)),
        aviso: suya?.aviso ?? null,
      });
    }
  }
  // Una agenda del detalle que no aparece en las peticiones se enseña con lo que trae el reporte
  for (const a of usadas) if (!vistas.has(a)) salida.push(deDetalle(a));
  return salida.sort((a, b) => Number(b.usada) - Number(a.usada));
}

/** Los días de una tarjeta: una fila por fecha, con su barra de uso */
function TablaDias({ dias, suya, hoy, rotulo }: { dias: Dia[]; suya: string | null; hoy: string; rotulo: Rotulo }) {
  return (
    <div className="g12-cap-marco">
      <table className="g12-cap-tabla">
        <thead>
          <tr>
            <th>Fecha</th>
            <th aria-label="Uso" />
            <th>{rotulo.consumo}</th>
            <th>{rotulo.cupo}</th>
            <th>Libre</th>
            <th>%</th>
          </tr>
        </thead>
        <tbody>
          {dias.map((d) => (
            <tr key={d.fecha} className={[d.nivel, d.fecha === suya && "suya", d.cerrado && "cerrado"].filter(Boolean).join(" ")}>
              <td>
                <small>{diaSemana(d.fecha)}</small>
                <b>{fechaG12(d.fecha)}</b>
                {d.fecha === hoy && <span className="etiqueta neutra">Hoy</span>}
                {d.fecha === suya && <span className="etiqueta primaria">{rotulo.suya}</span>}
                {d.cerrado && <span className="etiqueta neutra">Cerrado</span>}
              </td>
              <td>
                <span className="g12-cap-uso">
                  <i style={{ width: `${d.nivel === "lleno" ? 100 : Math.max(0, Math.min(100, d.porcentaje ?? 0))}%` }} />
                </span>
              </td>
              <td>{d.consumo ? nf(d.consumo) : "—"}</td>
              <td>{d.cupo === null ? "—" : nf(d.cupo)}</td>
              <td>{d.cupo === null || d.cerrado ? "—" : nf(d.cupo - d.consumo)}</td>
              <td>{d.porcentaje === null ? (d.nivel === "lleno" ? "Sin cupo" : "—") : `${d.porcentaje}%`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** El marco de una tarjeta de capacidad, igual que el de una simulación: qué es, su día, copiar como imagen y sus fechas */
function TarjetaCapacidad({
  sigla,
  nombre,
  sub,
  usada,
  abierta,
  etiquetas,
  dia,
  dias,
  hoy,
  rotulo,
  aviso,
  nota,
  cargando,
  imagen,
}: {
  sigla: string;
  nombre: string;
  sub?: string;
  usada: boolean;
  abierta: boolean;
  etiquetas: [string, unknown][];
  /** El día que usa la fila */
  dia: string | null;
  dias: Dia[];
  hoy: string;
  rotulo: Rotulo;
  aviso?: string | null;
  nota?: string;
  cargando?: boolean;
  imagen: ContextoImagen;
}) {
  const tarjeta = useRef<HTMLElement>(null);
  const suyo = dias.find((d) => d.fecha === dia);
  const altas = dias.filter((d) => d.nivel !== "normal" && d.fecha !== dia && !d.cerrado).length;
  return (
    <article ref={tarjeta} className={`g12-sim g12-cap${usada ? " usada" : ""}${!dias.length && aviso ? " fallo" : ""}`}>
      <header className="g12-sim-cab">
        <span className={`g12-servicio${usada ? "" : " apagado"}`}>{sigla}</span>
        <div className="g12-sim-titulo">
          <div className="g12-sim-nombre">
            <b>{nombre}</b>
            {usada && <span className="etiqueta primaria">Da la capacidad</span>}
          </div>
          <div className="g12-etqs">
            {etiquetas.map(([k, v]) => (
              <span key={k} className="g12-etq">
                <b>{k}</b>
                {String(v)}
              </span>
            ))}
            {sub && <span className="g12-etq">{sub}</span>}
          </div>
        </div>
        <div className="g12-sim-lado">
          {dia && <span className="g12-sim-fecha">{fechaG12(dia)}</span>}
          {suyo && (
            <small>
              {nf(suyo.consumo)} de {suyo.cupo === null ? "—" : nf(suyo.cupo)}
            </small>
          )}
          {dias.length > 0 && !cargando && (
            <span className="fuera-de-imagen">
              <BotonImagen modo="copiar" soloIcono clase="g12-mini" titulo="Copiar esta capacidad como imagen" aviso="Capacidad copiada como imagen" generar={() => tarjetaComoPng(tarjeta.current!, imagen)} />
            </span>
          )}
        </div>
      </header>
      {aviso && <p className={`g12-sim-msg${dias.length ? "" : " error"}`}>{aviso}</p>}
      {cargando ? (
        <div className="g12-cap-cargando" role="status" aria-label="Cargando las demás fechas">
          {Array.from({ length: 5 }, (_, k) => (
            <div key={k} className="esqueleto" />
          ))}
        </div>
      ) : (
        dias.length > 0 && (
          <details className="g12-traza" open={abierta}>
            <summary>
              <Icono nombre="derecha" />
              Consumo por fecha
              <span className="g12-traza-total">
                {dias.length} {dias.length === 1 ? "día" : "días"}
              </span>
              {altas > 0 && (
                <span className="etiqueta alerta">
                  {altas} {altas === 1 ? "fecha" : "fechas"} desde el {UMBRAL_ALTO} %
                </span>
              )}
            </summary>
            <div className="g12-cap-cuerpo">
              <TablaDias dias={dias} suya={dia} hoy={hoy} rotulo={rotulo} />
              {nota && <p className="g12-cap-nota">{nota}</p>}
            </div>
          </details>
        )
      )}
    </article>
  );
}

export function CapacidadFila({ r, clave, f, contexto }: { r: ReporteG12; clave: ClaveG12; f: FilaG12; contexto: Omit<ContextoImagen, "que"> }) {
  const guardado = r.cuadros.find((c) => c.clave === clave);
  const conAgendas = f.detalle.agendas.length > 0;
  // La misma consulta que "Datos": si ya se vio ahí, no se vuelve a pedir
  const cuadro = useQuery({
    queryKey: ["g12-cuadro", r.parametros.pais, clave, guardado?.generado],
    queryFn: () => g12.cuadro(r.parametros.pais as Pais, clave),
    enabled: conAgendas && !!guardado,
    staleTime: Infinity,
  });

  const hoy = cuadro.data?.hoy ?? guardado?.hoy ?? r.parametros.hoy;
  const oracle = clave === "dd_lima" ? diasDeFila(r, f) : [];
  const agendas = !conAgendas ? [] : cuadro.data ? agendasDeFila(f, cuadro.data.peticiones, hoy) : f.detalle.agendas.map(deDetalle);
  const algunaUsada = agendas.some((a) => a.usada);
  const cuandoRipley = guardado ? fechaHora(new Date(guardado.generado)) : null;

  return (
    <section className="g12-d-seccion">
      <h4>
        Capacidad <span className="etiqueta neutra">{agendas.length + (oracle.length ? 1 : 0) || 1}</span>
      </h4>

      {oracle.length > 0 && (
        <TarjetaCapacidad
          sigla="ORA"
          nombre="Consumo del Oracle"
          usada={!!f.fecha}
          abierta
          etiquetas={[
            ["Sub-flujo", f.subFlujosOracle?.join(", ") || "sin unidades"],
            ["Cupo", "a mano"],
          ]}
          dia={f.fecha}
          dias={oracle.map((d) => ({ ...d, consumo: d.unidades }))}
          hoy={hoy}
          rotulo={{ consumo: "Consumo", cupo: "Cupo", suya: "Fecha de la fila" }}
          nota={`Lo que el Oracle ya tiene para cada día${r.oracle ? ` (carga del ${fechaHora(new Date(r.oracle.cargadoEn))})` : ""} contra su cupo de la configuración. El monitoreo solo avisa por la fecha de la fila; las demás se marcan desde el ${UMBRAL_ALTO} %.`}
          imagen={{ ...contexto, que: "consumo por fecha" }}
        />
      )}
      {!oracle.length && f.detalle.capacidadFija !== null && (
        <p className="g12-nota">
          <b>{nf(f.detalle.capacidadFija)}</b> de cupo a mano para esa fecha, escrito en la configuración (no hay agenda en Ripley).
        </p>
      )}

      {cuadro.isError && (
        <div className="aviso-linea error" role="alert" style={{ margin: 0 }}>
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>No se pudieron traer las demás fechas: {(cuadro.error as Error).message}</span>
          <button className="btn secundario chico" onClick={() => cuadro.refetch()}>
            Reintentar
          </button>
        </div>
      )}
      {agendas.map((a, k) => (
        <TarjetaCapacidad
          key={k}
          sigla={TIPO[a.tipo]?.[0] ?? a.tipo}
          nombre={a.nombre ?? "No se encontró"}
          sub={a.sub}
          usada={a.usada}
          abierta={a.usada || !algunaUsada}
          etiquetas={etiquetasPedido(a.pedido, a.tipo)}
          dia={a.dia}
          dias={a.dias}
          hoy={hoy}
          rotulo={{ consumo: "Ocupado", cupo: "Asignado", suya: a.dia === f.fecha ? "Fecha de la fila" : "Día que usa la fila" }}
          aviso={a.aviso}
          cargando={cuadro.isLoading && !!a.nombre}
          nota={[
            `Lo que respondió Ripley en la agenda de ${(TIPO[a.tipo]?.[1] ?? a.tipo).toLowerCase()}${cuandoRipley ? ` el ${cuandoRipley}` : ""}. Se marcan las fechas desde el ${UMBRAL_ALTO} %.`,
            a.dia && f.fecha && a.dia !== f.fecha ? `La fila entrega el ${fechaG12(f.fecha)} y toma la capacidad del ${fechaG12(a.dia)}.` : "",
          ]
            .filter(Boolean)
            .join(" ")}
          imagen={{ ...contexto, que: `capacidad · ${a.nombre ?? ""}` }}
        />
      ))}
    </section>
  );
}
