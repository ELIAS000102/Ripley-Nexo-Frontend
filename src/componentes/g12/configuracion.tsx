"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Flotante, navegarConFlechas, useFlotante } from "../flotante";
import { Desplegable, Interruptor, Segmento } from "../controles";
import { Icono } from "../icono";
import { useNotificar } from "../notas";
import { usePreguntar } from "../preguntar";
import { ApiError } from "@/lib/api/cliente";
import { g12, type BloqueConfigG12, type ClaveG12, type ConfiguracionG12, type EstadoG12, type LecturaConfigG12, type PruebaG12, type TipoBloqueG12, type TipoSolicitud } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { fechaHora, nf } from "@/lib/formato";
import { OracleConexion } from "./oracle";
import { fechaG12 } from "./plantilla";
import { NOMBRE_TIPO_G12 } from "./peticiones";
import { CATALOGOS } from "../atajos/campos";
import { CampoSugerido } from "../atajos/editor";
import { AgendaDespachoCampo, AgendaPickingCampo, AgendaRecepcionCampo, CampoAlmacen, CampoOficina, CampoOperador, ZonaDespachoCampo } from "../agendas/campos-agenda";

/*
 * La configuración del G12 de un país: las filas de cada cuadro y los bloques
 * que las calculan, el resumen de consumo y las agendas de Solicitudes. Se
 * edita en un borrador y se guarda entera; si otra persona guardó después, se
 * pregunta antes de pisar sus cambios.
 */

interface CuadroConfig {
  clave: ClaveG12;
  titulo: string;
  color: string;
  tipos: TipoBloqueG12[];
  pista: string;
}
const CUADROS: CuadroConfig[] = [
  { clave: "dd_lima", titulo: "Despacho domicilio (DD Lima)", color: "naranja", tipos: ["simulacion", "capacidad", "despacho", "picking"], pista: "Fecha: el simulador. Capacidad: una agenda o un cupo a mano. Las unidades llegan del Oracle." },
  { clave: "sfs", titulo: "Ship from store", color: "naranja", tipos: ["simulacion", "despacho", "capacidad"], pista: "Fecha: el simulador (DT). Capacidad: la agenda de despacho de su zona ese día." },
  { clave: "store_to_store", titulo: "Store to store", color: "naranja", tipos: ["picking"], pista: "Fecha: el primer día activo y con cupo de su picking en los próximos 10." },
  { clave: "pickup_lima", titulo: "Pickup in store - Lima", color: "azul", tipos: ["simulacion", "picking"], pista: "Fecha: RE si da fecha, si no RT. Capacidad: el picking de ese flujo (con RT, el día anterior)." },
  { clave: "pickup_provincia", titulo: "Pickup in store - Provincia", color: "azul", tipos: ["simulacion", "picking"], pista: "Igual que Lima." },
  { clave: "sts_lima", titulo: "Site to store - Lima", color: "morado", tipos: ["simulacion", "recepcion"], pista: "Fecha: SE si da fecha (y su recepción SE está abierta hoy), si no ST. Capacidad: la recepción de ese flujo el mismo día." },
  { clave: "sts_provincia", titulo: "Site to store - Provincia", color: "morado", tipos: ["simulacion", "recepcion"], pista: "Igual que Lima." },
  { clave: "dd_troncal", titulo: "DD provincia troncal (Flota exclusiva)", color: "rojo", tipos: ["simulacion", "despacho", "capacidad"], pista: "Fecha: el simulador. Capacidad: la zona de despacho (suma sus agendas)." },
  { clave: "retiro_cercano", titulo: "Retiro cercano CD", color: "celeste", tipos: ["picking"], pista: "El primer día activo y con cupo del picking RC del CD." },
  { clave: "se_express", titulo: "Site to store express", color: "morado", tipos: ["picking"], pista: "El primer día activo y con cupo del picking SE del CD, solo de lunes a viernes." },
  { clave: "sg_lima", titulo: "Site to store GV (SG) - Lima", color: "morado", tipos: ["simulacion", "recepcion"], pista: "Gran volumen, del CD Aldeas. Fecha: el simulador con SG. Capacidad: la recepción SG de la tienda ese día. Si aún no se guardó, viene propuesto con la ST y las recepciones SG de Solicitudes." },
  { clave: "sg_provincia", titulo: "Site to store GV (SG) - Provincia", color: "morado", tipos: ["simulacion", "recepcion"], pista: "Igual que Lima." },
  { clave: "dd_courier_bt", titulo: "DD Courrier BT", color: "rojo", tipos: ["simulacion", "despacho", "capacidad"], pista: "Big Ticket a provincia por courier, del CD Aldeas: una fila por OPL. Fecha: el simulador. Capacidad: la zona de despacho (suma sus agendas) o un cupo a mano. Sale en «GV - BT»." },
  { clave: "picking_aldeas", titulo: "Picking CD Aldeas", color: "celeste", tipos: ["picking"], pista: "Las jornadas S y SG del CD Aldeas (20096): su agenda de picking, el primer día con cupo. Sale en «GV - BT»." },
];
/** En Site to store, SE se simula según la recepción SE de hoy de cada tienda: sin muestra */
const SIN_MUESTRA = new Set<ClaveG12>(["sts_lima", "sts_provincia"]);

interface Campo {
  clave: string;
  et: string;
  entero?: boolean;
  req?: boolean;
  ancho?: boolean;
}
const CAMPOS: Record<TipoBloqueG12, Campo[]> = {
  simulacion: [
    { clave: "servicio", et: "Servicio", req: true },
    { clave: "metodo", et: "Método" },
    { clave: "operador", et: "Operador", req: true, ancho: true },
    { clave: "almacen", et: "Almacén" },
    { clave: "region", et: "Región", req: true },
    { clave: "provincia", et: "Provincia" },
    { clave: "distrito", et: "Distrito", req: true, ancho: true },
    { clave: "sku", et: "SKU", ancho: true },
    { clave: "cantidad", et: "Cantidad", entero: true },
    { clave: "canal", et: "Canal" },
    { clave: "hora", et: "Hora" },
  ],
  picking: [
    { clave: "codigo", et: "Almacén", req: true, ancho: true },
    { clave: "servicio", et: "Servicio" },
    { clave: "agenda", et: "Agenda", ancho: true },
  ],
  recepcion: [
    { clave: "codigo", et: "Oficina", req: true, ancho: true },
    { clave: "servicio", et: "Servicio" },
    { clave: "agenda", et: "Agenda", ancho: true },
  ],
  despacho: [
    { clave: "codigo", et: "Operador", req: true, ancho: true },
    { clave: "zona", et: "Zona", ancho: true },
    { clave: "agenda", et: "Agenda", ancho: true },
  ],
  capacidad: ["lun", "mar", "mie", "jue", "vie", "sab", "dom"].map((d, i) => ({ clave: d, et: ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"][i], entero: true })),
};

/** Picking, Recepción y Despacho se eligen como en su apartado: sus columnas no son una por campo */
const COLUMNAS_BUSCADAS: Partial<Record<TipoBloqueG12, Campo[]>> = {
  picking: [
    { clave: "codigo", et: "Almacén", req: true },
    { clave: "agenda", et: "Tipo de servicio" },
  ],
  recepcion: [
    { clave: "codigo", et: "Oficina", req: true },
    { clave: "agenda", et: "Agenda" },
  ],
  despacho: [
    { clave: "codigo", et: "Operador logístico", req: true },
    { clave: "zona", et: "Zona" },
    { clave: "agenda", et: "Agenda" },
  ],
};

/**
 * Una fila cuyo nombre empieza por el código de su OPL («1404 - BT Lima Urbano
 * Perif», como el DD Courrier BT) se reconoce: al añadir un bloque de
 * despacho o de simulación sale un ítem por cada una con su operador puesto
 * (y, en la simulación, su destino de `DESTINO_OPL`).
 */
const codigoOplDeFila = (nombre: string) => /^\s*(\d{3,5})\s*-\s*\S/.exec(nombre)?.[1] ?? "";
const CAMPO_OPL: Partial<Record<TipoBloqueG12, string>> = { despacho: "codigo", simulacion: "operador" };
/**
 * Adónde se simula cada OPL del DD Courrier BT (2026-12-12, del usuario): su
 * simulación sale con la región, la provincia y el distrito puestos.
 */
const DESTINO_OPL: Record<string, { region: string; provincia: string; distrito: string }> = {
  "1404": { region: "Lima (Provincias)", provincia: "Huaura", distrito: "Huacho" },
  "1431": { region: "Apurímac", provincia: "Abancay", distrito: "Abancay" },
  "1433": { region: "Cusco", provincia: "Cusco", distrito: "Cusco" },
  "1438": { region: "Pasco", provincia: "Pasco", distrito: "Chaupimarca" },
  "1440": { region: "Moquegua", provincia: "Mariscal Nieto", distrito: "Moquegua" },
  "1441": { region: "Madre de Dios", provincia: "Tambopata", distrito: "Tambopata" },
  "1446": { region: "Lambayeque", provincia: "Lambayeque", distrito: "Lambayeque" },
  "1470": { region: "Áncash", provincia: "Huaraz", distrito: "Huaraz" },
  "1473": { region: "Junín", provincia: "Tarma", distrito: "Tarma" },
  "1474": { region: "Huánuco", provincia: "Huánuco", distrito: "Huanuco" },
  "1475": { region: "Ayacucho", provincia: "Huamanga", distrito: "Ayacucho" },
  "1478": { region: "Cajamarca", provincia: "Cajamarca", distrito: "Cajamarca" },
  "1481": { region: "Ica", provincia: "Chincha", distrito: "Chincha Alta" },
  "1482": { region: "La Libertad", provincia: "Pacasmayo", distrito: "San Pedro de Lloc" },
  "1486": { region: "Ucayali", provincia: "Coronel Portillo", distrito: "Pucallpa" },
  "1494": { region: "Tumbes", provincia: "Tumbes", distrito: "Tumbes" },
  "1496": { region: "Loreto", provincia: "Maynas", distrito: "Iquitos" },
  "1497": { region: "Puno", provincia: "Puno", distrito: "Puno" },
  "1901": { region: "Amazonas", provincia: "Chachapoyas", distrito: "Chachapoyas" },
  "1902": { region: "Áncash", provincia: "Huari", distrito: "Huari" },
  "1904": { region: "Arequipa", provincia: "Castilla", distrito: "Aplao" },
  "1912": { region: "La Libertad", provincia: "Sánchez Carrión", distrito: "Huamachuco" },
  "1915": { region: "Cajamarca", provincia: "Chota", distrito: "Chota" },
  "1918": { region: "Piura", provincia: "Ayabaca", distrito: "Ayabaca" },
  "1919": { region: "Puno", provincia: "Azángaro", distrito: "Azángaro" },
  "1920": { region: "San Martín", provincia: "San Martín", distrito: "Tarapoto" },
};
const camposConOpl = (tipo: TipoBloqueG12, fila: string): Record<string, string> => {
  const campo = CAMPO_OPL[tipo];
  const codigo = codigoOplDeFila(fila);
  if (!campo || !codigo) return {};
  return { [campo]: codigo, ...(tipo === "simulacion" ? DESTINO_OPL[codigo] : {}) };
};
const itemsPorOpl = (tipo: TipoBloqueG12, filas: string[]) =>
  CAMPO_OPL[tipo] ? filas.filter(codigoOplDeFila).map((fila) => ({ fila, campos: camposConOpl(tipo, fila) })) : [];
/** Un ítem que solo lleva el OPL que se le puso solo: cambiar el tipo no pierde nada */
const soloOpl = (tipo: TipoBloqueG12, it: { fila: string; campos?: Record<string, unknown> }) => {
  const puesto = camposConOpl(tipo, it.fila);
  const claves = Object.keys(it.campos ?? {});
  return claves.every((c) => c in puesto && texto(it.campos?.[c]) === puesto[c]);
};

type Poner = (cambios: Record<string, string | number | undefined>) => void;

/* ───────── Cupo a mano por fechas: esta semana y la siguiente ───────── */
const DIA_CORTO = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const DIA_LARGO = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const MES_CORTO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "set", "oct", "nov", "dic"];
const ZONA_PAIS: Record<string, string> = { PE: "America/Lima", CL: "America/Santiago" };
const CLAVE_DIA = CAMPOS.capacidad.map((c) => c.clave);

/** "15-dic" */
const fechaCorta = (f: string) => `${f.slice(8, 10)}-${MES_CORTO[Number(f.slice(5, 7)) - 1]}`;
const masDias = (f: string, n: number) => {
  const d = new Date(`${f}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

interface DiaCupo {
  fecha: string;
  /** De lunes (0) a domingo (6) */
  dia: number;
}
/** Hoy en el país y los 14 días de esta semana y la siguiente, de lunes a domingo */
function dosSemanas(pais: Pais) {
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: ZONA_PAIS[pais] ?? "America/Lima" }).format(new Date());
  const lunes = masDias(hoy, -((new Date(`${hoy}T12:00:00Z`).getUTCDay() + 6) % 7));
  const semanas = [0, 7].map((desde) => {
    const dias: DiaCupo[] = Array.from({ length: 7 }, (_, d) => ({ fecha: masDias(lunes, desde + d), dia: d }));
    const [a, b] = [dias[0].fecha, dias[6].fecha];
    const mismoMes = a.slice(5, 7) === b.slice(5, 7);
    const titulo = mismoMes
      ? `Semana del ${Number(a.slice(8))} al ${Number(b.slice(8))} ${MES_CORTO[Number(b.slice(5, 7)) - 1]}`
      : `Semana del ${Number(a.slice(8))} ${MES_CORTO[Number(a.slice(5, 7)) - 1]} al ${Number(b.slice(8))} ${MES_CORTO[Number(b.slice(5, 7)) - 1]}`;
    return { titulo, dias };
  });
  return { hoy, semanas };
}

/**
 * Las celdas de un cupo a mano por fechas. Cada una muestra el cupo de ese día:
 * su ajuste si lo tiene; si no, el base de su día de la semana. Cambiarla
 * ajusta solo esa fecha; dejarla vacía o igual al base vuelve al base. Los días
 * pasados no se editan (sus ajustes se borran al guardar).
 */
function CeldasCupoFechas({ campos, ajustes, dias, hoy, fila, poner }: { campos: Record<string, string | number>; ajustes: Record<string, number>; dias: DiaCupo[]; hoy: string; fila: string; poner: (fecha: string, cupo: number | undefined) => void }) {
  return (
    <>
      {dias.map(({ fecha, dia }) => {
        const crudo = campos[CLAVE_DIA[dia]];
        const base = crudo === undefined || crudo === "" ? null : Number(crudo);
        const ajuste = ajustes[fecha];
        const ajustado = ajuste !== undefined;
        const pasado = fecha < hoy;
        const valor = texto(ajustado ? ajuste : base);
        const titulo = pasado
          ? `Ya pasó: ${valor || "sin cupo"}`
          : ajustado
            ? `Base ${base ?? "—"} · ajuste solo el ${fechaCorta(fecha)}`
            : `Base de cada ${DIA_LARGO[dia]}: ${base ?? "sin cupo"}. Cámbialo para ajustar solo el ${fechaCorta(fecha)}`;
        const clases = ["g12-cupo-dia", ajustado && "ajustado", pasado && "pasado", fecha === hoy && "hoy", dia === 0 && "lunes"].filter(Boolean).join(" ");
        return (
          <td key={fecha} className={clases} title={titulo}>
            <div className="g12-cupo-celda">
              <input
                key={`${fecha}-${valor}`}
                className="g12-input num"
                inputMode="numeric"
                defaultValue={valor}
                disabled={pasado}
                aria-label={`Cupo de ${fila || "el ítem"} el ${DIA_LARGO[dia]} ${fechaCorta(fecha)}`}
                onBlur={(e) => {
                  const n = e.target.value.trim();
                  if (n === valor) return;
                  const cupo = Number(n);
                  // Vacío, igual al base o que no es un entero de 0 en adelante: vuelve al base
                  if (n === "" || !Number.isInteger(cupo) || cupo < 0 || cupo === base) poner(fecha, undefined);
                  else poner(fecha, cupo);
                  if (n !== "" && (!Number.isInteger(cupo) || cupo < 0)) e.target.value = valor;
                }}
              />
              {ajustado && !pasado && (
                <button type="button" className="g12-cupo-volver" aria-label={`Volver al base del ${DIA_LARGO[dia]} (${base ?? "sin cupo"})`} title={`Volver al base: ${base ?? "sin cupo"}`} onClick={() => poner(fecha, undefined)}>
                  ↺
                </button>
              )}
            </div>
          </td>
        );
      })}
    </>
  );
}
const texto = (v: unknown) => (v === undefined || v === null ? "" : String(v));

/**
 * Las celdas de un ítem. El almacén, la oficina y el operador se buscan como
 * en Picking, Recepción y Despacho, y su agenda se elige de la lista (que se
 * pide al abrirla); la simulación sugiere como en Simulación; los cupos, a mano.
 */
function CeldasItem({ tipo, campos, pais, fila, poner }: { tipo: TipoBloqueG12; campos: Record<string, string | number>; pais: Pais; fila: string; poner: Poner }) {
  const v = (c: string) => texto(campos[c]);
  const de = (et: string) => `${et} de ${fila || "el ítem"}`;
  const celdas: ReactNode[] = [];
  if (tipo === "picking") {
    celdas.push(<CampoAlmacen pais={pais} codigo={v("codigo")} onElegir={(o) => o.code !== v("codigo") && poner({ codigo: o.code, servicio: undefined, agenda: undefined })} />);
    celdas.push(<AgendaPickingCampo pais={pais} almacen={v("codigo")} nombre={v("agenda")} servicio={v("servicio") || null} etiqueta={de("Tipo de servicio")} onElegir={(a) => poner({ servicio: a.typeOfService ?? undefined, agenda: a.nombre })} />);
  } else if (tipo === "recepcion") {
    celdas.push(<CampoOficina pais={pais} codigo={v("codigo")} onElegir={(o) => o.code !== v("codigo") && poner({ codigo: o.code, servicio: undefined, agenda: undefined })} />);
    celdas.push(<AgendaRecepcionCampo pais={pais} oficina={v("codigo")} nombre={v("agenda")} servicio={v("servicio") || null} etiqueta={de("Agenda")} onElegir={(a) => poner({ servicio: a.typeOfService ?? undefined, agenda: a.nombre })} />);
  } else if (tipo === "despacho") {
    celdas.push(<CampoOperador pais={pais} codigo={v("codigo")} onElegir={(o) => o.code !== v("codigo") && poner({ codigo: o.code, zona: undefined, agenda: undefined })} />);
    celdas.push(<ZonaDespachoCampo pais={pais} operador={v("codigo")} zona={v("zona")} etiqueta={de("Zona")} onElegir={(z) => z.nombre !== v("zona") && poner({ zona: z.nombre, agenda: undefined })} onQuitar={() => poner({ zona: undefined, agenda: undefined })} />);
    celdas.push(<AgendaDespachoCampo pais={pais} operador={v("codigo")} zona={v("zona")} nombre={v("agenda")} etiqueta={de("Agenda")} onElegir={(a) => poner({ agenda: a.nombre })} onQuitar={() => poner({ agenda: undefined })} />);
  } else {
    const contexto = { ...Object.fromEntries(Object.entries(campos).map(([k, x]) => [k, texto(x)])), pais };
    for (const c of CAMPOS[tipo])
      celdas.push(
        c.entero ? (
          <input
            key={`${c.clave}-${v(c.clave)}`}
            className="g12-input num"
            inputMode="numeric"
            defaultValue={v(c.clave)}
            aria-label={de(c.et)}
            onBlur={(e) => {
              const n = e.target.value.trim();
              if (n !== v(c.clave)) poner({ [c.clave]: n === "" ? undefined : Number(n) });
            }}
          />
        ) : (
          <div className={c.ancho ? "g12-sugerido ancho" : "g12-sugerido"}>
            <CampoSugerido valor={v(c.clave)} onCambio={(x) => poner({ [c.clave]: x.trim() === "" ? undefined : x })} catalogo={CATALOGOS.simulacion?.[c.clave]} clave={c.clave} contexto={contexto} etiqueta={de(c.et)} placeholder={c.req ? "" : "Opcional"} />
          </div>
        ),
      );
  }
  return (
    <>
      {celdas.map((c, i) => (
        <td key={i} className={tipo === "capacidad" ? undefined : "g12-celda-busca"}>
          {c}
        </td>
      ))}
    </>
  );
}

const NOMBRE_TIPO_SOL: Record<TipoSolicitud, string> = { picking: "Picking", recepcion: "Recepción", despacho: "Despacho" };
const VENTANAS: Record<string, string> = {
  picking: "Picking",
  recepcion_lima: "Recepción Lima",
  recepcion_lima_se: "Recepción Lima SE",
  recepcion_provincia: "Recepción provincia",
  recepcion_cronograma: "Recepción cronograma",
  despacho: "Despacho",
};
const ventanaDefecto = (tipo: string, cluster: string, servicio?: unknown) =>
  tipo !== "recepcion" ? tipo : cluster === "PROVINCIA" ? "recepcion_provincia" : String(servicio ?? "").toUpperCase() === "SE" ? "recepcion_lima_se" : "recepcion_lima";

type Cambiar = (fn: (c: ConfiguracionG12) => void) => void;
type Seccion = "conexiones" | ClaveG12 | "resumen" | "solicitudes";

/** Los cuadros, agrupados como las columnas de la plantilla */
const GRUPOS_INDICE: { titulo: string; claves: ClaveG12[] }[] = [
  { titulo: "Despacho a domicilio Lima", claves: ["dd_lima", "sfs", "store_to_store"] },
  { titulo: "Pickup in store", claves: ["pickup_lima", "pickup_provincia"] },
  { titulo: "Site to store", claves: ["sts_lima", "sts_provincia"] },
  { titulo: "Troncal y picking RC / SE", claves: ["dd_troncal", "retiro_cercano", "se_express"] },
  { titulo: "Site to store GV (SG)", claves: ["sg_lima", "sg_provincia"] },
  { titulo: "CD Aldeas (Iskay)", claves: ["dd_courier_bt", "picking_aldeas"] },
];

type PropsItemIndice = { id: Seccion; titulo: string; sub: string; color?: string; alerta?: number; sucio?: boolean; actual: Seccion; onElegir: (s: Seccion) => void };

function Item({ id, titulo, sub, color, alerta, sucio, actual, onElegir }: PropsItemIndice) {
  return (
    <button type="button" className={`g12-indice-item${color ? ` g12-${color}` : ""}`} aria-current={actual === id ? "true" : undefined} onClick={() => onElegir(id)}>
      {color ? <span className="g12-indice-color" aria-hidden="true" /> : null}
      <span className="g12-indice-texto">
        <b>{titulo}</b>
        <small>{sub}</small>
      </span>
      {alerta ? (
        <span className="g12-indice-alerta" title={`${alerta} filas sin ítems`}>
          {alerta}
        </span>
      ) : null}
      {sucio && <span className="g12-indice-sucio" title="Cambios sin guardar" />}
    </button>
  );
}

/** El índice de la configuración: cada sección con sus cifras, lo que le falta y si tiene cambios sin guardar */
function IndiceConfig({ seccion, onElegir, config, guardada }: { seccion: Seccion; onElegir: (s: Seccion) => void; config: ConfiguracionG12; guardada: ConfiguracionG12 | null }) {
  const cambio = (a: unknown, b: unknown) => JSON.stringify(a ?? null) !== JSON.stringify(b ?? null);
  const s = config.solicitudes;
  return (
    <nav className="bloque g12-indice" aria-label="Secciones de la configuración">
      <div className="g12-indice-grupo">
        <Item actual={seccion} onElegir={onElegir} id="conexiones" titulo="Conexiones" sub="Excel del Oracle e ids de Ripley" />
      </div>
      {GRUPOS_INDICE.map((g) => (
        <div className="g12-indice-grupo" key={g.titulo}>
          <p>{g.titulo}</p>
          {g.claves.map((clave) => {
            const cu = CUADROS.find((c) => c.clave === clave)!;
            const comp = config.componentes.find((c) => c.clave === clave);
            if (!comp) return null;
            const usos = (n: string) => comp.bloques.reduce((t, b) => t + b.items.filter((it) => it.fila === n).length, 0);
            const sinItems = comp.filas.filter((f) => !f.suma?.length && !usos(f.nombre)).length;
            const items = comp.bloques.reduce((t, b) => t + b.items.length, 0);
            return (
              <Item
                key={clave}
                actual={seccion}
                onElegir={onElegir}
                id={clave}
                titulo={cu.titulo}
                sub={`${comp.filas.length} filas · ${items} ítems`}
                color={cu.color}
                alerta={sinItems}
                sucio={!!guardada && cambio(comp, guardada.componentes.find((c) => c.clave === clave))}
              />
            );
          })}
        </div>
      ))}
      <div className="g12-indice-grupo">
        <p>Plantilla y Solicitudes</p>
        <Item actual={seccion} onElegir={onElegir} id="resumen" titulo="Resumen de consumo" sub={`${config.resumen.length} líneas`} color="amarillo" sucio={!!guardada && cambio(config.resumen, guardada.resumen)} />
        <Item actual={seccion} onElegir={onElegir} id="solicitudes" titulo="Solicitudes" sub={`${s?.agendas.length ?? 0} agendas · umbrales y días`} sucio={!!guardada && cambio(config.solicitudes, guardada.solicitudes)} />
      </div>
    </nav>
  );
}

export function ConfiguracionG12Vista({ pais, estado, yo, onGuardado }: { pais: Pais; estado: EstadoG12 | undefined; yo?: string; onGuardado: () => void }) {
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const cliente = useQueryClient();
  const lectura = useQuery({ queryKey: ["g12-config", pais], queryFn: () => g12.configuracion(pais), staleTime: 0 });
  const [borrador, setBorrador] = useState<ConfiguracionG12 | null>(null);
  const [guardada, setGuardada] = useState<{ texto: string; version: string | null; por: string | null; en: string | null } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<{ texto: React.ReactNode; error?: boolean } | null>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const mas = useFlotante();
  const barra = useRef<HTMLElement>(null);
  const [barraVisible, setBarraVisible] = useState(true);
  const [seccion, setSeccion] = useState<Seccion>("conexiones");
  const guardadaObj = useMemo(() => (guardada ? (JSON.parse(guardada.texto) as ConfiguracionG12) : null), [guardada]);

  const cargar = (r: LecturaConfigG12) => {
    setBorrador(structuredClone(r.configuracion));
    setGuardada({ texto: JSON.stringify(r.configuracion), version: r.actualizadoEn, por: r.actualizadoPor, en: r.actualizadoEn });
  };
  useEffect(() => {
    if (lectura.data && !borrador) cargar(lectura.data);
  }, [lectura.data]); // eslint-disable-line react-hooks/exhaustive-deps

  // La barra de guardar sale abajo cuando la de arriba ya no se ve
  useEffect(() => {
    const el = barra.current;
    if (!el) return;
    const o = new IntersectionObserver(([e]) => setBarraVisible(e.isIntersecting));
    o.observe(el);
    return () => o.disconnect();
  }, [borrador != null]); // eslint-disable-line react-hooks/exhaustive-deps

  const sucia = !!borrador && !!guardada && JSON.stringify(borrador) !== guardada.texto;
  const cambiar: Cambiar = (fn) =>
    setBorrador((b) => {
      if (!b) return b;
      const n = structuredClone(b);
      fn(n);
      return n;
    });

  // Avisa antes de salir con cambios sin guardar
  useEffect(() => {
    if (!sucia) return;
    const antes = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", antes);
    return () => removeEventListener("beforeunload", antes);
  }, [sucia]);

  const guardar = async (forzar = false): Promise<void> => {
    if (!borrador) return;
    setGuardando(true);
    try {
      const r = await g12.guardarConfiguracion(pais, borrador, guardada?.version ?? null, forzar);
      setGuardada({ texto: JSON.stringify(borrador), version: r.actualizadoEn ?? guardada?.version ?? null, por: yo ?? null, en: r.actualizadoEn });
      setAviso(null);
      notificar("Configuración del G12 guardada", r.cuadrosCambiados?.length ? `Se dejan en blanco las tablas que cambiaron: ${r.cuadrosCambiados.length}. Actualízalas en «Plantilla».` : "La próxima actualización ya la usa.");
      cliente.invalidateQueries({ queryKey: ["g12-ids", pais] });
      onGuardado();
    } catch (e) {
      const datos = e instanceof ApiError ? (e.datos as { motivo?: string; message?: string } | null) : null;
      if (e instanceof ApiError && e.status === 409 && datos?.motivo === "version") {
        setGuardando(false);
        const encima = await preguntar("Otra persona guardó la configuración", [e.message, "Si guardas la tuya, sus cambios se pierden. Si no, puedes ver su versión (y se pierden los tuyos)."], { si: "Guardar la mía encima", no: "Todavía no", peligro: true });
        if (encima) return guardar(true);
        setAviso({
          error: true,
          texto: (
            <>
              {e.message} Tus cambios siguen aquí, sin guardar.{" "}
              <button
                className="g12-enlace"
                onClick={async () => {
                  const r = await lectura.refetch();
                  if (r.data) cargar(r.data);
                  setAviso(null);
                }}
              >
                Ver su versión
              </button>
            </>
          ),
        });
        return;
      }
      setAviso({ texto: (e as Error).message, error: true });
    } finally {
      setGuardando(false);
    }
  };

  const descartar = async () => {
    if (!(await preguntar("Descartar los cambios", ["Se vuelve a la configuración guardada."], { si: "Descartar", no: "Seguir editando", peligro: true }))) return;
    const r = await lectura.refetch();
    if (r.data) cargar(r.data);
  };

  const importar = async (f: File) => {
    if (!/\.xlsx$/i.test(f.name)) return setAviso({ texto: `«${f.name}» no es un Excel .xlsx: exporta la configuración y edita ese archivo.`, error: true });
    const motivos: React.ReactNode[] = [`Se carga «${f.name}» en el editor de ${pais} y sustituye lo que hay. No se guarda hasta que pulses «Guardar».`];
    const otro = /G12-configuracion-(PE|CL)-/.exec(f.name)?.[1];
    if (otro && otro !== pais) motivos.push(`Parece exportada de ${otro}: revisa operadores, almacenes y direcciones antes de guardarla en ${pais}.`);
    if (sucia) motivos.push("Hay cambios sin guardar en el editor y se perderían.");
    if (!(await preguntar("Importar configuración", motivos, { si: "Importar", peligro: !!otro && otro !== pais }))) return;
    setAviso({ texto: `Leyendo «${f.name}»…` });
    try {
      const r = await g12.importarConfiguracion(pais, f);
      if (r.errores.length)
        return setAviso({
          error: true,
          texto: (
            <>
              <b>
                No se importó: «{f.name}» tiene {r.errores.length} problema(s).
              </b>
              <ul style={{ paddingLeft: 18, marginTop: 4 }}>
                {r.errores.map((x, k) => (
                  <li key={k}>{x}</li>
                ))}
              </ul>
            </>
          ),
        });
      // Un Excel sin hoja de Solicitudes no trae las suyas, ni uno sin hoja «Lead time» sus grupos: se quedan los del editor
      setBorrador((b) => {
        const c = r.configuracion.solicitudes || !b?.solicitudes ? r.configuracion : { ...r.configuracion, solicitudes: b.solicitudes };
        return {
          ...c,
          componentes: c.componentes.map((x) => (x.grupoLeadtimeId !== undefined ? x : { ...x, grupoLeadtimeId: b?.componentes.find((y) => y.clave === x.clave)?.grupoLeadtimeId })),
        };
      });
      setAviso({ texto: `Importada «${f.name}». Revísala y pulsa «Guardar».` });
    } catch (e) {
      setAviso({ texto: `No se importó: ${(e as Error).message}`, error: true });
    }
  };

  const exportar = async () => {
    if (!borrador) return;
    try {
      await g12.exportarConfiguracion(pais, borrador);
      notificar(sucia ? "Exportada la del editor" : "Configuración exportada", sucia ? "Lleva cambios que todavía no están guardados." : undefined);
    } catch (e) {
      setAviso({ texto: (e as Error).message, error: true });
    }
  };

  if (lectura.isError) return <div className="aviso-linea error">{(lectura.error as Error).message}</div>;
  if (!borrador || !guardada)
    return (
      <section className="bloque" style={{ padding: 16, display: "grid", gap: 10 }}>
        {Array.from({ length: 5 }, (_, k) => (
          <div key={k} className="esqueleto" style={{ height: 44 }} />
        ))}
      </section>
    );

  const porDefecto = lectura.data?.porDefecto;
  return (
    <div className="g12-entra g12-config">
      <section className="bloque g12-estado-barra" ref={barra}>
        <div className="g12-estado">
          {sucia ? <span className="etiqueta alerta">Cambios sin guardar</span> : <span className="etiqueta neutra">Guardada</span>}
          <span className="g12-estado-texto">
            {guardada.en ? (
              <>
                por <b>{guardada.por ?? "—"}</b> · {fechaHora(new Date(guardada.en))}
              </>
            ) : (
              "Todavía no se ha guardado: arma los cuadros aquí o importa un Excel de configuración."
            )}
          </span>
        </div>
        <div className="g12-herramientas">
          <button ref={mas.ancla} className="btn secundario" aria-haspopup="menu" onClick={mas.alternar}>
            <Icono nombre="hoja" />
            Excel
            <Icono nombre="abajo" estilo={{ width: 15, height: 15 }} />
          </button>
          <Flotante abierto={mas.abierto} onCerrar={mas.cerrar} ancla={mas.ancla} clase="panel-menu" alinear="fin" ancho={300}>
            <div role="menu" className="menu-flotante" onKeyDown={(e) => navegarConFlechas(e, ".item")}>
              <button role="menuitem" className="item" onClick={() => (mas.cerrar(), archivo.current?.click())}>
                <Icono nombre="revertir" />
                <span>
                  <b>Importar xlsx</b>
                  <small>Carga en el editor una configuración exportada; no se guarda hasta pulsar «Guardar»</small>
                </span>
              </button>
              <button role="menuitem" className="item" onClick={() => (mas.cerrar(), exportar())}>
                <Icono nombre="bajar" />
                <span>
                  <b>Exportar xlsx</b>
                  <small>La configuración del editor, para revisarla o editarla en Excel</small>
                </span>
              </button>
            </div>
          </Flotante>
          <input
            ref={archivo}
            type="file"
            hidden
            accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) importar(f);
            }}
          />
          <button className="btn fantasma" disabled={!sucia} onClick={descartar}>
            Descartar
          </button>
          <button className="btn primario" disabled={!sucia || guardando} onClick={() => guardar()}>
            {guardando ? <span className="giro-chico" /> : <Icono nombre="check" />}
            Guardar
          </button>
        </div>
      </section>

      {aviso && (
        <div className={`aviso-linea${aviso.error ? " error" : ""}`} role={aviso.error ? "alert" : "status"}>
          <Icono nombre="info" estilo={{ width: 16, flexShrink: 0 }} />
          <div>{aviso.texto}</div>
        </div>
      )}

      <div className="g12-config-rejilla">
        <IndiceConfig seccion={seccion} onElegir={setSeccion} config={borrador} guardada={guardadaObj} />
        <div className="g12-config-contenido" key={seccion}>
          {seccion === "conexiones" && (
            <div className="g12-seccion">
              <header className="g12-seccion-cab">
                <div className="g12-seccion-titulo">
                  <h2>Conexiones</h2>
                  <p>De dónde salen las unidades de DD Lima y los ids con los que se pide a Ripley.</p>
                </div>
              </header>
              <div className="g12-conexiones">
                <OracleConexion oracle={estado?.oracle} yo={yo} pais={pais} />
                <Ids pais={pais} terminada={estado?.ultima?.fin ?? null} />
              </div>
            </div>
          )}
          {CUADROS.filter((cu) => cu.clave === seccion).map((cu) => (
            <CuadroEditor key={cu.clave} cu={cu} config={borrador} cambiar={cambiar} pais={pais} porDefecto={porDefecto?.subFlujosOracle} grupos={lectura.data?.gruposLeadtime} />
          ))}
          {seccion === "resumen" && <ResumenEditor config={borrador} cambiar={cambiar} />}
          {seccion === "solicitudes" && <SolicitudesEditor config={borrador} cambiar={cambiar} porDefecto={porDefecto?.solicitudes} />}
        </div>
      </div>

      {typeof document !== "undefined" &&
        createPortal(
          <div className={`pendientes${sucia && !barraVisible ? "" : " cerrado"}`} role="region" aria-label="Cambios sin guardar">
            <span>Cambios sin guardar en la configuración del G12</span>
            <button className="btn fantasma chico" onClick={descartar}>
              Descartar
            </button>
            <button className="btn primario chico" disabled={guardando} onClick={() => guardar()}>
              Guardar
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}

/* ───────── Ids de Ripley ───────── */
function Ids({ pais, terminada }: { pais: Pais; terminada: string | null }) {
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const ids = useQuery({ queryKey: ["g12-ids", pais, terminada], queryFn: () => g12.ids(pais) });
  const [trabajando, setTrabajando] = useState(false);
  const r = ids.data;
  const pct = r?.items ? Math.round((r.conIds / r.items) * 100) : 0;
  return (
    <section className="bloque g12-conexion">
      <div className="g12-conexion-cab">
        <span className="g12-conexion-icono" aria-hidden="true">
          #
        </span>
        <div>
          <b>Ids de Ripley</b>
          <small>Se consultan una vez y se guardan</small>
        </div>
      </div>
      {r ? (
        r.items ? (
          <>
            <div className="g12-ids-barra" role="img" aria-label={`${pct}% con ids`}>
              <span style={{ width: `${pct}%` }} />
            </div>
            <div className="g12-conexion-sub">
              <b>{nf(r.conIds)}</b> de {nf(r.items)} ítems con sus ids guardados{r.consultadosEn ? ` (los últimos, del ${fechaHora(new Date(r.consultadosEn))})` : ""}.
              {r.sinIds ? (
                <>
                  {" "}
                  <b>{nf(r.sinIds)}</b> se consultan en la próxima actualización.
                </>
              ) : null}
            </div>
          </>
        ) : (
          <div className="g12-conexion-sub">La configuración no tiene ítems todavía.</div>
        )
      ) : (
        <div className="g12-conexion-sub">{ids.isError ? (ids.error as Error).message : "Cargando…"}</div>
      )}
      <div className="g12-conexion-acciones">
        <button
          className="btn fantasma chico"
          disabled={trabajando}
          onClick={async () => {
            const ok = await preguntar(
              "Volver a consultar los ids",
              [
                "Se olvidan los ids de Ripley guardados de todos los ítems del G12 de este país.",
                "La próxima actualización los vuelve a consultar todos: tardará más y gastará más cupo de Ripley, una sola vez.",
                "Úsalo si en Ripley se creó, borró o rehízo una agenda u oficina de las que usa el G12.",
              ],
              { si: "Volver a consultarlos", peligro: true },
            );
            if (!ok) return;
            setTrabajando(true);
            try {
              const x = await g12.olvidarIds(pais);
              notificar(`Ids olvidados (${x.olvidados})`, "Se consultan otra vez en la próxima actualización.");
              ids.refetch();
            } catch (e) {
              notificar("No se pudieron olvidar", (e as Error).message, "mal");
            } finally {
              setTrabajando(false);
            }
          }}
        >
          <Icono nombre="recargar" />
          Volver a consultar los ids
        </button>
      </div>
      <details className="g12-ayuda">
        <summary>¿Cómo funciona?</summary>
        <p>Los ids de cada ítem (región, distrito, oficinas, SKU, agendas) se consultan una vez y las actualizaciones piden con ellos. Solo se vuelven a consultar los ítems que cambias, o uno que Ripley ya no reconoce.</p>
      </details>
    </section>
  );
}

/* ───────── Un cuadro: sus filas y sus bloques ───────── */
function CuadroEditor({ cu, config, cambiar, pais, porDefecto, grupos }: { cu: CuadroConfig; config: ConfiguracionG12; cambiar: Cambiar; pais: Pais; porDefecto?: Record<string, string[]>; grupos?: LecturaConfigG12["gruposLeadtime"] }) {
  const preguntar = usePreguntar();
  const comp = config.componentes.find((c) => c.clave === cu.clave);
  if (!comp) return null;
  const k = config.componentes.indexOf(comp);
  const items = comp.bloques.reduce((n, b) => n + b.items.length, 0);
  const usos = (nombre: string) => comp.bloques.reduce((n, b) => n + b.items.filter((it) => it.fila === nombre).length, 0);
  const sinItems = comp.filas.filter((f) => !f.suma?.length && !usos(f.nombre)).length;
  const conOracle = cu.clave === "dd_lima";
  const filasSimples = comp.filas.filter((f) => !f.suma?.length).map((f) => f.nombre);
  const normaNombre = (t: string) => t.normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  const enC = (fn: (c: ConfiguracionG12["componentes"][number], todo: ConfiguracionG12) => void) => cambiar((x) => fn(x.componentes[k], x));

  const renombrar = (i: number, ahora: string) => {
    const antes = comp.filas[i].nombre;
    if (!ahora || ahora === antes) return;
    enC((c, todo) => {
      c.filas[i].nombre = ahora;
      for (const b of c.bloques) for (const it of b.items) if (it.fila === antes) it.fila = ahora;
      for (const f of c.filas) if (f.suma) f.suma = f.suma.map((s) => (s === antes ? ahora : s));
      for (const l of todo.resumen) for (const p of l.partes) if (p.componente === c.clave && p.fila === antes) p.fila = ahora;
    });
  };
  const mover = <T,>(lista: T[], i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= lista.length) return;
    [lista[i], lista[j]] = [lista[j], lista[i]];
  };

  return (
    <div className={`g12-seccion g12-${cu.color}`}>
      <header className="g12-seccion-cab">
        <span className="g12-comp-marca" aria-hidden="true" />
        <div className="g12-seccion-titulo">
          <h2>{cu.titulo}</h2>
          <p>{cu.pista}</p>
        </div>
        <div className="g12-comp-cuentas">
          <span className="etiqueta neutra">{comp.filas.length} filas</span>
          <span className="etiqueta neutra">{comp.bloques.length} bloques</span>
          <span className="etiqueta neutra">{items} ítems</span>
          {sinItems > 0 && (
            <span className="etiqueta mal" title="Filas normales sin ningún ítem: salen vacías en la plantilla">
              {sinItems} sin ítems
            </span>
          )}
        </div>
      </header>
      {cu.tipos.includes("simulacion") && <VinculoLeadTime id={comp.grupoLeadtimeId ?? null} grupos={grupos} onCambio={(id) => enC((c) => (c.grupoLeadtimeId = id))} />}
      {CON_SKU_PROPIO.has(cu.clave) && <SkuDeSimulaciones bloques={comp.bloques} pais={pais} onCambio={(sku) => enC((c) => ponerSkuEnSimulaciones(c.bloques, sku))} />}
          <div className="g12-c-seccion">
            <div className="g12-c-seccion-cab">
              <h4>Filas</h4>
              <span>Como salen en la plantilla. Una fila de total suma las que nombres en «Suma de».</span>
            </div>
            <table className="g12-editor">
              <thead>
                <tr>
                  <th className="nu">#</th>
                  <th>Nombre</th>
                  <th>
                    Suma de <small>(solo filas de total, separadas por coma)</small>
                  </th>
                  {conOracle && (
                    <th title="Los SUB_FLUJO del Oracle que suma la fila, separados por coma. Uno que acaba en * es un prefijo. Vacío: el nombre de la fila">
                      Sub-flujos del Oracle <small>(vacío: su nombre)</small>
                    </th>
                  )}
                  <th className="centro" title="Sombreada en la plantilla, como una fila de total">
                    Resaltar
                  </th>
                  <th className="centro">Ítems</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {comp.filas.map((f, i) => {
                  const total = !!f.suma?.length;
                  const n = usos(f.nombre);
                  return (
                    <tr key={`${i}-${f.nombre}`} className={total ? "es-total" : ""}>
                      <td className="nu tenue">{i + 1}</td>
                      <td>
                        <input className="g12-input" maxLength={120} defaultValue={f.nombre} aria-label={`Nombre de la fila ${i + 1}`} onBlur={(e) => (e.target.value.trim() ? renombrar(i, e.target.value.trim()) : (e.target.value = f.nombre))} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
                      </td>
                      <td>
                        <input
                          className="g12-input"
                          placeholder="Vacío: fila normal"
                          defaultValue={(f.suma ?? []).join(", ")}
                          aria-label={`Filas que suma la fila ${i + 1}`}
                          onBlur={(e) => {
                            const suma = e.target.value.split(",").map((s) => s.trim()).filter(Boolean);
                            enC((c) => {
                              if (suma.length) {
                                c.filas[i].suma = suma;
                                delete c.filas[i].resaltada;
                                delete c.filas[i].oracle;
                              } else delete c.filas[i].suma;
                            });
                          }}
                        />
                      </td>
                      {conOracle && (
                        <td>
                          {total ? (
                            <span className="tenue">—</span>
                          ) : (
                            <input
                              className="g12-input"
                              maxLength={400}
                              placeholder={`Vacío: ${(porDefecto?.[normaNombre(f.nombre)] ?? [f.nombre]).join(", ")}`}
                              defaultValue={(f.oracle ?? []).join(", ")}
                              aria-label={`Sub-flujos del Oracle de la fila ${i + 1}`}
                              onBlur={(e) => {
                                const oracle = [...new Set(e.target.value.split(",").map((s) => s.trim()).filter(Boolean))];
                                e.target.value = oracle.join(", ");
                                enC((c) => (oracle.length ? (c.filas[i].oracle = oracle) : delete c.filas[i].oracle));
                              }}
                            />
                          )}
                        </td>
                      )}
                      <td className="centro">
                        {total ? (
                          <span className="tenue">—</span>
                        ) : (
                          <button
                            className="casilla"
                            role="checkbox"
                            aria-checked={!!f.resaltada}
                            aria-label={`Resaltar la fila ${i + 1}`}
                            style={{ display: "inline-grid" }}
                            onClick={() => enC((c) => (f.resaltada ? delete c.filas[i].resaltada : (c.filas[i].resaltada = true)))}
                          />
                        )}
                      </td>
                      <td className="centro">{total ? <span className="etiqueta primaria">Total</span> : n ? n : <span className="etiqueta mal">0</span>}</td>
                      <td className="acciones">
                        <Mover arriba={i > 0} abajo={i < comp.filas.length - 1} onMover={(d) => enC((c) => mover(c.filas, i, d))} />
                        <button
                          className="btn icono fantasma chico quitar"
                          aria-label="Quitar la fila"
                          onClick={async () => {
                            if (n && !(await preguntar("Quitar la fila", [`«${f.nombre}» tiene ${n} ítem(s): se quitan con ella.`], { si: "Quitar", no: "Dejarla", peligro: true }))) return;
                            enC((c, todo) => {
                              c.filas.splice(i, 1);
                              for (const b of c.bloques) b.items = b.items.filter((it) => it.fila !== f.nombre);
                              for (const x of c.filas) if (x.suma) x.suma = x.suma.filter((s) => s !== f.nombre);
                              for (const l of todo.resumen) l.partes = l.partes.filter((p) => !(p.componente === c.clave && p.fila === f.nombre));
                            });
                          }}
                        >
                          <Icono nombre="cerrar" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {!comp.filas.length && (
                  <tr>
                    <td colSpan={conOracle ? 7 : 6} className="vacio-celda">
                      Sin filas: añade la primera.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            <button
              className="btn fantasma chico g12-anadir"
              onClick={() =>
                enC((c) => {
                  let n = c.filas.length + 1;
                  while (c.filas.some((x) => x.nombre === `Fila ${n}`)) n++;
                  c.filas.push({ nombre: `Fila ${n}` });
                })
              }
            >
              + Añadir fila
            </button>
          </div>

          <div className="g12-c-seccion">
            <div className="g12-c-seccion-cab">
              <h4>Bloques</h4>
              <span>Cada bloque pide a Ripley lo de sus ítems; los ítems de una misma fila se suman.</span>
            </div>
            {comp.bloques.map((b, i) => (
              <BloqueEditor
                key={`${i}-${b.tipo}`}
                i={i}
                total={comp.bloques.length}
                b={b}
                cu={cu}
                filas={filasSimples}
                pais={pais}
                cambiar={(fn) => enC((c) => fn(c.bloques[i]))}
                onMover={(d) => enC((c) => mover(c.bloques, i, d))}
                onQuitar={async () => {
                  if (b.items.length && !(await preguntar("Quitar el bloque", [`Tiene ${b.items.length} ítem(s).`], { si: "Quitar", no: "Dejarlo", peligro: true }))) return;
                  enC((c) => c.bloques.splice(i, 1));
                }}
              />
            ))}
            <button className="btn fantasma chico g12-anadir" onClick={() => enC((c) => c.bloques.push({ tipo: cu.tipos[0], items: itemsPorOpl(cu.tipos[0], filasSimples) }))}>
              + Añadir bloque
            </button>
          </div>
    </div>
  );
}

/* ───────── Site to store GV (SG): el SKU de gran volumen con el que se simulan sus tiendas ───────── */
/**
 * La SG se propone con la simulación de la ST, y con ella su SKU, que no es de
 * gran volumen (2026-12-11, pedido del usuario): su propio selector pone un
 * SKU en todas sus simulaciones. Cada ítem puede cambiarlo después en su fila.
 */
const CON_SKU_PROPIO = new Set<ClaveG12>(["sg_lima", "sg_provincia"]);

const simulacionesDe = (bloques: BloqueConfigG12[]) => bloques.filter((b) => b.tipo === "simulacion").flatMap((b) => b.items);

function ponerSkuEnSimulaciones(bloques: BloqueConfigG12[], sku: string) {
  for (const it of simulacionesDe(bloques)) {
    const campos = { ...(it.campos ?? {}) };
    if (sku) campos.sku = sku;
    else delete campos.sku;
    it.campos = campos;
  }
}

function SkuDeSimulaciones({ bloques, pais, onCambio }: { bloques: BloqueConfigG12[]; pais: Pais; onCambio: (sku: string) => void }) {
  // Lo escrito se queda aquí hasta elegir una opción, pulsar Enter o salir del campo: no se reparte letra a letra
  const [escrito, setEscrito] = useState<string | null>(null);
  const items = simulacionesDe(bloques);
  const skus = [...new Set(items.map((it) => texto(it.campos?.sku)).filter(Boolean))];
  const uno = skus.length === 1 && items.every((it) => texto(it.campos?.sku) === skus[0]);
  const valor = uno ? skus[0] : "";
  const aplicar = (v: string) => {
    setEscrito(null);
    const sku = v.replace(/\s/g, "");
    if (items.length && (sku || uno) && sku !== valor) onCambio(sku);
  };
  const ayuda = !items.length
    ? "Añade primero las simulaciones de sus tiendas."
    : uno
      ? `Todas sus simulaciones (${items.length}) se piden con este SKU. Cada una puede cambiarlo abajo, en su fila.`
      : skus.length
        ? `Sus ${items.length} simulaciones tienen ${skus.length > 1 ? `${skus.length} SKU distintos` : "el SKU solo en algunas"}: elegir uno aquí lo pone en todas.`
        : `Elige el SKU de gran volumen con el que se simulan sus ${items.length} tiendas.`;
  return (
    <div className="g12-lt-vinculo">
      <span className="g12-lt-vinculo-texto">
        <b>SKU de las simulaciones</b>
        <small>{ayuda}</small>
      </span>
      <div
        className="g12-sugerido ancho g12-sku-sg"
        onKeyDown={(e) => e.key === "Enter" && escrito !== null && (e.preventDefault(), aplicar(escrito))}
        onBlur={(e) => {
          const destino = e.relatedTarget as HTMLElement | null;
          // Bajar con las flechas a la lista de opciones no es salir del campo
          if (escrito !== null && !e.currentTarget.contains(destino) && !destino?.closest("[role=listbox]")) aplicar(escrito);
        }}
      >
        <CampoSugerido
          valor={escrito ?? valor}
          onCambio={setEscrito}
          onElegir={(o) => aplicar(o.valor)}
          catalogo={CATALOGOS.simulacion?.sku}
          clave="sku"
          contexto={{ pais, sku: escrito ?? valor }}
          etiqueta="SKU de todas las simulaciones"
          placeholder={skus.length > 1 ? "Varios: elige uno" : "Con stock en el CD Aldeas"}
        />
      </div>
    </div>
  );
}

/* ───────── El grupo de Lead time con el que se comparan las fechas del cuadro ───────── */
function VinculoLeadTime({ id, grupos, onCambio }: { id: string | null; grupos?: LecturaConfigG12["gruposLeadtime"]; onCambio: (id: string | null) => void }) {
  const lista = grupos ?? [];
  const perdido = !!id && !lista.some((g) => g.id === id);
  return (
    <div className="g12-lt-vinculo">
      <span className="g12-lt-vinculo-texto">
        <b>Lead time</b>
        <small>{id && !perdido ? "En «Lead Time», sus fechas se comparan con este grupo, por el código del operador de cada fila." : "Elige la matriz o malla con la que comparar sus fechas en «Lead Time»."}</small>
      </span>
      <Desplegable
        valor={perdido ? "" : (id ?? "")}
        onCambio={(v) => onCambio(v || null)}
        ancho={260}
        vacio="Sin grupo"
        opciones={[{ valor: "", texto: "Sin grupo" }, ...lista.map((g) => ({ valor: g.id, texto: `${g.nombre} · ${g.tipo === "matriz" ? "matrices" : "mallas"}` }))]}
        error={perdido ? "El grupo vinculado ya no existe" : undefined}
      />
    </div>
  );
}

function Mover({ arriba, abajo, onMover }: { arriba: boolean; abajo: boolean; onMover: (d: number) => void }) {
  return (
    <>
      <button className="btn icono fantasma chico" disabled={!arriba} aria-label="Subir" onClick={() => onMover(-1)} style={{ transform: "rotate(180deg)" }}>
        <Icono nombre="abajo" />
      </button>
      <button className="btn icono fantasma chico" disabled={!abajo} aria-label="Bajar" onClick={() => onMover(1)}>
        <Icono nombre="abajo" />
      </button>
    </>
  );
}

/* ───────── Un bloque: tipo, nota, muestra y sus ítems ───────── */
function BloqueEditor({
  i,
  total,
  b,
  cu,
  filas,
  pais,
  cambiar: cambiarBloque,
  onMover,
  onQuitar,
}: {
  i: number;
  total: number;
  b: BloqueConfigG12;
  cu: CuadroConfig;
  filas: string[];
  pais: Pais;
  cambiar: (fn: (b: BloqueConfigG12) => void) => void;
  onMover: (d: number) => void;
  onQuitar: () => void;
}) {
  const preguntar = usePreguntar();
  const [prueba, setPrueba] = useState<{ cargando?: boolean; r?: PruebaG12; error?: string } | null>(null);
  // La clave del bloque es estable (si no, escribir en un campo lo vuelve a montar y pierde el foco): un cambio borra la prueba
  const cambiar = (fn: (b: BloqueConfigG12) => void) => {
    setPrueba(null);
    cambiarBloque(fn);
  };
  const columnas = COLUMNAS_BUSCADAS[b.tipo] ?? CAMPOS[b.tipo];
  // El cupo a mano se ve por fechas (esta semana y la siguiente) o como el base de cada semana
  const [vistaCupo, setVistaCupo] = useState<"fechas" | "base">("fechas");
  const porFechas = b.tipo === "capacidad" && vistaCupo === "fechas";
  const calendario = useMemo(() => dosSemanas(pais), [pais]);
  const ponerAjuste = (k: number, fecha: string, cupo: number | undefined) =>
    cambiar((x) => {
      const it = x.items[k];
      const ajustes = { ...(it.ajustes ?? {}) };
      if (cupo === undefined) delete ajustes[fecha];
      else ajustes[fecha] = cupo;
      if (Object.keys(ajustes).length) it.ajustes = ajustes;
      else delete it.ajustes;
    });

  const probar = async () => {
    if (!b.items.length) return;
    setPrueba({ cargando: true });
    try {
      setPrueba({ r: await g12.probar(pais, cu.clave, b) });
    } catch (e) {
      setPrueba({ error: (e as Error).message });
    }
  };

  return (
    <div className={`g12-bloque tipo-${b.tipo}`}>
      <div className="g12-bloque-cab">
        <span className="g12-bloque-n">Bloque {i + 1}</span>
        <div className="campo" style={{ width: 170 }}>
          <label>Tipo</label>
          <Desplegable
            valor={b.tipo}
            onCambio={async (t) => {
              if (t === b.tipo) return;
              if (!b.items.every((it) => soloOpl(b.tipo, it)) && !(await preguntar("Cambiar el tipo del bloque", ["Sus ítems se quedan sin campos: cada tipo pide datos distintos."], { si: "Cambiar", no: "Dejarlo", peligro: true }))) return;
              cambiar((x) => {
                const tipo = t as TipoBloqueG12;
                x.tipo = tipo;
                // Cada ítem se queda con el OPL de su fila; sin ítems, salen los de sus filas con OPL
                x.items = x.items.length ? x.items.map((it) => ({ fila: it.fila, campos: camposConOpl(tipo, it.fila) })) : itemsPorOpl(tipo, filas);
                delete x.muestra;
              });
            }}
            opciones={cu.tipos.map((t) => ({ valor: t, texto: NOMBRE_TIPO_G12[t] }))}
          />
        </div>
        <div className="campo" style={{ flex: 1, minWidth: 200 }}>
          <label>
            Nota <small className="tenue">(opcional)</small>
          </label>
          <div className="control">
            <input key={b.nota ?? ""} maxLength={120} defaultValue={b.nota ?? ""} placeholder="Para qué es este bloque" onBlur={(e) => cambiar((x) => (e.target.value.trim() ? (x.nota = e.target.value.trim()) : delete x.nota))} />
          </div>
        </div>
        {b.tipo === "simulacion" && !SIN_MUESTRA.has(cu.clave) && (
          <label className="g12-muestra" title="Se simula primero un ítem; si no da fecha, el resto no se pide">
            <Interruptor activo={!!b.muestra} etiqueta="Probar primero con uno" onCambio={(v) => cambiar((x) => (v ? (x.muestra = true) : delete x.muestra))} />
            Probar primero con uno
          </label>
        )}
        {b.tipo === "capacidad" && (
          <Segmento
            etiqueta="Cómo ver el cupo"
            valor={vistaCupo}
            onCambio={setVistaCupo}
            opciones={[
              { valor: "fechas", texto: "Por fechas" },
              { valor: "base", texto: "Cupo base semanal" },
            ]}
          />
        )}
        <div className="g12-bloque-acciones">
          <button className="btn secundario chico" disabled={!b.items.length || prueba?.cargando} onClick={probar} title="Ejecutar este bloque ahora en Ripley, sin guardar">
            {prueba?.cargando ? <span className="giro-chico" /> : <Icono nombre="simular" />}
            Probar
          </button>
          <Mover arriba={i > 0} abajo={i < total - 1} onMover={onMover} />
          <button className="btn icono fantasma chico quitar" aria-label="Quitar el bloque" onClick={onQuitar}>
            <Icono nombre="cerrar" />
          </button>
        </div>
      </div>

      {b.items.length ? (
        <div className="g12-desliza">
          <table className="g12-editor g12-items">
            {porFechas ? (
              <thead className="g12-cupo-cabecera">
                <tr>
                  <th className="nu" rowSpan={2}>
                    #
                  </th>
                  <th className="req" rowSpan={2}>
                    Fila
                  </th>
                  {calendario.semanas.map((s) => (
                    <th key={s.titulo} colSpan={7} className="g12-cupo-semana">
                      {s.titulo}
                    </th>
                  ))}
                  <th rowSpan={2} />
                </tr>
                <tr>
                  {calendario.semanas.flatMap((s) =>
                    s.dias.map(({ fecha, dia }) => (
                      <th key={fecha} className={["g12-cupo-dia", fecha === calendario.hoy && "hoy", fecha < calendario.hoy && "pasado", dia === 0 && "lunes"].filter(Boolean).join(" ")} title={fecha === calendario.hoy ? "Hoy" : undefined}>
                        <span>{DIA_CORTO[dia]}</span>
                        {fechaCorta(fecha)}
                      </th>
                    )),
                  )}
                </tr>
              </thead>
            ) : (
              <thead>
                <tr>
                  <th className="nu">#</th>
                  <th className="req">Fila</th>
                  {columnas.map((c) => (
                    <th key={c.clave} className={c.req ? "req" : ""}>
                      {c.et}
                    </th>
                  ))}
                  <th />
                </tr>
              </thead>
            )}
            <tbody>
              {b.items.map((it, k) => (
                <tr key={k}>
                  <td className="nu tenue">{k + 1}</td>
                  <td style={{ minWidth: porFechas ? 140 : 170 }}>
                    <Desplegable
                      mini
                      valor={filas.includes(it.fila) ? it.fila : ""}
                      vacio={it.fila || "Elige la fila"}
                      onCambio={(f) =>
                        cambiar((x) => {
                          const it = x.items[k];
                          // Lo que llevaba de su fila (o vacío) pasa a lo de la nueva; lo escrito a mano se respeta
                          const antes = camposConOpl(x.tipo, it.fila);
                          const campos = { ...(it.campos ?? {}) };
                          let cambio = false;
                          for (const [c, nuevo] of Object.entries(camposConOpl(x.tipo, f))) {
                            const actual = texto(campos[c]);
                            if (actual !== nuevo && (!actual || actual === antes[c])) {
                              campos[c] = nuevo;
                              cambio = true;
                            }
                          }
                          // Otro operador de despacho: su zona y su agenda eran del anterior
                          if (cambio && x.tipo === "despacho" && texto(campos.codigo) !== texto(it.campos?.codigo)) {
                            delete campos.zona;
                            delete campos.agenda;
                          }
                          if (cambio) it.campos = campos;
                          it.fila = f;
                        })
                      }
                      opciones={filas.map((f) => ({ valor: f, texto: f }))}
                      ancho={240}
                    />
                  </td>
                  {porFechas ? (
                    <CeldasCupoFechas campos={it.campos ?? {}} ajustes={it.ajustes ?? {}} dias={calendario.semanas.flatMap((s) => s.dias)} hoy={calendario.hoy} fila={it.fila} poner={(fecha, cupo) => ponerAjuste(k, fecha, cupo)} />
                  ) : (
                    <CeldasItem
                      tipo={b.tipo}
                      campos={it.campos ?? {}}
                      pais={pais}
                      fila={it.fila}
                      poner={(cambios) =>
                        cambiar((x) => {
                          const campos2 = { ...(x.items[k].campos ?? {}) };
                          for (const [clave, valor] of Object.entries(cambios)) {
                            if (valor === undefined || valor === "") delete campos2[clave];
                            else campos2[clave] = valor;
                          }
                          x.items[k].campos = campos2;
                        })
                      }
                    />
                  )}
                  <td className="acciones">
                    <Mover
                      arriba={k > 0}
                      abajo={k < b.items.length - 1}
                      onMover={(d) =>
                        cambiar((x) => {
                          const j = k + d;
                          [x.items[k], x.items[j]] = [x.items[j], x.items[k]];
                        })
                      }
                    />
                    <button className="btn icono fantasma chico" aria-label="Duplicar" title="Duplicar" onClick={() => cambiar((x) => x.items.splice(k + 1, 0, structuredClone(x.items[k])))}>
                      <Icono nombre="copiar" />
                    </button>
                    <button className="btn icono fantasma chico quitar" aria-label="Quitar el ítem" onClick={() => cambiar((x) => x.items.splice(k, 1))}>
                      <Icono nombre="cerrar" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="g12-sin-items">Sin ítems: añade el primero.</p>
      )}
      <button className="btn fantasma chico g12-anadir" onClick={() =>
          cambiar((x) => {
            const fila = x.items.at(-1)?.fila ?? filas[0] ?? "";
            x.items.push({ fila, campos: camposConOpl(x.tipo, fila) });
          })
        }>
        + Añadir ítem
      </button>

      {prueba && !prueba.cargando && (
        <div className="g12-prueba">
          {prueba.error ? (
            <div className="aviso-linea error" style={{ margin: 0 }}>
              {prueba.error}
            </div>
          ) : (
            <table className="g12-editor">
              <thead>
                <tr>
                  <th className="nu">#</th>
                  <th>Fila</th>
                  <th>Resultado de hoy ({fechaG12(prueba.r!.hoy)})</th>
                </tr>
              </thead>
              <tbody>
                {b.items.map((it, k) => (
                  <tr key={k}>
                    <td className="nu tenue">{k + 1}</td>
                    <td>{it.fila}</td>
                    <td>
                      <ResultadoPrueba r={prueba.r!} k={k} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <button className="btn fantasma chico" onClick={() => setPrueba(null)}>
            Cerrar la prueba
          </button>
        </div>
      )}
    </div>
  );
}

function ResultadoPrueba({ r, k }: { r: PruebaG12; k: number }) {
  if (r.simulaciones) {
    const s = r.simulaciones[k];
    if (!s) return <span className="tenue">—</span>;
    return s.fecha ? (
      <>
        <b>{fechaG12(s.fecha)}</b> {[s.agenda, s.zona].filter(Boolean).join(" · ")}
      </>
    ) : (
      <span className={s.error ? "g12-texto-error" : "tenue"}>{s.error ?? s.mensaje ?? "Sin fecha"}</span>
    );
  }
  if (r.agendas) {
    const a = r.agendas[k];
    if (!a?.agendas.length) return <span className="g12-texto-error">{a?.error ?? "No se encontró"}</span>;
    return (
      <>
        {a.agendas.map((ag, j) => (
          <div key={j}>
            <b>{ag.agenda}</b>
            {ag.servicio ? ` (${ag.servicio})` : ""}:{" "}
            {ag.dias
              .filter((d) => d.fecha >= r.hoy)
              .slice(0, 4)
              .map((d) => `${fechaG12(d.fecha)} ${nf(d.ocupado)}/${nf(d.asignado)}${d.activo ? "" : " (cerrado)"}`)
              .join(" · ") || "sin días"}
          </div>
        ))}
        {a.agendas.length > 1 && a.tipo !== "despacho" && <div className="g12-texto-error">Encaja con varias: escribe en «Agenda» cuál es.</div>}
      </>
    );
  }
  if (r.cupos) {
    const ajustes = Object.entries(r.ajustes?.[k] ?? {}).map(([f, n]) => `${fechaCorta(f)}: ${n}`);
    return (
      <>
        {(r.cupos[k] ?? []).map((v, d) => `${DIA_CORTO[d]} ${v ?? "—"}`).join(" · ")}
        {ajustes.length ? <span className="tenue"> · Ajustes: {ajustes.join(" · ")}</span> : null}
      </>
    );
  }
  return null;
}

/* ───────── El resumen de consumo ───────── */
function ResumenEditor({ config, cambiar }: { config: ConfiguracionG12; cambiar: Cambiar }) {
  const titulo = (clave: string) => CUADROS.find((c) => c.clave === clave)?.titulo ?? clave;
  return (
    <div className="g12-seccion g12-amarillo">
      <header className="g12-seccion-cab">
        <span className="g12-comp-marca" aria-hidden="true" />
        <div className="g12-seccion-titulo">
          <h2>Resumen de consumo</h2>
          <p>La tabla amarilla de la plantilla: qué cuadros o filas suma cada línea.</p>
        </div>
        <div className="g12-comp-cuentas">
          <span className="etiqueta neutra">{config.resumen.length} líneas</span>
        </div>
      </header>
      <div className="g12-c-seccion">
        {config.resumen.map((l, i) => (
          <LineaResumen key={`${i}-${l.nombre}`} l={l} i={i} config={config} cambiar={cambiar} titulo={titulo} />
        ))}
        {!config.resumen.length && <p className="tenue">Sin líneas.</p>}
        <button className="btn fantasma chico g12-anadir" onClick={() => cambiar((c) => c.resumen.push({ nombre: "Nueva línea", partes: [] }))}>
          + Añadir línea
        </button>
      </div>
    </div>
  );
}

function LineaResumen({ l, i, config, cambiar, titulo }: { l: ConfiguracionG12["resumen"][number]; i: number; config: ConfiguracionG12; cambiar: Cambiar; titulo: (c: string) => string }) {
  const [comp, setComp] = useState<ClaveG12>(CUADROS[0].clave);
  const [fila, setFila] = useState("");
  const filas = config.componentes.find((c) => c.clave === comp)?.filas ?? [];
  return (
    <div className="g12-resumen-linea">
      <div className="control" style={{ width: 220 }}>
        <input defaultValue={l.nombre} maxLength={120} aria-label="Nombre de la línea" onBlur={(e) => cambiar((c) => (c.resumen[i].nombre = e.target.value.trim()))} />
      </div>
      <span className="g12-resumen-partes">
        {l.partes.length ? (
          l.partes.map((p, k) => (
            <span key={k} className="alias">
              {titulo(p.componente)}
              {p.fila ? ` · ${p.fila}` : " (total)"}
              <button aria-label="Quitar esta parte" onClick={() => cambiar((c) => c.resumen[i].partes.splice(k, 1))}>
                <Icono nombre="cerrar" estilo={{ width: 11, height: 11 }} />
              </button>
            </span>
          ))
        ) : (
          <span className="tenue">Todavía no suma nada</span>
        )}
      </span>
      <span className="g12-resumen-anadir">
        <div style={{ width: 210 }}>
          <Desplegable
            valor={comp}
            onCambio={(v) => {
              setComp(v as ClaveG12);
              setFila("");
            }}
            opciones={CUADROS.map((c) => ({ valor: c.clave, texto: c.titulo }))}
          />
        </div>
        <div style={{ width: 180 }}>
          <Desplegable valor={fila} onCambio={setFila} opciones={[{ valor: "", texto: "Total del cuadro" }, ...filas.map((f) => ({ valor: f.nombre, texto: f.nombre }))]} />
        </div>
        <button className="btn secundario chico" onClick={() => cambiar((c) => c.resumen[i].partes.push(fila ? { componente: comp, fila } : { componente: comp }))}>
          + Sumar
        </button>
        <button className="btn icono fantasma chico quitar" aria-label="Quitar la línea" onClick={() => cambiar((c) => c.resumen.splice(i, 1))}>
          <Icono nombre="cerrar" />
        </button>
      </span>
    </div>
  );
}

/* ───────── Solicitudes: umbrales, días y la lista de agendas ───────── */
function SolicitudesEditor({ config, cambiar, porDefecto }: { config: ConfiguracionG12; cambiar: Cambiar; porDefecto?: { umbrales: Record<TipoSolicitud, number>; ventanas: Record<string, { desde: number; dias: number }> } }) {
  const [tipo, setTipo] = useState("");
  const [buscar, setBuscar] = useState("");
  const vacia = () => ({ umbrales: { ...(porDefecto?.umbrales ?? { picking: 0.5, recepcion: 0.6, despacho: 0.6 }) }, ventanas: structuredClone(porDefecto?.ventanas ?? {}), agendas: [] });
  const s = config.solicitudes ?? vacia();
  const enS = (fn: (x: NonNullable<ConfiguracionG12["solicitudes"]>) => void) =>
    cambiar((c) => {
      c.solicitudes ??= vacia();
      fn(c.solicitudes);
    });
  const cuenta = (t: string) => s.agendas.filter((a) => a.tipo === t).length;
  const q = buscar.trim().toLowerCase();
  const visibles = s.agendas.map((a, i) => [a, i] as const).filter(([a]) => (!tipo || a.tipo === tipo) && (!q || `${a.nombre} ${Object.values(a.campos ?? {}).join(" ")}`.toLowerCase().includes(q)));

  // Las agendas de los cuadros del G12 que no están en la lista (sin las del CD)
  const fuera = useMemo(() => {
    const norm = (x: unknown) => String(x ?? "").trim().toUpperCase();
    const clave = (t: string, c: Record<string, unknown> = {}) => `${t}|${norm(c.codigo)}|${norm(t === "despacho" ? c.zona : c.servicio)}`;
    const ya = new Set(s.agendas.map((a) => clave(a.tipo, a.campos)));
    const res: NonNullable<ConfiguracionG12["solicitudes"]>["agendas"] = [];
    for (const comp of config.componentes)
      for (const b of comp.bloques) {
        if (!["picking", "recepcion", "despacho"].includes(b.tipo)) continue;
        for (const it of b.items) {
          const k = clave(b.tipo, it.campos);
          if (ya.has(k) || /\bCD\b/i.test(`${it.fila} ${b.nota ?? ""}`)) continue;
          ya.add(k);
          const cluster = /provincia|troncal/.test(comp.clave) ? "PROVINCIA" : "LIMA";
          const campos: Record<string, string> = {};
          for (const c of b.tipo === "despacho" ? ["codigo", "zona", "agenda"] : ["codigo", "servicio", "agenda"]) if (it.campos?.[c] !== undefined && it.campos[c] !== "") campos[c] = String(it.campos[c]);
          res.push({ tipo: b.tipo as TipoSolicitud, cluster, nombre: it.fila, ventana: ventanaDefecto(b.tipo, cluster, campos.servicio), campos });
        }
      }
    return res;
  }, [config.componentes, s.agendas]);

  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <div className="g12-seccion-titulo">
          <h2>Solicitudes</h2>
          <p>Las agendas que revisa la pestaña Solicitudes (sin las del CD), con qué umbral y qué días. Se guardan con «Guardar», como el resto.</p>
        </div>
        <div className="g12-comp-cuentas">
          <span className="etiqueta neutra">{s.agendas.length} agendas</span>
          <span className="etiqueta neutra">picking {cuenta("picking")}</span>
          <span className="etiqueta neutra">recepción {cuenta("recepcion")}</span>
          <span className="etiqueta neutra">despacho {cuenta("despacho")}</span>
        </div>
      </header>
          {fuera.length > 0 && (
            <div className="aviso-linea" style={{ background: "var(--alerta-suave)", color: "var(--alerta)", borderColor: "transparent" }}>
              <div style={{ flex: 1 }}>
                <b>
                  {fuera.length} agenda{fuera.length === 1 ? "" : "s"} del G12 no {fuera.length === 1 ? "está" : "están"} en esta lista
                </b>
                <div style={{ fontSize: 12.5 }}>
                  {fuera
                    .slice(0, 8)
                    .map((a) => `${a.nombre} (${NOMBRE_TIPO_SOL[a.tipo].toLowerCase()})`)
                    .join(", ")}
                  {fuera.length > 8 ? "…" : ""}. Las del CD no se cuentan.
                </div>
              </div>
              <button className="btn secundario chico" onClick={() => enS((x) => x.agendas.push(...structuredClone(fuera)))}>
                Añadirlas
              </button>
            </div>
          )}
          <div className="g12-c-seccion">
            <div className="g12-c-seccion-cab">
              <h4>Umbrales</h4>
              <span>Se solicita un día si su ocupación (utilizado / asignado) pasa el umbral, como el Excel.</span>
            </div>
            <div className="g12-umbrales">
              {(Object.keys(NOMBRE_TIPO_SOL) as TipoSolicitud[]).map((t) => (
                <label key={t} className="campo">
                  <span style={{ fontSize: 12.5, fontWeight: 500 }}>{NOMBRE_TIPO_SOL[t]}</span>
                  <div className="control" style={{ width: 120 }}>
                    <input
                      key={s.umbrales?.[t]}
                      type="number"
                      min={1}
                      max={200}
                      defaultValue={Math.round((s.umbrales?.[t] ?? 0) * 100)}
                      onBlur={(e) => {
                        const n = Number(e.target.value);
                        if (n > 0) enS((x) => (x.umbrales[t] = Math.round(n * 10) / 1000));
                      }}
                    />
                    <span className="tenue">%</span>
                  </div>
                </label>
              ))}
            </div>
          </div>
          <div className="g12-c-seccion">
            <div className="g12-c-seccion-cab">
              <h4>Días que se revisan</h4>
              <span>Desde cuántos días después de hoy y cuántos, como los tramos del Excel.</span>
            </div>
            <table className="g12-editor" style={{ maxWidth: 520 }}>
              <thead>
                <tr>
                  <th>Ventana</th>
                  <th>Desde (días desde hoy)</th>
                  <th>Días</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(VENTANAS).map(([v, n]) => (
                  <tr key={v}>
                    <td>{n}</td>
                    {(["desde", "dias"] as const).map((parte) => (
                      <td key={parte}>
                        <input
                          className="g12-input num"
                          type="number"
                          min={parte === "desde" ? 0 : 1}
                          max={44}
                          defaultValue={s.ventanas?.[v]?.[parte] ?? porDefecto?.ventanas?.[v]?.[parte] ?? ""}
                          onBlur={(e) => enS((x) => (x.ventanas[v] = { ...(x.ventanas[v] ?? porDefecto?.ventanas?.[v] ?? { desde: 0, dias: 1 }), [parte]: Number(e.target.value) }))}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="g12-c-seccion">
            <div className="g12-c-seccion-cab">
              <h4>Agendas</h4>
              <span>Por código y nombre, nunca ids. Picking y recepción: código de la tienda y servicio; despacho: OPL y zona.</span>
            </div>
            <div className="g12-herramientas" style={{ marginBottom: 10 }}>
              <div style={{ width: 200 }}>
                <Desplegable valor={tipo} onCambio={setTipo} opciones={[{ valor: "", texto: "Todos los tipos" }, ...Object.entries(NOMBRE_TIPO_SOL).map(([t, n]) => ({ valor: t, texto: n }))]} />
              </div>
              <div className="control" style={{ width: 260 }}>
                <Icono nombre="buscar" />
                <input placeholder="Buscar tienda, código, agenda" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
              </div>
              <span className="tenue" style={{ fontSize: 12.5 }}>
                {visibles.length} de {s.agendas.length}
              </span>
            </div>
            <div className="g12-desliza" style={{ maxHeight: "calc(60vh / var(--escala))" }}>
              <table className="g12-editor">
                <thead>
                  <tr>
                    <th className="nu">#</th>
                    <th>Tipo</th>
                    <th>Clúster</th>
                    <th>Nombre</th>
                    <th>Ventana</th>
                    <th>Código</th>
                    <th>Servicio</th>
                    <th>Zona</th>
                    <th>Agenda</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {visibles.map(([a, i]) => (
                    <tr key={`${i}-${JSON.stringify(a)}`}>
                      <td className="nu tenue">{i + 1}</td>
                      <td style={{ minWidth: 120 }}>
                        <Desplegable
                          mini
                          valor={a.tipo}
                          onCambio={(t) =>
                            enS((x) => {
                              const ag = x.agendas[i];
                              ag.tipo = t as TipoSolicitud;
                              ag.campos = { codigo: ag.campos?.codigo ?? "" };
                              ag.ventana = ventanaDefecto(ag.tipo, ag.cluster);
                            })
                          }
                          opciones={Object.entries(NOMBRE_TIPO_SOL).map(([t, n]) => ({ valor: t, texto: n }))}
                        />
                      </td>
                      <td style={{ minWidth: 120 }}>
                        <Desplegable
                          mini
                          valor={a.cluster}
                          onCambio={(cl) =>
                            enS((x) => {
                              const ag = x.agendas[i];
                              ag.cluster = cl as "LIMA" | "PROVINCIA";
                              if (ag.tipo === "recepcion" && ag.ventana !== "recepcion_cronograma") ag.ventana = ventanaDefecto(ag.tipo, ag.cluster, ag.campos?.servicio);
                            })
                          }
                          opciones={["LIMA", "PROVINCIA"].map((c) => ({ valor: c, texto: c }))}
                        />
                      </td>
                      <td>
                        <input className="g12-input ancho" defaultValue={a.nombre} maxLength={120} aria-label="Nombre" onBlur={(e) => enS((x) => (x.agendas[i].nombre = e.target.value))} />
                      </td>
                      <td style={{ minWidth: 170 }}>
                        <Desplegable
                          mini
                          valor={a.ventana}
                          onCambio={(v) => enS((x) => (x.agendas[i].ventana = v))}
                          opciones={Object.entries(VENTANAS)
                            .filter(([v]) => v.startsWith(a.tipo))
                            .map(([v, n]) => ({ valor: v, texto: n }))}
                        />
                      </td>
                      {(["codigo", "servicio", "zona", "agenda"] as const).map((c) => (
                        <td key={c}>
                          <input
                            className={`g12-input${c === "codigo" ? " corto" : c === "servicio" ? " mini" : ""}`}
                            defaultValue={String(a.campos?.[c] ?? "")}
                            disabled={(c === "servicio" && a.tipo === "despacho") || (c === "zona" && a.tipo !== "despacho")}
                            aria-label={c}
                            onBlur={(e) =>
                              enS((x) => {
                                const v = c === "servicio" ? e.target.value.toUpperCase().trim() : e.target.value.trim();
                                const campos = { ...(x.agendas[i].campos ?? {}) };
                                if (v) campos[c] = v;
                                else delete campos[c];
                                x.agendas[i].campos = campos;
                              })
                            }
                          />
                        </td>
                      ))}
                      <td className="acciones">
                        <button className="btn icono fantasma chico quitar" aria-label="Quitar" onClick={() => enS((x) => x.agendas.splice(i, 1))}>
                          <Icono nombre="cerrar" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {!visibles.length && (
                    <tr>
                      <td colSpan={10} className="vacio-celda">
                        Sin agendas con ese filtro.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <button
              className="btn fantasma chico g12-anadir"
              onClick={() => {
                const t = (tipo || "picking") as TipoSolicitud;
                setBuscar("");
                enS((x) => x.agendas.push({ tipo: t, cluster: "LIMA", nombre: "", ventana: ventanaDefecto(t, "LIMA"), campos: {} }));
              }}
            >
              + Añadir agenda
            </button>
          </div>
    </div>
  );
}
