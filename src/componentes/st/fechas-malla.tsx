"use client";

import {
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type KeyboardEvent,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { Segmento } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { useNotificar } from "@/componentes/notas";
import {
  reporteSt,
  type BuscarFechaSt,
  type ConsultaFechasSt,
  type FilaFechaSt,
} from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";

/*
 * Consultar fechas: de una fecha de recepción a la de su transferencia, o al
 * revés, según la malla vinculada al reporte. La lista se arma en un Excel
 * (código de tienda y fecha) y se pega aquí: la tabla se comporta como la hoja
 * y la respuesta sale en la misma fila, lista para copiarla de vuelta.
 */

interface Fila {
  codigo: string;
  fecha: string;
}
type Columna = keyof Fila;

const MAXIMO = 1000;
const FILAS_INICIALES = 10;
const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const NOMBRE: Record<BuscarFechaSt, string> = {
  transferencia: "Fecha de transferencia",
  recepcion: "Fecha de recepción",
};

const vacia = (): Fila => ({ codigo: "", fecha: "" });
const enBlanco = (f: Fila) => !f.codigo.trim() && !f.fecha.trim();
const completa = (f: Fila) => !!f.codigo.trim() && !!f.fecha.trim();
const claveDe = (f: Fila) => `${f.codigo.trim()}\t${f.fecha.trim()}`;

/** Con sitio para seguir escribiendo: las que haya, y al menos una libre al final */
function conHueco(filas: Fila[]): Fila[] {
  const n = filas.findLastIndex((f) => !enBlanco(f)) + 1;
  const total = Math.min(MAXIMO, Math.max(FILAS_INICIALES, n + 1));
  return Array.from({ length: total }, (_, i) => filas[i] ?? vacia());
}

/**
 * Las celdas copiadas de Excel (columnas con tabulador). El encabezado solo se
 * quita al pegar desde la primera fila: más abajo correría las fechas de sitio.
 */
function celdasDe(texto: string, desdeArriba: boolean): string[][] {
  const lineas = texto.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
  const celdas = lineas.map((l) =>
    l.split(l.includes("\t") ? "\t" : ";").map((c) => c.trim()),
  );
  const conTexto = celdas[0].some((c) => c);
  const encabezado =
    desdeArriba && conTexto && !celdas[0].some((c) => /\d/.test(c));
  return encabezado ? celdas.slice(1) : celdas;
}

/** En el mismo orden en que venían, para que Excel las lea bien al pegarlas */
function paraExcel(iso: string, orden: ConsultaFechasSt["orden"] = "dma") {
  const [a, m, d] = iso.split("-");
  return orden === "mda" ? `${m}/${d}/${a}` : `${d}/${m}/${a}`;
}
const legible = (iso: string) => paraExcel(iso);
const semana = (iso: string) =>
  DIAS[new Date(`${iso}T12:00:00Z`).getUTCDay()];

/** Lo que conviene saber de una fila: por qué no hay fecha, o qué tiene de especial */
function notaDe(f: FilaFechaSt): string {
  if (f.error) return f.error;
  const notas: string[] = [];
  const otras = f.resultado?.otras ?? [];
  if (otras.length)
    notas.push(
      `También llega${otras.length > 1 ? "n las" : " la"} del ${otras.map(legible).join(" y ")}.`,
    );
  if (f.bloqueo)
    notas.push(
      `La tienda está en ${f.bloqueo.tipo} del ${legible(f.bloqueo.desde)} al ${legible(f.bloqueo.hasta)}: la recepción pasaría al ${legible(f.bloqueo.pasaA)}.`,
    );
  return notas.join(" ");
}

export function ConsultaFechas({
  pais,
  visible,
}: {
  pais: Pais;
  /** La lista no se pierde al cambiar de pestaña: sigue montada, sin verse */
  visible: boolean;
}) {
  const notificar = useNotificar();
  const [buscar, setBuscar] = useState<BuscarFechaSt>("transferencia");
  const [filas, setFilas] = useState<Fila[]>(() => conHueco([]));
  // Lo que se consulta: al pegar, o al salir de la celda que se escribe
  const [pedidas, setPedidas] = useState<Fila[]>([]);
  const cuerpo = useRef<HTMLTableSectionElement>(null);

  const consulta = useQuery({
    queryKey: ["st-fechas", pais, buscar, pedidas],
    queryFn: async () => {
      const r = await reporteSt.fechas(pais, buscar, pedidas);
      return {
        ...r,
        porClave: new Map(pedidas.map((p, i) => [claveDe(p), r.filas[i]])),
      };
    },
    enabled: pedidas.length > 0,
    retry: false,
    // Mientras se corrige una fila, las demás conservan su respuesta
    placeholderData: (previa) =>
      pedidas.length && previa?.buscar === buscar ? previa : undefined,
  });
  const datos = pedidas.length && !consulta.isError ? consulta.data : undefined;
  const respuestas = filas.map((f) =>
    completa(f) ? datos?.porClave.get(claveDe(f)) : undefined,
  );
  const conFecha = respuestas.filter((r) => r?.resultado).length;
  const sinFecha = respuestas.filter((r) => r?.error).length;

  const cambiar = (nuevas: Fila[], consultar: boolean) => {
    setFilas(conHueco(nuevas));
    if (consultar) setPedidas(nuevas.filter(completa));
  };
  const escribir = (i: number, columna: Columna, valor: string) =>
    cambiar(
      filas.map((f, k) => (k === i ? { ...f, [columna]: valor } : f)),
      false,
    );

  const pegar = (texto: string, i: number, columna: Columna) => {
    const celdas = celdasDe(texto, i === 0);
    if (!celdas.length) return;
    // Una lista entera desde la primera celda reemplaza a la que había
    const entera =
      i === 0 && columna === "codigo" && celdas.some((c) => c.length > 1);
    const nuevas = entera ? [] : [...filas];
    celdas.forEach((c, k) => {
      const f = nuevas[i + k] ?? vacia();
      nuevas[i + k] =
        columna === "fecha"
          ? { ...f, fecha: c[0] }
          : { codigo: c[0], fecha: c[1] ?? f.fecha };
    });
    if (nuevas.length > MAXIMO)
      notificar(
        `Solo entran ${MAXIMO} filas`,
        `Quedaron fuera ${nuevas.length - MAXIMO}: pégalas en otra consulta.`,
        "mal",
      );
    cambiar(nuevas.slice(0, MAXIMO), true);
  };
  const alPegar = (
    e: ClipboardEvent<HTMLInputElement>,
    i: number,
    columna: Columna,
  ) => {
    const texto = e.clipboardData.getData("text/plain");
    // Un valor suelto se pega en la celda como siempre
    if (!/[\t\n\r]/.test(texto.trimEnd())) return;
    e.preventDefault();
    pegar(texto, i, columna);
  };

  // Ctrl+V sin haber pulsado ninguna celda: la lista entra desde la primera
  const pegarDesdeFuera = useRef(pegar);
  useEffect(() => {
    pegarDesdeFuera.current = pegar;
  });
  useEffect(() => {
    if (!visible) return;
    const oir = (e: globalThis.ClipboardEvent) => {
      const en = e.target as HTMLElement | null;
      if (en?.closest?.("input, textarea, [contenteditable='true']")) return;
      const texto = e.clipboardData?.getData("text/plain") ?? "";
      if (!texto.trim()) return;
      e.preventDefault();
      pegarDesdeFuera.current(texto, 0, "codigo");
    };
    document.addEventListener("paste", oir);
    return () => document.removeEventListener("paste", oir);
  }, [visible]);

  /** Enter y las flechas suben y bajan por la columna, como en la hoja */
  const mover = (
    e: KeyboardEvent<HTMLInputElement>,
    i: number,
    columna: Columna,
  ) => {
    const paso =
      e.key === "ArrowUp" ? -1 : ["Enter", "ArrowDown"].includes(e.key) ? 1 : 0;
    if (!paso) return;
    e.preventDefault();
    cuerpo.current
      ?.querySelector<HTMLInputElement>(`[data-celda="${i + paso}-${columna}"]`)
      ?.focus();
  };

  const copiar = async (soloFecha: boolean) => {
    if (!datos) return;
    const n = filas.findLastIndex((f) => !enBlanco(f)) + 1;
    const f = (iso?: string | null) => (iso ? paraExcel(iso, datos.orden) : "");
    const lineas = filas.slice(0, n).map((fila, i) => {
      const r = respuestas[i];
      if (soloFecha) return f(r?.resultado?.fecha);
      return [
        r?.codigo ?? fila.codigo,
        r?.tienda ?? "",
        r?.dada ? f(r.dada) : fila.fecha,
        f(r?.resultado?.fecha),
        r?.resultado?.dias ?? "",
        r?.resultado?.malla ?? "",
        r ? notaDe(r) : "",
      ].join("\t");
    });
    const encabezado = [
      "Código",
      "Tienda",
      NOMBRE[dada],
      NOMBRE[buscar],
      "Días",
      "Malla",
      "Observación",
    ].join("\t");
    try {
      await navigator.clipboard.writeText(
        (soloFecha ? lineas : [encabezado, ...lineas]).join("\r\n"),
      );
      notificar(
        soloFecha ? "Fechas copiadas" : "Tabla copiada",
        soloFecha
          ? "Van en el mismo orden que tu lista: pégalas al lado en el Excel."
          : "Pégala en una hoja de Excel.",
      );
    } catch {
      notificar(
        "No se pudo copiar",
        "El navegador no dejó usar el portapapeles.",
        "mal",
      );
    }
  };

  const dada: BuscarFechaSt =
    buscar === "transferencia" ? "recepcion" : "transferencia";
  const algo = filas.some((f) => !enBlanco(f));

  return (
    <section className="bloque st-caja" hidden={!visible}>
      <div className="st-cf-barra">
        <div className="st-cf-que">
          <span>Quiero saber la</span>
          <Segmento
            etiqueta="Fecha que quieres saber"
            valor={buscar}
            onCambio={setBuscar}
            opciones={[
              { valor: "transferencia", texto: NOMBRE.transferencia },
              { valor: "recepcion", texto: NOMBRE.recepcion },
            ]}
          />
        </div>
        <div className="st-cf-acciones">
          <button
            type="button"
            className="btn fantasma"
            disabled={!algo}
            onClick={() => cambiar([], true)}
          >
            Limpiar
          </button>
          <button
            type="button"
            className="btn secundario"
            disabled={!conFecha}
            onClick={() => copiar(true)}
            title="Solo la columna del resultado, en el mismo orden que tu lista"
          >
            Copiar solo fechas
          </button>
          <button
            type="button"
            className="btn primario"
            disabled={!conFecha && !sinFecha}
            onClick={() => copiar(false)}
          >
            <Icono nombre="copiar" />
            Copiar tabla
          </button>
        </div>
      </div>
      <p className="st-cf-guia">
        Copia de tu Excel dos columnas, el código de tienda y la{" "}
        {NOMBRE[dada].toLowerCase()}, y pégalas aquí con Ctrl+V.
      </p>

      {consulta.isError && pedidas.length > 0 && (
        <div className="aviso-linea error" role="alert">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{(consulta.error as Error).message}</span>
        </div>
      )}
      {datos?.malla.aviso && (
        <div className="aviso-linea">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{datos.malla.aviso}</span>
        </div>
      )}
      {datos?.orden === "mda" && (
        <div className="aviso-linea">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>
            Tus fechas vienen como mes/día/año y así se leyeron. Al copiar,
            salen igual.
          </span>
        </div>
      )}

      <div className="st-cf-scroll">
        <table className="st-cf">
          <thead>
            <tr>
              <th className="cf-n" aria-label="Fila" />
              <th>Código de tienda</th>
              <th>{NOMBRE[dada]}</th>
              <th>{NOMBRE[buscar]}</th>
              <th>Tienda</th>
              <th>Malla</th>
              <th className="cf-nota">Observación</th>
            </tr>
          </thead>
          <tbody ref={cuerpo}>
            {filas.map((f, i) => {
              const r = respuestas[i];
              const celda = (columna: Columna, etiqueta: string) => (
                <td className="cf-entrada">
                  <input
                    data-celda={`${i}-${columna}`}
                    value={f[columna]}
                    aria-label={`${etiqueta}, fila ${i + 1}`}
                    autoComplete="off"
                    spellCheck={false}
                    onChange={(e) => escribir(i, columna, e.target.value)}
                    onBlur={() => cambiar(filas, true)}
                    onPaste={(e) => alPegar(e, i, columna)}
                    onKeyDown={(e) => mover(e, i, columna)}
                  />
                </td>
              );
              return (
                <tr key={i} className={r?.error ? "cf-mal" : undefined}>
                  <td className="cf-n">{i + 1}</td>
                  {celda("codigo", "Código de tienda")}
                  {celda("fecha", NOMBRE[dada])}
                  <td className="cf-fecha">
                    {r?.resultado && (
                      <>
                        <small>{semana(r.resultado.fecha)}</small>
                        <b>{legible(r.resultado.fecha)}</b>
                      </>
                    )}
                  </td>
                  <td>{r?.tienda}</td>
                  <td title={r?.resultado ? `Etiqueta ${r.resultado.etiqueta}, ${r.resultado.dias} días de la transferencia a la recepción` : undefined}>
                    {r?.resultado &&
                      (datos?.malla.grupos && r.leadtime
                        ? `${r.leadtime} · ${r.resultado.malla}`
                        : r.resultado.malla)}
                  </td>
                  <td className="cf-nota">
                    {r
                      ? notaDe(r)
                      : !enBlanco(f) && !completa(f)
                        ? f.codigo.trim()
                          ? "Falta la fecha."
                          : "Falta el código de tienda."
                        : ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="st-cf-pie" role="status">
        {consulta.isFetching
          ? "Calculando…"
          : datos
            ? `${conFecha} con fecha${sinFecha ? `, ${sinFecha} sin fecha` : ""}. ${datos.malla.grupos ? `Mallas: ${datos.malla.grupos.map((g) => g.nombre).join(", ")}` : `Malla: ${datos.malla.grupo?.nombre ?? datos.malla.base}`}.`
            : ""}
      </p>
    </section>
  );
}
