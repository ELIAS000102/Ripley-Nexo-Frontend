"use client";

import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Icono } from "../icono";
import { g12, type CuadroLeadTimeG12, type EstadoLeadTimeG12, type FilaLeadTimeG12 } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { fechaHora } from "@/lib/formato";

/*
 * Lead Time: la fecha que da el simulador en cada fila contra la teórica de la
 * matriz o malla vinculada a su cuadro (la hoja COMPARACION_TEORICA del Excel).
 * El backend la calcula con lo guardado, sin ir a Ripley: cambiar el grupo de
 * un cuadro o cargar otra matriz se ve al volver aquí.
 */

export const ESTADOS_LT: { estado: EstadoLeadTimeG12; nombre: string; tono: string; color: string }[] = [
  { estado: "atraso", nombre: "Atraso", tono: "mal", color: "var(--mal)" },
  { estado: "adelanto", nombre: "Adelanto", tono: "alerta", color: "var(--alerta)" },
  { estado: "ok", nombre: "OK", tono: "bien", color: "var(--bien)" },
  { estado: "sin_fecha", nombre: "Sin fecha", tono: "neutra", color: "var(--tenue)" },
  { estado: "sin_teorica", nombre: "Sin teórica", tono: "neutra", color: "var(--tenue)" },
];
const ESTADO = Object.fromEntries(ESTADOS_LT.map((e) => [e.estado, e])) as Record<EstadoLeadTimeG12, (typeof ESTADOS_LT)[number]>;

const NOMBRE_ETAPA: Record<string, string> = {
  venta: "Venta",
  picking: "Picking",
  transferencia: "Transferencia",
  transito: "Tránsito",
  recepcion: "Recepción",
  recojo: "Recojo",
  despacho: "Despacho",
};

const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
/** "2026-12-03" → "mié 03/12" */
const fecha = (iso: string | null) => {
  if (!iso) return "—";
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${DIAS[new Date(Date.UTC(+a, +m - 1, +d, 12)).getUTCDay()]} ${d}/${m}`;
};
const desfase = (n: number | null) => (n === null ? "—" : n > 0 ? `+${n}` : String(n));
const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function LeadTime({ pais, version, buscar, irAConfig }: { pais: Pais; version: string | undefined; buscar: string; irAConfig: () => void }) {
  const consulta = useQuery({ queryKey: ["g12-leadtime", pais, version], queryFn: () => g12.leadTime(pais), placeholderData: (previo) => previo, staleTime: 0 });
  const [filtro, setFiltro] = useState<EstadoLeadTimeG12 | null>(null);
  const lt = consulta.data;

  const vinculados = useMemo(() => (lt?.cuadros ?? []).filter((c) => c.grupo), [lt]);
  const sinGrupo = (lt?.cuadros ?? []).filter((c) => !c.grupo);
  const total = useMemo(() => {
    const t = Object.fromEntries(ESTADOS_LT.map((e) => [e.estado, 0])) as Record<EstadoLeadTimeG12, number>;
    for (const c of vinculados) for (const e of ESTADOS_LT) t[e.estado] += c.conteo[e.estado];
    return t;
  }, [vinculados]);

  const b = normal(buscar.trim());
  const visibles = (c: CuadroLeadTimeG12) =>
    c.filas.filter((f) => (!filtro || f.estado === filtro) && (!b || [f.fila, f.codigo ?? "", f.nombre ?? "", f.codigoLeadtime ?? ""].some((x) => normal(x).includes(b))));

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

      {sinGrupo.length > 0 && (
        <div className="aviso-linea" role="status">
          <Icono nombre="info" estilo={{ width: 16, flexShrink: 0 }} />
          <span>
            Sin grupo de Lead time: {sinGrupo.map((c) => c.titulo).join(", ")}.{" "}
            <button type="button" className="g12-enlace" onClick={irAConfig}>
              Vincular en Configuración
            </button>
          </span>
        </div>
      )}

      {vinculados.map((c) => (
        <Cuadro key={c.clave} c={c} filas={visibles(c)} filtrado={!!filtro || !!b} />
      ))}
      <p className="g12-lt-pie">Calculado {fechaHora(new Date(lt.calculado))} con las simulaciones guardadas y las matrices y mallas vigentes.</p>
    </div>
  );
}

function Cuadro({ c, filas, filtrado }: { c: CuadroLeadTimeG12; filas: FilaLeadTimeG12[]; filtrado: boolean }) {
  const [abierta, setAbierta] = useState<string | null>(null);
  return (
    <section className="bloque g12-lt-cuadro">
      <header className="g12-lt-cab">
        <h3>{c.titulo}</h3>
        <span className="etiqueta primaria" title={c.grupo!.tipo === "matriz" ? "Grupo de matrices" : "Grupo de mallas"}>
          {c.grupo!.nombre}
        </span>
        <span className="g12-lt-cuentas">
          {ESTADOS_LT.filter((e) => c.conteo[e.estado]).map((e) => (
            <span key={e.estado} className={`etiqueta ${e.tono}`}>
              {c.conteo[e.estado]} {e.nombre.toLowerCase()}
            </span>
          ))}
        </span>
        {c.generado && <span className="g12-lt-generado">simulado {fechaHora(new Date(c.generado))}</span>}
      </header>
      {c.aviso && (
        <div className="aviso-linea" role="status">
          <Icono nombre="info" estilo={{ width: 16, flexShrink: 0 }} />
          <span>{c.aviso}</span>
        </div>
      )}
      {c.filas.length > 0 && (
        <div className="g12-sol-tabla-caja">
          <table className="g12-lt-tabla">
            <thead>
              <tr>
                <th>SUCURSAL</th>
                <th className="ce">FLUJO</th>
                <th>CÓDIGO</th>
                <th className="ce">CORTE</th>
                <th>F. TEÓRICA</th>
                <th>F. SIMULADOR</th>
                <th className="nu">DESFASE</th>
                <th>ESTADO</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => {
                const id = `${f.fila}|${f.flujo}`;
                const abiertaEsta = abierta === id;
                return (
                  <Fragment key={id}>
                    <tr className={abiertaEsta ? "abierta" : ""} onClick={() => setAbierta(abiertaEsta ? null : id)} aria-expanded={abiertaEsta}>
                      <td className="no">
                        <Icono nombre="abajo" estilo={{ width: 13, height: 13, transform: abiertaEsta ? "none" : "rotate(-90deg)", transition: "transform .15s" }} />
                        {f.fila}
                      </td>
                      <td className="ce">{f.flujo ?? "—"}</td>
                      <td className="co">{f.codigo ?? "—"}</td>
                      <td className="ce">{f.corte ?? "—"}</td>
                      <td className="fe">{fecha(f.teorica)}</td>
                      <td className="fe">{fecha(f.simulada)}</td>
                      <td className={`nu ${ESTADO[f.estado].tono}`}>{desfase(f.desfase)}</td>
                      <td>
                        <span className={`etiqueta ${ESTADO[f.estado].tono}`}>{ESTADO[f.estado].nombre}</span>
                      </td>
                    </tr>
                    {abiertaEsta && (
                      <tr className="g12-lt-detalle">
                        <td colSpan={8}>
                          <Detalle f={f} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {!filas.length && (
                <tr>
                  <td colSpan={8} className="vacio">
                    {filtrado ? "Ninguna fila con ese filtro." : "Sin filas."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Detalle({ f }: { f: FilaLeadTimeG12 }) {
  return (
    <div className="g12-lt-det">
      <dl>
        <div>
          <dt>En el grupo</dt>
          <dd>{f.nombre ? `${f.nombre} (${f.codigoLeadtime})` : "—"}</dd>
        </div>
        <div>
          <dt>Con</dt>
          <dd>{f.usada ?? "—"}</dd>
        </div>
        <div>
          <dt>Venta simulada</dt>
          <dd>{f.ventaEn ? fechaHora(new Date(f.ventaEn)) : "—"}</dd>
        </div>
        <div>
          <dt>Día de venta</dt>
          <dd title="El de la venta o, pasada la hora de corte, el siguiente">{fecha(f.venta)}</dd>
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
              const d = e.teorica && e.simulada ? Math.round((Date.parse(e.simulada) - Date.parse(e.teorica)) / 86_400_000) : null;
              return (
                <tr key={e.etapa}>
                  <td>{NOMBRE_ETAPA[e.etapa] ?? e.etapa}</td>
                  <td>{fecha(e.teorica)}</td>
                  <td>{fecha(e.simulada)}</td>
                  <td className={`nu${d ? (d > 0 ? " mal" : " alerta") : ""}`}>{desfase(d)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}
