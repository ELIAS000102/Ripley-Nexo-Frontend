"use client";

import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { g12, type ClaveG12, type CuadroLeadTimeG12, type EstadoLeadTimeG12, type FilaLeadTimeG12 } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { fechaHora } from "@/lib/formato";
import { cuadroG12, fechaG12, useAjusteG12 } from "./plantilla";

/*
 * Lead Time: la fecha que da el simulador en cada fila contra la teórica de la
 * matriz o malla vinculada a su cuadro (la hoja COMPARACION_TEORICA del Excel).
 * El backend la calcula con lo guardado, sin ir a Ripley: cambiar el grupo de
 * un cuadro, la hora de corte o cargar otra matriz se ve al volver aquí.
 *
 * Se pinta como la plantilla PQT (2026-12-18): un cuadro por tabla, con su
 * color, en la misma rejilla de columnas de 470 px. Al pulsar una fila, sus
 * etapas se abren debajo, dentro del cuadro: no tapan nada.
 */

export const ESTADOS_LT: { estado: EstadoLeadTimeG12; nombre: string; tono: string; color: string }[] = [
  { estado: "atraso", nombre: "Atraso", tono: "mal", color: "var(--mal)" },
  { estado: "adelanto", nombre: "Adelanto", tono: "alerta", color: "var(--alerta)" },
  { estado: "ok", nombre: "OK", tono: "bien", color: "var(--bien)" },
  { estado: "sin_fecha", nombre: "Sin fecha", tono: "neutra", color: "var(--tenue)" },
  { estado: "sin_teorica", nombre: "Sin teórica", tono: "neutra", color: "var(--tenue)" },
];
const ESTADO = Object.fromEntries(ESTADOS_LT.map((e) => [e.estado, e])) as Record<EstadoLeadTimeG12, (typeof ESTADOS_LT)[number]>;

/** Los cuadros con simulación, en columnas como la plantilla; los de «GV - BT» en la cuarta */
export const LAYOUT_LT: { titulo: string; claves: ClaveG12[] }[][] = [
  [{ titulo: "DESPACHO A DOMICILIO LIMA - DD", claves: ["dd_lima", "sfs"] }],
  [{ titulo: "PICKUP IN STORE", claves: ["pickup_lima", "pickup_provincia"] }],
  [{ titulo: "SITE TO STORE", claves: ["sts_lima", "sts_provincia"] }],
  [
    { titulo: "DOMICILIO PROVINCIA TRONCAL - DD", claves: ["dd_troncal"] },
    { titulo: "SITE TO STORE GV (SG)", claves: ["sg_lima", "sg_provincia"] },
    { titulo: "CD ALDEAS - BT", claves: ["dd_courier_bt"] },
  ],
];

const NOMBRE_ETAPA: Record<string, string> = {
  venta: "Venta",
  picking: "Picking",
  transferencia: "Transferencia",
  transito: "Tránsito",
  recepcion: "Recepción",
  recojo: "Recojo",
  despacho: "Despacho",
};
const ORIGEN_CORTE: Record<string, string> = { fila: "puesta en la fila", cuadro: "puesta en el cuadro", simulador: "del simulador" };

const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const ISO = /^(\d{4})-(\d{2})-(\d{2})/;
/** "2026-12-03" → "mié 03/12"; lo que no es una fecha, "—" */
export const fechaLarga = (iso: string | null | undefined) => {
  const m = ISO.exec(iso ?? "");
  if (!m) return "—";
  return `${DIAS[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)).getUTCDay()]} ${m[3]}/${m[2]}`;
};
/** "2026-12-03" → "3-Dic", como la plantilla; lo que no es una fecha, "—" */
const fechaCorta = (iso: string | null | undefined) => (ISO.test(iso ?? "") ? fechaG12(iso) : "—");
/** La venta de Ripley tal cual (día y hora del país, aunque lleve Z): "2026-12-18T01:56:00.000Z" → "18/12/2026 01:56" */
const ventaRipley = (v: string | null) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(v ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]} ${m[4]}:${m[5]}` : "—";
};
/** Días entre dos YYYY-MM-DD; null si falta alguno o no es una fecha */
const diasEntre = (a: string | null, b: string | null) => {
  const x = ISO.exec(a ?? ""),
    y = ISO.exec(b ?? "");
  if (!x || !y) return null;
  return Math.round((Date.UTC(+y[1], +y[2] - 1, +y[3]) - Date.UTC(+x[1], +x[2] - 1, +x[3])) / 86_400_000);
};
const desfase = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? "—" : n > 0 ? `+${n}` : String(n));
const tonoDesfase = (n: number | null | undefined) => (!n ? "" : n > 0 ? " mal" : " alerta");
const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const idFila = (clave: string, f: FilaLeadTimeG12) => `${clave}|${f.fila}|${f.flujo ?? ""}`;

export function LeadTime({ pais, version, buscar, irAConfig, irAHoraCorte }: { pais: Pais; version: string | undefined; buscar: string; irAConfig: () => void; irAHoraCorte: () => void }) {
  const consulta = useQuery({ queryKey: ["g12-leadtime", pais, version], queryFn: () => g12.leadTime(pais), placeholderData: (previo) => previo, staleTime: 0 });
  const [filtro, setFiltro] = useState<EstadoLeadTimeG12 | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const lt = consulta.data;

  const vinculados = useMemo(() => (lt?.cuadros ?? []).filter((c) => c.grupo), [lt]);
  const total = useMemo(() => {
    const t = Object.fromEntries(ESTADOS_LT.map((e) => [e.estado, 0])) as Record<EstadoLeadTimeG12, number>;
    for (const c of vinculados) for (const e of ESTADOS_LT) t[e.estado] += c.conteo[e.estado];
    return t;
  }, [vinculados]);

  const b = normal(buscar.trim());
  const visibles = (c: CuadroLeadTimeG12) =>
    c.filas.filter((f) => (!filtro || f.estado === filtro) && (!b || [f.fila, f.codigo ?? "", f.nombre ?? "", f.codigoLeadtime ?? ""].some((x) => normal(x).includes(b))));

  // Las columnas de la rejilla: las de la plantilla y, al final, cualquier cuadro nuevo que no esté en ellas
  const columnas = useMemo(() => {
    const cuadros = lt?.cuadros ?? [];
    const puestos = new Set(LAYOUT_LT.flat().flatMap((g) => g.claves));
    const sueltos = cuadros.filter((c) => !puestos.has(c.clave));
    const cols = LAYOUT_LT.map((col) =>
      col.map((g) => ({ titulo: g.titulo, cuadros: g.claves.map((k) => cuadros.find((c) => c.clave === k)).filter((c): c is CuadroLeadTimeG12 => !!c) })).filter((g) => g.cuadros.length),
    );
    if (sueltos.length) cols[cols.length - 1].push({ titulo: "OTROS", cuadros: sueltos });
    return cols;
  }, [lt]);

  if (consulta.isError) return <div className="aviso-linea error" role="alert">{(consulta.error as Error).message}</div>;
  if (!lt)
    return (
      <section className="bloque" style={{ padding: 16, display: "grid", gap: 10 }}>
        {Array.from({ length: 4 }, (_, k) => (
          <div key={k} className="esqueleto" style={{ height: 40 }} />
        ))}
      </section>
    );

  if (!vinculados.length)
    return (
      <div className="bloque vacio g12-entra">
        <h2>Ningún cuadro tiene un grupo de Lead time</h2>
        <p>En «Configuración», elige en cada cuadro con simulación la matriz o malla con la que comparar sus fechas. Se busca por el código del operador de cada fila.</p>
        <button className="btn secundario" onClick={irAConfig}>
          Ir a Configuración
        </button>
      </div>
    );

  const filtrado = !!filtro || !!b;
  return (
    <div className="g12-entra g12-lt">
      <div className="kpis g12-lt-kpis" role="group" aria-label="Filtrar por estado">
        {ESTADOS_LT.map((e) => (
          <button
            key={e.estado}
            type="button"
            className={`kpi${filtro === e.estado ? " activo" : ""}`}
            style={{ ["--k" as string]: e.color }}
            aria-pressed={filtro === e.estado}
            title={filtro === e.estado ? "Quitar el filtro" : `Ver solo ${e.nombre.toLowerCase()}`}
            onClick={() => setFiltro((x) => (x === e.estado ? null : e.estado))}
          >
            <span>{e.nombre}</span>
            <b>{total[e.estado]}</b>
          </button>
        ))}
      </div>

      <Rejilla columnas={columnas} deps={[lt, filtro, b, abierta]}>
        {(c) => <CajaLeadTime key={c.clave} c={c} filas={visibles(c)} filtrado={filtrado} abierta={abierta} onFila={(id) => setAbierta((x) => (x === id ? null : id))} irAConfig={irAConfig} irAHoraCorte={irAHoraCorte} />}
      </Rejilla>
      <p className="g12-lt-pie">Calculado {fechaHora(new Date(lt.calculado))} con las simulaciones guardadas y las matrices y mallas vigentes.</p>
    </div>
  );
}

/**
 * La rejilla de la plantilla: columnas de 470 px escaladas para caber (cuatro,
 * dos o una). Va aparte para que el marco exista al montarse y el ajuste mida
 * desde el principio. Las filas no se igualan: el detalle de una fila alarga su cuadro.
 */
function Rejilla({ columnas, deps, children }: { columnas: { titulo: string; cuadros: CuadroLeadTimeG12[] }[][]; deps: unknown[]; children: (c: CuadroLeadTimeG12) => React.ReactNode }) {
  const { marco, plantilla } = useAjusteG12(deps, 4, false);
  return (
    <section className="bloque g12-hoja">
      <div className="g12-marco" ref={marco}>
        <div className="g12-plantilla g12-lt-plantilla" ref={plantilla}>
          {columnas.map((col, k) => (
            <div className="g12-col" key={k}>
              {col.map((g) => (
                <div className="g12-grupo" key={g.titulo}>
                  <h3 className="g12-titulo">{g.titulo}</h3>
                  {g.cuadros.map(children)}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const COLUMNAS = 8;

function CajaLeadTime({
  c,
  filas,
  filtrado,
  abierta,
  onFila,
  irAConfig,
  irAHoraCorte,
}: {
  c: CuadroLeadTimeG12;
  filas: FilaLeadTimeG12[];
  filtrado: boolean;
  abierta: string | null;
  onFila: (id: string) => void;
  irAConfig: () => void;
  irAHoraCorte: () => void;
}) {
  const color = cuadroG12(c.clave)?.color ?? "azul";
  const cuentas = ESTADOS_LT.filter((e) => c.conteo[e.estado]);

  let cuerpo: React.ReactNode;
  if (!c.grupo)
    cuerpo = (
      <tr>
        <td colSpan={COLUMNAS} className="g12-apagada g12-lt-aviso">
          Sin grupo de Lead time ·{" "}
          <button type="button" className="g12-enlace" onClick={irAConfig}>
            vincúlalo en Configuración
          </button>
        </td>
      </tr>
    );
  else if (!c.filas.length)
    cuerpo = (
      <tr>
        <td colSpan={COLUMNAS} className="g12-apagada g12-lt-aviso">
          {c.aviso ?? "Sin filas"}
        </td>
      </tr>
    );
  else if (!filas.length)
    cuerpo = (
      <tr>
        <td colSpan={COLUMNAS} className="g12-apagada g12-lt-aviso">
          {filtrado ? "Ninguna fila con ese filtro" : "Sin filas"}
        </td>
      </tr>
    );
  else
    cuerpo = filas.map((f) => {
      const id = idFila(c.clave, f);
      const esta = abierta === id;
      const e = ESTADO[f.estado] ?? ESTADO.sin_teorica;
      const fijo = f.corteOrigen === "fila" || f.corteOrigen === "cuadro";
      return (
        <Fragment key={id}>
          <tr
            className={`g12-fila${esta ? " g12-lt-abierta" : ""}`}
            tabIndex={0}
            aria-expanded={esta}
            onClick={() => onFila(id)}
            onKeyDown={(ev) => (ev.key === "Enter" || ev.key === " ") && (ev.preventDefault(), onFila(id))}
          >
            <td className="g12-nombre" title={f.fila}>
              {f.fila}
            </td>
            <td>{f.flujo ?? "—"}</td>
            <td title={f.codigoLeadtime && f.codigoLeadtime !== f.codigo ? `En el grupo: ${f.codigoLeadtime}` : undefined}>{f.codigo ?? "—"}</td>
            <td className={fijo ? "g12-lt-fijo" : undefined} title={f.corte ? `Hora de corte ${ORIGEN_CORTE[f.corteOrigen ?? ""] ?? ""}${fijo && f.corteSimulador ? ` (la del simulador: ${f.corteSimulador})` : ""}` : undefined}>
              {f.corte ?? "—"}
            </td>
            <td>{fechaCorta(f.teorica)}</td>
            <td>{fechaCorta(f.simulada)}</td>
            <td className={`g12-num g12-lt-desfase${tonoDesfase(f.desfase)}`}>{desfase(f.desfase)}</td>
            <td>
              <span className={`g12-lt-estado ${e.tono}`}>{e.nombre}</span>
            </td>
          </tr>
          {esta && (
            <tr className="g12-lt-det-fila">
              <td colSpan={COLUMNAS}>
                <Detalle f={f} irAHoraCorte={irAHoraCorte} />
              </td>
            </tr>
          )}
        </Fragment>
      );
    });

  return (
    <div className={`g12-caja g12-${color} g12-lt-caja`} data-clave={c.clave}>
      <table className="g12-tabla">
        <colgroup>
          <col />
          <col style={{ width: "7%" }} />
          <col style={{ width: "10%" }} />
          <col style={{ width: "9%" }} />
          <col style={{ width: "10%" }} />
          <col style={{ width: "10%" }} />
          <col style={{ width: "7%" }} />
          <col style={{ width: "17%" }} />
        </colgroup>
        <thead>
          <tr>
            <th colSpan={COLUMNAS}>
              {c.titulo.toUpperCase()}
              {c.grupo && (
                <span className="g12-lt-grupo" title={c.grupo.tipo === "matriz" ? "Grupo de matrices" : "Grupo de mallas"}>
                  {" "}
                  · {c.grupo.nombre}
                </span>
              )}
            </th>
          </tr>
          <tr>
            <th>SUCURSAL</th>
            <th>FLUJO</th>
            <th>CÓDIGO</th>
            <th>CORTE</th>
            <th title="Fecha teórica: el despacho de la matriz o malla">TEÓRICA</th>
            <th title="Fecha del simulador">SIMUL.</th>
            <th>DESF.</th>
            <th>ESTADO</th>
          </tr>
        </thead>
        <tbody>{cuerpo}</tbody>
        {c.grupo && c.filas.length > 0 && (
          <tfoot>
            <tr className="g12-total">
              <td colSpan={COLUMNAS}>
                <div className="g12-lt-pie-caja">
                  <span className="g12-lt-cuentas">
                    {cuentas.map((e) => (
                      <span key={e.estado} className={`g12-lt-estado ${e.tono}`}>
                        {c.conteo[e.estado]} {e.nombre.toLowerCase()}
                      </span>
                    ))}
                  </span>
                  {c.generado && <span className="g12-lt-generado">simulado {fechaHora(new Date(c.generado))}</span>}
                </div>
              </td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

function Detalle({ f, irAHoraCorte }: { f: FilaLeadTimeG12; irAHoraCorte: () => void }) {
  return (
    <div className="g12-lt-det">
      <dl>
        <div>
          <dt>En el grupo</dt>
          <dd>{f.nombre ? `${f.nombre} (${f.codigoLeadtime ?? "—"})` : "—"}</dd>
        </div>
        <div>
          <dt>Con</dt>
          <dd>{f.usada ?? "—"}</dd>
        </div>
        <div>
          <dt>Venta simulada</dt>
          <dd>{ventaRipley(f.ventaEn)}</dd>
        </div>
        <div>
          <dt>Día de venta</dt>
          <dd title="El de la venta o, pasada la hora de corte, el siguiente">{fechaLarga(f.venta)}</dd>
        </div>
        <div>
          <dt>Corte</dt>
          <dd>
            {f.corte ?? "—"}
            {f.corteOrigen && <small> {ORIGEN_CORTE[f.corteOrigen]}</small>}{" "}
            <button type="button" className="g12-enlace" onClick={irAHoraCorte}>
              cambiar
            </button>
          </dd>
        </div>
      </dl>
      {f.motivo && <p className="g12-lt-motivo">{f.motivo}</p>}
      {f.etapas.length > 0 && (
        <table className="g12-lt-etapas">
          <thead>
            <tr>
              <th>Etapa</th>
              <th>Teórica</th>
              <th>Simulador</th>
              <th className="nu">Desfase</th>
            </tr>
          </thead>
          <tbody>
            {f.etapas.map((e) => {
              const d = e.desfase !== undefined ? e.desfase : diasEntre(e.teorica, e.simulada);
              return (
                <tr key={e.etapa}>
                  <td>{NOMBRE_ETAPA[e.etapa] ?? e.etapa}</td>
                  <td>{fechaLarga(e.teorica)}</td>
                  <td>{fechaLarga(e.simulada)}</td>
                  <td className={`nu${tonoDesfase(d)}`}>{desfase(d)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
