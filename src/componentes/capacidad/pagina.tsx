"use client";

import { useCallback, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Icono } from "../icono";
import { useNotificar } from "../notas";
import { TablaDias } from "./tabla-dias";
import { aIso, DIAS_CORTOS, nf } from "@/lib/formato";
import type { Semana } from "@/lib/api/rutas";
import type { AgendaCargada, Cambio, Dia } from "./tipos";
import { useAlCambiar } from "@/hooks/use-al-cambiar";

/*
 * La página de una capacidad: los filtros, el resumen de la agenda con sus
 * cifras y la lista de días. Cada capacidad (picking, despacho, recepción,
 * transferencia) pone sus filtros y cómo se consulta y se guarda.
 */

type Estado = { tipo: "vacio" } | { tipo: "cargando" } | { tipo: "error"; mensaje: string } | { tipo: "listo"; agenda: AgendaCargada; dias: Dia[] };

export function PaginaCapacidad({
  titulo,
  descripcion,
  unidad,
  columnas,
  filtros,
  cargar,
  claveConsulta,
  vacio,
}: {
  titulo: string;
  descripcion: string;
  unidad: string;
  /** Las columnas de la fila de filtros (grid-template-columns) */
  columnas: string;
  filtros: ReactNode;
  /** null mientras falte algo por elegir */
  cargar: (() => Promise<AgendaCargada>) | null;
  /** Cambia cuando cambia lo elegido: se consulta sola */
  claveConsulta: string | null;
  /** Qué falta elegir */
  vacio: string;
}) {
  const [estado, setEstado] = useState<Estado>({ tipo: "vacio" });
  const vigente = useRef(0);

  const consultar = useCallback(async () => {
    if (!cargar) return;
    const yo = ++vigente.current;
    setEstado({ tipo: "cargando" });
    try {
      const agenda = await cargar();
      if (yo === vigente.current) setEstado({ tipo: "listo", agenda, dias: agenda.dias });
    } catch (e) {
      if (yo === vigente.current) setEstado({ tipo: "error", mensaje: (e as Error).message });
    }
  }, [cargar]);

  /*
   * Se consulta sola al montarse y cuando cambia lo elegido. Al volver a este
   * apartado desde otro, no: los días siguen como se dejaron («Consultar» los
   * trae de nuevo).
   */
  useAlCambiar(
    [claveConsulta],
    () => {
      if (claveConsulta) consultar();
      else {
        vigente.current++;
        setEstado({ tipo: "vacio" });
      }
    },
    { alMontar: true },
  );

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    consultar();
  };

  const listo = estado.tipo === "listo" ? estado : null;

  return (
    <>
      <div className="cabecera">
        <div>
          <h1>{titulo}</h1>
          <p>{descripcion}</p>
        </div>
        <button className="btn secundario" disabled={!listo?.dias.length} onClick={() => listo && exportar(listo.agenda.nombreArchivo, listo.dias)}>
          <Icono nombre="bajar" />
          Exportar a Excel
        </button>
      </div>
      <form className="bloque filtros" style={{ gridTemplateColumns: columnas }} onSubmit={enviar}>
        {filtros}
        <button className="btn primario" style={{ height: 38 }} disabled={!cargar || estado.tipo === "cargando"}>
          {estado.tipo === "cargando" ? "Consultando…" : "Consultar"}
        </button>
      </form>

      {estado.tipo === "vacio" && (
        <div className="aviso-linea">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{vacio}</span>
        </div>
      )}
      {estado.tipo === "error" && (
        <div className="aviso-linea error" role="alert">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{estado.mensaje}</span>
        </div>
      )}
      {estado.tipo === "cargando" && (
        <section className="bloque">
          <div style={{ padding: 16, display: "grid", gap: 10 }}>
            {Array.from({ length: 6 }, (_, k) => (
              <div key={k} className="esqueleto" style={{ height: 52 }} />
            ))}
          </div>
        </section>
      )}
      {listo && <Resultado unidad={unidad} agenda={listo.agenda} dias={listo.dias} setDias={(fn) => setEstado((e) => (e.tipo === "listo" ? { ...e, dias: fn(e.dias) } : e))} />}
    </>
  );
}

function Resultado({ unidad, agenda, dias, setDias }: { unidad: string; agenda: AgendaCargada; dias: Dia[]; setDias: (fn: (d: Dia[]) => Dia[]) => void }) {
  const notificar = useNotificar();
  const simples = agenda.resumen.filter((r) => !r.semana);
  const semanas = agenda.resumen.filter((r) => r.semana);
  const activos = dias.filter((d) => d.activo);
  const asig = activos.reduce((s, d) => s + d.asignado, 0);
  const ocup = activos.reduce((s, d) => s + d.ocupado, 0);
  const llenos = activos.filter((d) => d.asignado && d.ocupado / d.asignado >= 1).length;

  // Escribe un día en Ripley y, si se guardó, lo cambia en la lista
  const aplicar = async (i: number, c: Cambio) => {
    const d = dias[i];
    try {
      await agenda.guardar(d, c);
      setDias((todos) => todos.map((x, k) => (k === i ? { ...x, asignado: c.asignado, activo: c.activo } : x)));
      return true;
    } catch (e) {
      notificar(`No se pudo guardar el ${d.fecha.toLocaleDateString("es-PE", { weekday: "long", day: "numeric" })}`, (e as Error).message, "mal");
      return false;
    }
  };

  return (
    <>
      {agenda.aviso && (
        <div className="aviso-linea">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{agenda.aviso}</span>
        </div>
      )}
      <div className="agenda-cab">
        <div className="datos-agenda">
          {simples.map((r) => (
            <div key={r.titulo}>
              <span>{r.titulo}</span>
              <strong className={r.id ? "id" : ""}>{r.valor}</strong>
            </div>
          ))}
          {semanas.length > 0 && (
            <div className="semanas">
              {semanas.map((r) => (
                <div key={r.titulo}>
                  <span>{r.titulo}</span>
                  <strong>{r.valor}</strong>
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="kpis">
          <div className="kpi">
            <span>Ocupado</span>
            <b>{asig ? Math.round((ocup / asig) * 100) : 0}%</b>
            <small>
              {nf(ocup)} de {nf(asig)}
            </small>
          </div>
          <div className="kpi" style={{ ["--k" as string]: "var(--mal)" }}>
            <span>Días llenos</span>
            <b>{llenos}</b>
            <small>de {activos.length} activos</small>
          </div>
          <div className="kpi" style={{ ["--k" as string]: "var(--tenue)" }}>
            <span>Días inactivos</span>
            <b>{dias.length - activos.length}</b>
            <small>de {dias.length}</small>
          </div>
        </div>
      </div>
      <section className="bloque">
        <div className="dias-cab">
          <h3>Días de la agenda</h3>
          <div className="leyenda">
            <span>
              <i style={{ background: "var(--bien)" }} />
              Con holgura
            </span>
            <span>
              <i style={{ background: "var(--alerta)" }} />
              80% o más
            </span>
            <span>
              <i style={{ background: "var(--mal)" }} />
              Lleno
            </span>
            <span>
              <i style={{ background: "var(--tenue)" }} />
              Inactivo
            </span>
          </div>
        </div>
        {dias.length ? (
          <TablaDias dias={dias} unidad={unidad} titulo={agenda.titulo} aplicar={aplicar} />
        ) : (
          <div className="vacio" style={{ padding: "36px 24px" }}>
            <h2>Sin días desde esa fecha</h2>
            <p>La agenda no tiene capacidad creada para esos días. Prueba con otra fecha o con otra agenda.</p>
          </div>
        )}
      </section>
    </>
  );
}

/** La capacidad de cada día de la semana, en mini casillas (L M X J V S D) */
export function SemanaMini({ valores }: { valores: Semana | null | undefined }) {
  const orden = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"] as const;
  return (
    <span className="semana-mini">
      {orden.map((d, k) => {
        const v = valores?.[d];
        return (
          <i key={d}>
            <span>
              <b>{DIAS_CORTOS[k]}</b>
              {typeof v === "number" ? (v ? nf(v) : "—") : v || "—"}
            </span>
          </i>
        );
      })}
    </span>
  );
}

/** Los días en un CSV que abre Excel (con BOM y punto y coma, como lo espera Excel en español) */
function exportar(nombre: string, dias: Dia[]) {
  const filas = [["Fecha", "Día", "Activo", "Asignado", "Ocupado", "Disponible", "Uso %"]].concat(
    dias.map((d) => [aIso(d.fecha), d.fecha.toLocaleDateString("es-PE", { weekday: "long" }), d.activo ? "Sí" : "No", String(d.asignado), String(d.ocupado), String(d.asignado - d.ocupado), d.asignado ? String(Math.round((d.ocupado / d.asignado) * 100)) : ""]),
  );
  const csv = "﻿" + filas.map((f) => f.map((c) => (/[;"\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  Object.assign(document.createElement("a"), { href: url, download: `${nombre}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
