"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Icono } from "../icono";
import { useNotificar } from "../notas";
import { usePreguntar } from "../preguntar";
import { ApiError } from "@/lib/api/cliente";
import { g12, type EstadoG12, type MiExcelG12 } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { fechaHora, hora, nf } from "@/lib/formato";
import { fechaG12 } from "./plantilla";

/*
 * Las unidades de Despacho a domicilio Lima salen del Oracle interno, al que
 * el backend no llega: las sube el Excel de carga que cada persona tiene
 * abierto en una PC con la red de Ripley. Al actualizar, el backend las pide;
 * aquí se ve el pedido paso a paso (pedidas → subiendo → en el G12).
 */

type Oracle = NonNullable<EstadoG12["oracle"]>;
const hace = (iso: string) => Date.now() - new Date(iso).getTime();
/** Un Excel que preguntó hace menos de 3 min está abierto */
export const excelVivo = (vistoEn: string | null) => !!vistoEn && hace(vistoEn) < 3 * 60_000;
export const excelDe = (email: string | null, yo?: string) => (!email ? "un Excel de carga" : email === yo ? "tu Excel" : `el Excel de ${email}`);
/**
 * Desde cuándo vale la plantilla del Excel de carga (2026-12-14, commit f964504 del backend): sin
 * internet ya no acumula avisos que bloquean el libro. Uno descargado antes (o con clave a mano, que
 * no dice de cuándo es el Excel) tiene las consultas viejas: hay que descargarlo otra vez. Al cambiar
 * otra vez la plantilla, se sube esta fecha.
 */
export const EXCEL_CARGA_VIGENTE_DESDE = "2026-12-14T19:45:00Z";
export const excelViejo = (mi: MiExcelG12 | undefined) =>
  !!mi?.tieneClave && (mi.origen !== "descarga" || !mi.creadaEn || new Date(mi.creadaEn).getTime() < new Date(EXCEL_CARGA_VIGENTE_DESDE).getTime());

/** Descargar el Excel de carga de quien mira: si ya tiene uno, pregunta antes de reemplazarlo */
function useDescargarExcel(pais: Pais) {
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const cliente = useQueryClient();
  const [trabajando, setTrabajando] = useState(false);
  const descargar = async (reemplazar = false): Promise<void> => {
    setTrabajando(true);
    try {
      await g12.excelOracle(pais, reemplazar);
      notificar("Excel de carga descargado", "Ábrelo en una PC con la red de Ripley y pulsa «Habilitar contenido»: desde ahí sube solo. Cierra el anterior.");
      cliente.invalidateQueries({ queryKey: ["g12-estado", pais] });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setTrabajando(false);
        if (await preguntar("Descargar otra vez tu Excel de carga", [e.message, "Ábrelo en una PC con la red de Ripley y cierra el anterior: solo sube el último que descargues."], { si: "Descargar el nuevo", peligro: true })) return descargar(true);
        return;
      }
      notificar("No se pudo descargar", (e as Error).message, "mal");
    } finally {
      setTrabajando(false);
    }
  };
  return { descargar, trabajando };
}

/** «Ahora no» del aviso de Excel viejo: hasta mañana, por persona y país */
const claveAhoraNo = (pais: Pais) => `ripley-track:excel-carga-viejo:${pais}`;
const hoyLocal = () => new Date().toLocaleDateString("en-CA");

/**
 * El aviso de toda la página G12 para quien tiene un Excel de carga con las consultas de antes:
 * que lo descargue otra vez (sin internet, el viejo se llena de avisos y deja de cargar).
 */
export function AvisoExcelViejo({ oracle, pais }: { oracle: Oracle | undefined; pais: Pais }) {
  const { descargar, trabajando } = useDescargarExcel(pais);
  const [oculto, setOculto] = useState(true);
  useEffect(() => {
    // localStorage solo existe en el navegador: se lee al montar
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setOculto(localStorage.getItem(claveAhoraNo(pais)) === hoyLocal());
  }, [pais]);
  const mi = oracle?.miExcel;
  if (oculto || !excelViejo(mi)) return null;
  const quedan = (mi!.descargasMaximas ?? 3) - (mi!.descargasHoy ?? 0);
  return (
    <div className="aviso-linea alerta g12-excel-viejo" role="status">
      <Icono nombre="bajar" estilo={{ width: 16, flex: "none" }} />
      <span>
        <b>Vuelve a descargar tu Excel de carga del Oracle.</b> Hay una versión nueva: sin internet ya no se llena de errores ni bloquea la carga. El que tienes {mi!.origen === "descarga" && mi!.creadaEn ? `(descargado el ${fechaHora(new Date(mi!.creadaEn))}) ` : ""}
        sigue con la versión anterior; al descargar el nuevo, el anterior deja de subir.
      </span>
      <span className="g12-excel-viejo-acciones">
        <button className="btn secundario chico" disabled={trabajando || quedan <= 0} onClick={() => descargar(false)} title={quedan <= 0 ? "Ya usaste las descargas de hoy" : undefined}>
          {trabajando ? <span className="giro-chico" /> : <Icono nombre="bajar" />}
          Descargar el nuevo
        </button>
        <button
          className="btn fantasma chico"
          onClick={() => {
            localStorage.setItem(claveAhoraNo(pais), hoyLocal());
            setOculto(true);
          }}
        >
          Ahora no
        </button>
      </span>
    </div>
  );
}

const haceTexto = (iso: string) => {
  const s = Math.max(0, Math.round(hace(iso) / 1000));
  return s < 60 ? `hace ${s} s` : s < 3600 ? `hace ${Math.round(s / 60)} min` : `el ${fechaHora(new Date(iso))}`;
};

/** El seguimiento del pedido de unidades; nada si no hay uno reciente */
export function OracleProgreso({ oracle, yo }: { oracle: Oracle | undefined; yo?: string }) {
  const p = oracle?.pedido;
  if (!p) return null;
  if (p.estado === "atendido" && (!p.atendidoEn || hace(p.atendidoEn) > 15 * 60_000)) return null;
  if (p.estado === "vencido" && hace(p.creadoEn) > 30 * 60_000) return null;
  const conectados = oracle!.conectados ?? [];
  const carga = oracle!.carga;
  type Paso = { titulo: string; sub?: string; estado: string; detalle?: string };
  const pasos: Paso[] = [{ titulo: "Pedidas", sub: hora(new Date(p.creadoEn)), estado: "hecho", detalle: `Las pidió ${p.usuarioEmail ?? "—"} al actualizar` }];
  let texto: string;
  let clase = "";
  if (p.estado === "pendiente" && p.tomadoPorEmail) {
    pasos.push({ titulo: "Subiendo", sub: p.tomadoPorEmail === yo ? "tu Excel" : p.tomadoPorEmail, estado: "actual" }, { titulo: "En el G12", estado: "pendiente" });
    texto = `${excelDe(p.tomadoPorEmail, yo)} está consultando el Oracle y subiendo las unidades.`;
  } else if (p.estado === "pendiente") {
    const sinExcel = !conectados.length && !p.dirigido;
    pasos.push(
      { titulo: sinExcel ? "Sin Excel abierto" : "Esperando al Excel", sub: p.dirigido ? (p.usuarioEmail === yo ? "el tuyo" : (p.usuarioEmail ?? "")) : `${conectados.length} conectado${conectados.length === 1 ? "" : "s"}`, estado: sinExcel ? "aviso" : "actual" },
      { titulo: "En el G12", estado: "pendiente" },
    );
    texto = sinExcel
      ? `No hay ningún Excel de carga abierto: se suben cuando alguien abra el suyo${carga ? `. Mientras, el G12 usa las del ${fechaHora(new Date(carga.cargadoEn))}` : ""}.`
      : p.dirigido
        ? `Pedidas a ${excelDe(p.usuarioEmail, yo)}: suele tomarlas en menos de un minuto (si no, a los 2 min las toma cualquier Excel conectado).`
        : "Las tomará el primer Excel de carga conectado que pregunte (en menos de un minuto).";
    if (sinExcel) clase = "aviso";
  } else if (p.estado === "atendido") {
    pasos.push({ titulo: "Subidas", sub: p.atendidoPorEmail === yo ? "tu Excel" : (p.atendidoPorEmail ?? ""), estado: "hecho" }, { titulo: "En el G12", sub: p.atendidoEn ? hora(new Date(p.atendidoEn)) : "", estado: "hecho" });
    texto = `Subidas por ${excelDe(p.atendidoPorEmail, yo)}${carga ? `: ${nf(carga.filas)} filas${carga.desde && carga.hasta ? ` del ${fechaG12(carga.desde)} al ${fechaG12(carga.hasta)}` : ""}` : ""}. El G12 ya las usa.`;
    clase = "listo";
  } else {
    pasos.push({ titulo: "Ningún Excel respondió", estado: "fallo" }, { titulo: "En el G12", estado: "pendiente" });
    texto = `El pedido venció sin respuesta${carga ? `: el G12 sigue con las del ${fechaHora(new Date(carga.cargadoEn))}` : ""}. Abre tu Excel de carga y vuelve a actualizar DD Lima.`;
    clase = "mal";
  }
  return (
    <div className={`bloque g12-oracle ${clase}`} aria-live="polite">
      <span className="g12-oracle-et">
        Unidades de DD Lima <small>Oracle · Excel de carga</small>
      </span>
      <ol className="g12-pasos">
        {pasos.map((x, k) => (
          <li key={k} className={x.estado} title={x.detalle}>
            <i aria-hidden="true">
              {x.estado === "hecho" && <Icono nombre="check" />}
              {x.estado === "fallo" && <Icono nombre="cerrar" />}
            </i>
            {x.titulo}
            {x.sub && <small>{x.sub}</small>}
          </li>
        ))}
      </ol>
      <span className="g12-oracle-texto">{texto}</span>
    </div>
  );
}

/** Configuración: el Excel de carga de quien mira, si está abierto y quién más está conectado */
export function OracleConexion({ oracle, yo, pais }: { oracle: Oracle | undefined; yo?: string; pais: Pais }) {
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const cliente = useQueryClient();
  const { descargar: descargarExcel, trabajando } = useDescargarExcel(pais);
  const [clave, setClave] = useState<string | null>(null);
  const mi = oracle?.miExcel;
  const conectados = oracle?.conectados ?? [];
  const quedan = mi ? (mi.descargasMaximas ?? 3) - (mi.descargasHoy ?? 0) : 0;

  const crearClave = async () => {
    const tiene = mi?.tieneClave;
    const ok = await preguntar(
      tiene ? "Cambiar mi clave de carga" : "Crear una clave a mano",
      [
        "Se crea una clave para tu Excel de carga del Oracle. Se enseña una sola vez: pégala en «Clave de carga», en la hoja «Claves» del Excel.",
        "Lo normal es descargar tu Excel, que ya la lleva dentro; esto es para cambiarla sin descargarlo otra vez.",
        ...(tiene ? ["La que tenías deja de valer: tu Excel dejará de subir hasta que pongas la nueva."] : []),
      ],
      { si: tiene ? "Cambiar la clave" : "Crear la clave", peligro: tiene },
    );
    if (!ok) return;
    try {
      const r = await g12.claveOracle();
      setClave(r.clave);
      cliente.invalidateQueries({ queryKey: ["g12-estado", pais] });
    } catch (e) {
      notificar("No se pudo crear la clave", (e as Error).message, "mal");
    }
  };

  let linea: React.ReactNode = "Cargando…";
  if (mi) {
    if (!mi.tieneClave)
      linea = (
        <>
          <span className="g12-punto" />
          <b>Todavía no tienes Excel de carga</b> · descárgalo y ábrelo en una PC con la red de Ripley
        </>
      );
    else if (excelVivo(mi.vistoEn))
      linea = (
        <>
          <span className="g12-punto vivo" />
          <b>Tu Excel está abierto</b> · preguntó {haceTexto(mi.vistoEn!)}
        </>
      );
    else
      linea = (
        <>
          <span className="g12-punto" />
          <b>Tu Excel no está abierto</b> · {mi.vistoEn ? `preguntó por última vez ${haceTexto(mi.vistoEn)}` : "todavía no se ha conectado"}
        </>
      );
  }
  const sub = mi
    ? [
        conectados.length ? `Conectados ahora: ${conectados.map((c) => (c === yo ? "el tuyo" : c)).join(", ")}` : "Ningún Excel conectado ahora",
        mi.tieneClave && mi.creadaEn ? `${mi.origen === "descarga" ? "descargado" : "clave a mano"} el ${fechaHora(new Date(mi.creadaEn))}` : "",
        `descargas de hoy: ${mi.descargasHoy ?? 0} de ${mi.descargasMaximas ?? 3}`,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <section className="bloque g12-conexion">
      <div className="g12-conexion-cab">
        <span className="g12-conexion-icono" aria-hidden="true">
          <Icono nombre="bajar" />
        </span>
        <div>
          <b>Excel de carga del Oracle</b>
          <small>Sube las unidades de DD Lima al actualizar el G12</small>
        </div>
      </div>
      <div className="g12-conexion-linea">{linea}</div>
      {sub && <div className="g12-conexion-sub">{sub}</div>}
      {excelViejo(mi) && (
        <div className="g12-conexion-sub g12-excel-viejo-linea">
          <b>Tu Excel es de una versión anterior:</b> descárgalo otra vez (sin internet, el viejo se llena de errores y bloquea la carga).
        </div>
      )}
      <div className="g12-conexion-acciones">
        <button className="btn secundario chico" disabled={!mi || quedan <= 0 || trabajando} onClick={() => descargarExcel(false)} title="Tu Excel de carga, con una clave nueva dentro: el que tuvieras antes deja de subir">
          {trabajando ? <span className="giro-chico" /> : <Icono nombre="bajar" />}
          {mi?.tieneClave && mi.origen === "descarga" ? "Descargar otra vez mi Excel" : "Descargar mi Excel de carga"}
        </button>
        <button className="btn fantasma chico" disabled={!mi} onClick={crearClave}>
          {mi?.tieneClave ? "Cambiar mi clave" : "Crear una clave a mano"}
        </button>
      </div>
      {clave && (
        <div className="g12-clave">
          <span>Tu clave de carga (no se vuelve a mostrar):</span>
          <code>{clave}</code>
          <button
            className="btn secundario chico"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(clave);
                notificar("Clave copiada", "Pégala en la hoja «Claves» de tu Excel.");
              } catch {
                notificar("Selecciona la clave y cópiala a mano", "", "alerta");
              }
            }}
          >
            <Icono nombre="copiar" />
            Copiar
          </button>
        </div>
      )}
      <details className="g12-ayuda">
        <summary>¿Cómo funciona?</summary>
        <p>
          Al actualizar el G12, las unidades se piden primero a tu Excel y, si no está abierto, al de cualquier compañero conectado. Cada persona descarga el suyo: lleva su correo y su clave de carga dentro. Ábrelo en una PC con la red de Ripley y pulsa «Habilitar contenido»: desde ahí sube solo.
        </p>
      </details>
    </section>
  );
}
