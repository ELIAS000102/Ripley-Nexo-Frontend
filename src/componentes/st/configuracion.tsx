"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Desplegable,
  Segmento,
  SelectorFecha,
  SelectorHora,
} from "@/componentes/controles";
import {
  Flotante,
  navegarConFlechas,
  useFlotante,
} from "@/componentes/flotante";
import { Icono } from "@/componentes/icono";
import { useNotificar } from "@/componentes/notas";
import { usePreguntar } from "@/componentes/preguntar";
import { CampoSugerido } from "@/componentes/atajos/editor";
import {
  CATALOGOS,
  pedir,
  porNombre,
  type Catalogo,
} from "@/componentes/atajos/campos";
import {
  AgendaPickingCampo,
  AgendaRecepcionCampo,
  AgendaTransferenciaCampo,
  CampoAlmacen,
  CampoOficina,
  CampoSucursal,
  type AgendaElegida,
} from "@/componentes/agendas/campos-agenda";
import { ApiError } from "@/lib/api/cliente";
import {
  leadTime,
  reporteSt,
  transferencia,
  type BloqueoSt,
  type ConfiguracionSt,
  type GrupoCfgSt,
  type IdsElegidosSt,
  type LecturaConfigSt,
  type TablaPickingSt,
  type TablaSt,
  type TiendaCfgSt,
  type TiendaPickingSt,
} from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { aIso, fechaHora, hoy, nf } from "@/lib/formato";
import { ddmm } from "./vistas";
import { esBase, fechaLt } from "@/componentes/leadtime/comun";

/*
 * La configuración del Reporte ST, con el diseño de la del G12: un índice a la
 * izquierda (General, Ids de Ripley; Recepción, Transferencia y Simulación de
 * las tiendas del ST; Picking RT y DT, cada uno con sus tiendas; Inventarios y
 * feriados) y la parte elegida a la derecha. Se edita en un borrador y se
 * guarda entera; si otra persona guardó después, se pregunta antes de pisarla.
 *
 * La oficina, el almacén, la sucursal y sus agendas se eligen como en sus
 * apartados (Recepción, Picking, Transferencia); la simulación, como en
 * Simulación. Una agenda elegida de la lista guarda sus ids al guardar, y la
 * actualización ya no la busca. Cuántas semanas y días se leen se elige en el
 * panel al actualizar: todo se lee desde hoy.
 */

const tiendaVacia = (): TiendaCfgSt => ({
  codigo: "",
  nombre: "",
  agendaRecepcion: "",
  origen: "10095",
  agendaTransferencia: "",
  region: "",
  provincia: "",
  distrito: "",
});
const NOMBRE_PICKING: Record<TablaPickingSt, string> = {
  pickingRt: "Picking RT",
  pickingDt: "Picking DT",
};

/* ───────── Dónde está cada tienda, para el simulador: como en Simulación ───────── */

type Lista = Record<string, unknown>[];
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const LUGAR: Partial<Record<keyof TiendaCfgSt, Catalogo>> = {
  region: CATALOGOS.simulacion!.region,
  provincia: CATALOGOS.simulacion!.provincia,
  distrito: {
    depende: "region",
    cargar: async (c) => {
      const region = porNombre(
        await pedir<{ id: string; nombre: string }[]>("/simulacion/regiones", {
          pais: c.pais,
        }),
        c.region,
      );
      return region
        ? (
            await pedir<Lista>("/simulacion/distritos", {
              regionId: region.id,
              pais: c.pais,
            })
          ).map((d) => ({ valor: s(d.nombre), texto: s(d.code) }))
        : [];
    },
  },
};

/* ───────── Las columnas de cada parte ───────── */

interface Col<T> {
  clave: keyof T & string;
  /** Si otra columna ya usa esa clave */
  id?: string;
  et: string;
  req?: boolean;
  ancho: number;
  ayuda?: string;
  /** Se escribe con sugerencias (como en los Atajos) */
  catalogo?: Catalogo;
  /** Solo se enseña: la tienda se define en «Recepción» */
  fija?: boolean;
  /** Su propio campo: el buscador de la oficina o la lista de agendas, como en su apartado */
  celda?: (f: T, i: number) => ReactNode;
}
const TIENDA_FIJA: Col<TiendaCfgSt>[] = [
  { clave: "codigo", et: "Código", ancho: 80, fija: true },
  { clave: "nombre", et: "Tienda", ancho: 170, fija: true },
];
const COL_SIMULACION: Col<TiendaCfgSt>[] = [
  ...TIENDA_FIJA,
  {
    clave: "region",
    et: "Región",
    ancho: 170,
    ayuda: "Con el código del distrito no hace falta",
    catalogo: LUGAR.region,
  },
  {
    clave: "provincia",
    et: "Provincia",
    ancho: 150,
    ayuda: "Solo si hay dos distritos con el mismo nombre",
    catalogo: LUGAR.provincia,
  },
  {
    clave: "distrito",
    et: "Distrito",
    ancho: 170,
    ayuda: "Su nombre, o su código (08314)",
    catalogo: LUGAR.distrito,
  },
];

/**
 * En Chile no hay provincias: se va de la región a la comuna (su código es
 * de cinco cifras, 13101). En Perú, departamento, provincia y distrito.
 */
function columnasSimulacion(pais: Pais): Col<TiendaCfgSt>[] {
  if (pais !== "CL") return COL_SIMULACION;
  return COL_SIMULACION.filter((c) => c.clave !== "provincia").map((c) =>
    c.clave === "region"
      ? { ...c, ayuda: "Con el código de la comuna no hace falta" }
      : c.clave === "distrito"
        ? { ...c, et: "Comuna", ayuda: "Su nombre, o su código (13101)" }
        : c,
  );
}

type Seccion =
  | "general"
  | "ids"
  | "recepcion"
  | "transferencia"
  | "simulacion"
  | TablaPickingSt
  | "bloqueos";
type Cambiar = (fn: (c: ConfiguracionSt) => void) => void;
type Elegir = (codigo: string, tabla: TablaSt, a: AgendaElegida) => void;

export function ConfiguracionStVista({
  pais,
  onGuardado,
}: {
  pais: Pais;
  onGuardado: () => void;
}) {
  const lectura = useQuery({
    queryKey: ["st-config", pais],
    queryFn: () => reporteSt.configuracion(pais),
    staleTime: 0,
  });
  if (lectura.isError)
    return (
      <div className="aviso-linea error" role="alert">
        <Icono nombre="info" estilo={{ width: 16 }} />
        <span>{(lectura.error as Error).message}</span>
      </div>
    );
  if (!lectura.data)
    return (
      <section
        className="bloque"
        style={{ padding: 16, display: "grid", gap: 10 }}
      >
        {Array.from({ length: 5 }, (_, k) => (
          <div key={k} className="esqueleto" style={{ height: 44 }} />
        ))}
      </section>
    );
  return (
    <Editor
      key={lectura.data.actualizadoEn ?? "nueva"}
      pais={pais}
      l={lectura.data}
      onGuardado={onGuardado}
      recargar={() => lectura.refetch()}
    />
  );
}

function Editor({
  pais,
  l,
  onGuardado,
  recargar,
}: {
  pais: Pais;
  l: LecturaConfigSt;
  onGuardado: () => void;
  recargar: () => void;
}) {
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const cliente = useQueryClient();
  const [b, setB] = useState<ConfiguracionSt>(() =>
    structuredClone(l.configuracion),
  );
  const [elegidos, setElegidos] = useState<Map<string, IdsElegidosSt>>(
    new Map(),
  );
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<{
    texto: ReactNode;
    error?: boolean;
  } | null>(null);
  const [seccion, setSeccion] = useState<Seccion>("recepcion");
  const archivo = useRef<HTMLInputElement>(null);
  const excel = useFlotante();
  const barra = useRef<HTMLElement>(null);
  const [barraVisible, setBarraVisible] = useState(true);
  const guardadaTexto = useMemo(
    () => JSON.stringify(l.configuracion),
    [l.configuracion],
  );
  const sucia = JSON.stringify(b) !== guardadaTexto || elegidos.size > 0;

  const cambiar: Cambiar = (fn) =>
    setB((x) => {
      const n = structuredClone(x);
      fn(n);
      return n;
    });

  // La barra de guardar sale abajo cuando la de arriba ya no se ve
  useEffect(() => {
    const el = barra.current;
    if (!el) return;
    const o = new IntersectionObserver(([e]) =>
      setBarraVisible(e.isIntersecting),
    );
    o.observe(el);
    return () => o.disconnect();
  }, []);

  // Avisa antes de salir con cambios sin guardar
  useEffect(() => {
    if (!sucia) return;
    const antes = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", antes);
    return () => removeEventListener("beforeunload", antes);
  }, [sucia]);

  const guardar = async (forzar = false): Promise<void> => {
    setGuardando(true);
    try {
      const r = await reporteSt.guardar(pais, b, l.actualizadoEn, forzar, [
        ...elegidos.values(),
      ]);
      setAviso(null);
      notificar(
        "Configuración del Reporte ST guardada",
        `${r.grupos} ${r.grupos === 1 ? "grupo" : "grupos"} y ${r.tiendas} tiendas${r.idsGuardados ? `; ${r.idsGuardados} agendas elegidas ya tienen sus ids` : ""}. La próxima actualización ya la usa.`,
      );
      if (r.avisoIds) notificar("Los ids no se guardaron", r.avisoIds, "mal");
      cliente.invalidateQueries({ queryKey: ["st-config", pais] });
      onGuardado();
    } catch (e) {
      const datos =
        e instanceof ApiError ? (e.datos as { motivo?: string } | null) : null;
      if (
        e instanceof ApiError &&
        e.status === 409 &&
        datos?.motivo === "version"
      ) {
        setGuardando(false);
        if (
          await preguntar(
            "Otra persona guardó la configuración",
            [
              e.message,
              "Si guardas la tuya, sus cambios se pierden. Si no, puedes ver su versión (y se pierden los tuyos).",
            ],
            { si: "Guardar la mía encima", no: "Todavía no", peligro: true },
          )
        )
          return guardar(true);
        setAviso({
          error: true,
          texto: (
            <>
              {e.message} Tus cambios siguen aquí, sin guardar.{" "}
              <button type="button" className="g12-enlace" onClick={recargar}>
                Ver su versión
              </button>
            </>
          ),
        });
        return;
      }
      const errores =
        e instanceof ApiError && e.status === 400
          ? e.message.split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚ"«])/)
          : null;
      setAviso({
        error: true,
        texto:
          errores && errores.length > 1 ? (
            <ListaErrores
              titulo="No se guardó: corrige esto antes"
              errores={errores}
            />
          ) : (
            (e as Error).message
          ),
      });
    } finally {
      setGuardando(false);
    }
  };

  const descartar = async () => {
    if (
      !(await preguntar(
        "Descartar los cambios",
        ["Se vuelve a la configuración guardada."],
        { si: "Descartar", no: "Seguir editando", peligro: true },
      ))
    )
      return;
    setB(structuredClone(l.configuracion));
    setElegidos(new Map());
    setAviso(null);
  };

  const importar = async (f: File) => {
    if (!/\.xlsx$/i.test(f.name))
      return setAviso({
        texto: `«${f.name}» no es un Excel .xlsx: exporta la configuración y edita ese archivo.`,
        error: true,
      });
    const motivos: ReactNode[] = [
      `Se carga «${f.name}» en el editor de ${pais} y sustituye lo que hay. No se guarda hasta que pulses «Guardar».`,
    ];
    const otro = /configuracion-(PE|CL)/.exec(f.name)?.[1];
    if (otro && otro !== pais)
      motivos.push(
        `Parece exportada de ${otro}: revisa códigos y agendas antes de guardarla en ${pais}.`,
      );
    if (sucia)
      motivos.push("Hay cambios sin guardar en el editor y se perderían.");
    if (
      !(await preguntar("Importar configuración", motivos, {
        si: "Importar",
        peligro: !!otro && otro !== pais,
      }))
    )
      return;
    setAviso({ texto: `Leyendo «${f.name}»…` });
    try {
      const r = await reporteSt.importar(pais, f);
      setB(r.configuracion);
      setElegidos(new Map());
      setSeccion("recepcion");
      setAviso(
        r.errores.length
          ? {
              error: true,
              texto: (
                <ListaErrores
                  titulo={`«${f.name}» tiene ${r.errores.length} problema(s): corrígelos antes de guardar`}
                  errores={r.errores}
                />
              ),
            }
          : { texto: `Importada «${f.name}». Revísala y pulsa «Guardar».` },
      );
    } catch (e) {
      setAviso({
        texto: `No se importó: ${(e as Error).message}`,
        error: true,
      });
    }
  };

  const exportar = async () => {
    try {
      await reporteSt.exportar(pais, b);
      notificar(
        sucia ? "Exportada la del editor" : "Configuración exportada",
        sucia ? "Lleva cambios que todavía no están guardados." : undefined,
      );
    } catch (e) {
      setAviso({ texto: (e as Error).message, error: true });
    }
  };

  const elegir: Elegir = (codigo, tabla, a) => {
    if (!a.scheduleId || !codigo) return;
    setElegidos((m) =>
      new Map(m).set(`${codigo}|${tabla}`, {
        codigo,
        tabla,
        ids: {
          scheduleId: a.scheduleId,
          capacityId: a.capacityId ?? null,
          nombre: a.nombre,
          servicio: a.typeOfService ?? null,
          ...(tabla === "transferencia"
            ? { origen: a.origen ?? null, destino: a.destino ?? null }
            : {}),
        },
      }),
    );
  };

  const tiendas = b.grupos.flatMap((g) => g.tiendas);
  const est = estadosIds(l, elegidos, b);
  const parte = { b, pais, est, cambiar };

  return (
    <div className="g12-entra g12-config st-config">
      <section className="bloque g12-estado-barra" ref={barra}>
        <div className="g12-estado">
          {sucia ? (
            <span className="etiqueta alerta">Cambios sin guardar</span>
          ) : (
            <span className="etiqueta neutra">Guardada</span>
          )}
          <span className="g12-estado-texto">
            {l.actualizadoEn ? (
              <>
                por <b>{l.actualizadoPor ?? "—"}</b> ·{" "}
                {fechaHora(new Date(l.actualizadoEn))}
              </>
            ) : (
              "Todavía no se ha guardado: agrega las tiendas aquí o importa un Excel de configuración."
            )}
          </span>
        </div>
        <div className="g12-herramientas">
          <button
            ref={excel.ancla}
            className="btn secundario"
            aria-haspopup="menu"
            onClick={excel.alternar}
          >
            <Icono nombre="hoja" />
            Excel
            <Icono nombre="abajo" estilo={{ width: 15, height: 15 }} />
          </button>
          <Flotante
            abierto={excel.abierto}
            onCerrar={excel.cerrar}
            ancla={excel.ancla}
            clase="panel-menu"
            alinear="fin"
            ancho={300}
          >
            <div
              role="menu"
              className="menu-flotante"
              onKeyDown={(e) => navegarConFlechas(e, ".item")}
            >
              <button
                role="menuitem"
                className="item"
                onClick={() => (excel.cerrar(), archivo.current?.click())}
              >
                <Icono nombre="revertir" />
                <span>
                  <b>Importar xlsx</b>
                  <small>
                    Carga en el editor una configuración exportada; no se guarda
                    hasta pulsar «Guardar»
                  </small>
                </span>
              </button>
              <button
                role="menuitem"
                className="item"
                onClick={() => (excel.cerrar(), exportar())}
              >
                <Icono nombre="bajar" />
                <span>
                  <b>Exportar xlsx</b>
                  <small>
                    La configuración del editor, con los ids guardados en gris
                  </small>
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
          <button
            className="btn fantasma"
            disabled={!sucia}
            onClick={descartar}
          >
            Descartar
          </button>
          <button
            className="btn primario"
            disabled={!sucia || guardando}
            onClick={() => guardar()}
          >
            {guardando ? (
              <span className="giro-chico" />
            ) : (
              <Icono nombre="check" />
            )}
            Guardar
          </button>
        </div>
      </section>

      {aviso && (
        <div
          className={`aviso-linea${aviso.error ? " error" : ""}`}
          role={aviso.error ? "alert" : "status"}
        >
          <Icono nombre="info" estilo={{ width: 16, flexShrink: 0 }} />
          <div>{aviso.texto}</div>
        </div>
      )}

      <div className="g12-config-rejilla">
        <Indice
          seccion={seccion}
          onElegir={setSeccion}
          b={b}
          l={l}
          pais={pais}
        />
        <div className="g12-config-contenido" key={seccion}>
          {seccion === "general" && (
            <General b={b} l={l} cambiar={cambiar} pais={pais} />
          )}
          {seccion === "recepcion" && (
            <SeccionRecepcion {...parte} onElegir={elegir} />
          )}
          {seccion === "transferencia" && (
            <SeccionTransferencia
              {...parte}
              onElegir={elegir}
              irA={setSeccion}
            />
          )}
          {seccion === "simulacion" && (
            <SeccionSimulacion {...parte} irA={setSeccion} />
          )}
          {(seccion === "pickingRt" || seccion === "pickingDt") && (
            <SeccionPicking
              key={seccion}
              tabla={seccion}
              {...parte}
              onElegir={elegir}
            />
          )}
          {seccion === "ids" && <Ids pais={pais} l={l} recargar={recargar} />}
          {seccion === "bloqueos" && (
            <Bloqueos
              b={b.bloqueos}
              tiendas={tiendas}
              onCambio={(bloqueos) => cambiar((c) => (c.bloqueos = bloqueos))}
            />
          )}
        </div>
      </div>

      {typeof document !== "undefined" &&
        createPortal(
          <div
            className={`pendientes${sucia && !barraVisible ? "" : " cerrado"}`}
            role="region"
            aria-label="Cambios sin guardar"
          >
            <span>Cambios sin guardar en la configuración del Reporte ST</span>
            <button className="btn fantasma chico" onClick={descartar}>
              Descartar
            </button>
            <button
              className="btn primario chico"
              disabled={guardando}
              onClick={() => guardar()}
            >
              Guardar
            </button>
          </div>,
          document.body,
        )}
    </div>
  );
}

function ListaErrores({
  titulo,
  errores,
}: {
  titulo: string;
  errores: string[];
}) {
  return (
    <>
      <b>{titulo}</b>
      <ul style={{ paddingLeft: 18, marginTop: 4 }}>
        {errores.slice(0, 15).map((x, k) => (
          <li key={k}>{x}</li>
        ))}
      </ul>
      {errores.length > 15 && (
        <small className="tenue">…y {errores.length - 15} más.</small>
      )}
    </>
  );
}

/* ───────── El índice: cada parte con sus cifras, lo que le falta y si tiene cambios ───────── */
/** Una entrada del índice, como en el G12 */
function Item({
  id,
  actual,
  onElegir,
  titulo,
  sub,
  alerta,
  alertaTexto,
  sucio,
}: {
  id: Seccion;
  actual: Seccion;
  onElegir: (s: Seccion) => void;
  titulo: string;
  sub: string;
  alerta?: number;
  alertaTexto?: string;
  sucio?: boolean;
}) {
  return (
    <button
      type="button"
      className="g12-indice-item"
      aria-current={actual === id ? "true" : undefined}
      onClick={() => onElegir(id)}
    >
      <span className="g12-indice-texto">
        <b>{titulo}</b>
        <small>{sub}</small>
      </span>
      {alerta ? (
        <span className="g12-indice-alerta" title={alertaTexto}>
          {alerta}
        </span>
      ) : null}
      {sucio && (
        <span className="g12-indice-sucio" title="Cambios sin guardar" />
      )}
    </button>
  );
}

const distinto = (a: unknown, c: unknown) =>
  JSON.stringify(a ?? null) !== JSON.stringify(c ?? null);
/** Lo que edita cada parte, para saber si tiene cambios */
const deGeneral = (c: ConfiguracionSt) => [
  c.grupoLeadtimeId ?? null,
  c.horaCorte ?? null,
  c.grupos.map((g) => g.grupoLeadtimeId ?? null),
];
const deRecepcion = (c: ConfiguracionSt) =>
  c.grupos.map((g) => [
    g.nombre,
    g.tiendas.map((t) => [t.codigo, t.nombre, t.agendaRecepcion]),
  ]);
const deTransferencia = (c: ConfiguracionSt) =>
  c.grupos.flatMap((g) =>
    g.tiendas.map((t) => [t.origen, t.agendaTransferencia]),
  );
const deSimulacion = (c: ConfiguracionSt) => [
  c.simulacion,
  c.grupos.flatMap((g) =>
    g.tiendas.map((t) => [t.region, t.provincia, t.distrito]),
  ),
];
const n = (x: number, uno: string, varios: string) =>
  `${x} ${x === 1 ? uno : varios}`;

function Indice({
  seccion,
  onElegir,
  b,
  l,
  pais,
}: {
  seccion: Seccion;
  onElegir: (s: Seccion) => void;
  b: ConfiguracionSt;
  l: LecturaConfigSt;
  pais: Pais;
}) {
  const g0 = l.configuracion;
  // Los grupos de Lead time que se usan: el general, o el de cada grupo de tiendas
  const nombreLt = (id?: string | null) =>
    l.gruposLeadtime.find((g) => g.id === id)?.nombre;
  const usados = b.grupos.length
    ? b.grupos.map((g) => g.grupoLeadtimeId || b.grupoLeadtimeId)
    : [b.grupoLeadtimeId];
  const sinLt = usados.filter((id) => !nombreLt(id)).length;
  const grupoLt = [...new Set(usados.map(nombreLt).filter(Boolean))].join(", ");
  const ids = l.ids;
  const tiendas = b.grupos.flatMap((g) => g.tiendas);
  const conTra = tiendas.filter((t) => t.agendaTransferencia).length;
  const conDistrito = tiendas.filter((t) => t.distrito).length;
  const item = { actual: seccion, onElegir };
  return (
    <nav
      className="bloque g12-indice"
      aria-label="Secciones de la configuración"
    >
      <div className="g12-indice-grupo">
        <Item
          {...item}
          id="general"
          titulo="General"
          sub={
            !grupoLt
              ? "Sin grupo de Lead time"
              : sinLt
                ? `${grupoLt} · ${sinLt} sin vincular`
                : grupoLt
          }
          sucio={distinto(deGeneral(b), deGeneral(g0))}
        />
        <Item
          {...item}
          id="ids"
          titulo="Ids de Ripley"
          sub={
            ids.items
              ? `${nf(ids.guardados ?? 0)} de ${nf(ids.items)} guardados`
              : "Sin tiendas todavía"
          }
        />
      </div>
      <div className="g12-indice-grupo">
        <p>Reporte ST</p>
        <Item
          {...item}
          id="recepcion"
          titulo="Recepción"
          sub={`${n(b.grupos.length, "grupo", "grupos")} · ${n(tiendas.length, "tienda", "tiendas")}`}
          alerta={
            tiendas.filter((t) => !t.codigo || !t.nombre || !t.agendaRecepcion)
              .length
          }
          alertaTexto="Tiendas a las que les falta el código, el nombre o la agenda de recepción"
          sucio={distinto(deRecepcion(b), deRecepcion(g0))}
        />
        <Item
          {...item}
          id="transferencia"
          titulo="Transferencia"
          sub={
            tiendas.length
              ? `${conTra} de ${tiendas.length} con agenda`
              : "Sin tiendas todavía"
          }
          alerta={
            tiendas.filter((t) => t.agendaTransferencia && !t.origen).length
          }
          alertaTexto="Con agenda de transferencia pero sin origen"
          sucio={distinto(deTransferencia(b), deTransferencia(g0))}
        />
        <Item
          {...item}
          id="simulacion"
          titulo="Simulación"
          sub={
            b.simulacion?.almacen
              ? `Almacén ${b.simulacion.almacen} · ${conDistrito} de ${tiendas.length} con ${pais === "CL" ? "comuna" : "distrito"}`
              : "Sin configurar: sin fecha real"
          }
          sucio={distinto(deSimulacion(b), deSimulacion(g0))}
        />
      </div>
      <div className="g12-indice-grupo">
        <p>Picking</p>
        {(["pickingRt", "pickingDt"] as const).map((tabla) => {
          const lista = b[tabla] ?? [];
          const grupos = new Set(lista.map((t) => t.grupo || "Sin grupo"));
          return (
            <Item
              {...item}
              key={tabla}
              id={tabla}
              titulo={NOMBRE_PICKING[tabla]}
              sub={
                lista.length
                  ? `${n(lista.length, "tienda", "tiendas")} · ${n(grupos.size, "grupo", "grupos")}`
                  : "Sin tiendas: no sale"
              }
              alerta={
                lista.filter((t) => !t.codigo || !t.nombre || !t.agenda).length
              }
              alertaTexto="Tiendas a las que les falta el código, el nombre o la agenda"
              sucio={distinto(lista, g0[tabla])}
            />
          );
        })}
      </div>
      <div className="g12-indice-grupo">
        <Item
          {...item}
          id="bloqueos"
          titulo="Inventarios y feriados"
          sub={n(b.bloqueos.length, "bloqueo", "bloqueos")}
          sucio={distinto(b.bloqueos, g0.bloqueos)}
        />
      </div>
    </nav>
  );
}

/* ───────── General: el grupo de Lead time ───────── */
const ZONA: Record<Pais, string> = {
  PE: "America/Lima",
  CL: "America/Santiago",
};
const NOMBRE_PAIS: Record<Pais, string> = { PE: "Perú", CL: "Chile" };
const HORA_CORTE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** La hora y el día de ahora en el país, al segundo */
function useAhoraEnPais(pais: Pais) {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  const parte = (op: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: ZONA[pais], ...op }).format(
      ahora,
    );
  return {
    hoy: parte({ year: "numeric", month: "2-digit", day: "2-digit" }),
    hora: parte({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
    segundos: parte({
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }),
  };
}

/** «2026-12-02» + 1 día */
function manana(iso: string) {
  const [a, m, d] = iso.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d + 1));
  return f.toISOString().slice(0, 10);
}

/** Pone o quita el grupo de Lead time propio de un grupo de tiendas */
const vincular = (g: GrupoCfgSt, id: string | null) => {
  if (id) g.grupoLeadtimeId = id;
  else delete g.grupoLeadtimeId;
};

function General({
  b,
  l,
  cambiar,
  pais,
}: {
  b: ConfiguracionSt;
  l: LecturaConfigSt;
  cambiar: Cambiar;
  pais: Pais;
}) {
  const { hoy: hoyPais, hora, segundos } = useAhoraEnPais(pais);
  const corte =
    b.horaCorte && HORA_CORTE.test(b.horaCorte) ? b.horaCorte : null;
  const pasado = !!corte && hora >= corte;
  // Pasada la hora de corte, lo vendido cuenta como venta de mañana
  const venta = pasado ? manana(hoyPais) : hoyPais;
  // Con alguno propio, va por grupo; sin ninguno todavía, lo que se eligió aquí
  const [elegidoPorGrupo, setElegidoPorGrupo] = useState(false);
  const porGrupo =
    b.grupos.some((g) => g.grupoLeadtimeId) ||
    (elegidoPorGrupo && !b.grupoLeadtimeId);
  /**
   * De una malla para todas a una por grupo, y al revés: se parte de lo que ya
   * había, y queda un solo sitio donde está el vínculo.
   */
  const cambiarVinculo = (modo: "general" | "grupo") => {
    if ((modo === "grupo") === porGrupo) return;
    setElegidoPorGrupo(modo === "grupo");
    cambiar((c) => {
      if (modo === "grupo") {
        for (const g of c.grupos) vincular(g, c.grupoLeadtimeId);
        c.grupoLeadtimeId = null;
      } else {
        c.grupoLeadtimeId ??=
          c.grupos.find((g) => g.grupoLeadtimeId)?.grupoLeadtimeId ?? null;
        for (const g of c.grupos) vincular(g, null);
      }
    });
  };
  const mallas = l.gruposLeadtime.map((g) => ({
    valor: g.id,
    texto: g.nombre,
  }));
  const vacioLt = mallas.length
    ? "Elige el grupo de matrices"
    : "No hay grupos de matrices en Lead time";
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <div className="g12-seccion-titulo">
          <h2>General</h2>
          <p>
            La malla y la fecha teórica salen de Lead time, para una venta de
            hoy (o de mañana, pasada la hora de corte). Todo se lee desde hoy:
            las semanas del ST y los días de RT y DT se eligen en el panel, al
            actualizar.
          </p>
        </div>
      </header>
      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Lead time</h4>
          <span>
            Las matrices con las que se une la transferencia a la recepción.
          </span>
        </div>
        {(b.grupos.length > 1 || porGrupo) && (
          <div className="st-lt-modo">
            <Segmento
              etiqueta="Cómo se vincula el Lead time"
              valor={porGrupo ? "grupo" : "general"}
              opciones={[
                { valor: "general", texto: "Uno para todas las tiendas" },
                { valor: "grupo", texto: "Uno por grupo de tiendas" },
              ]}
              onCambio={cambiarVinculo}
            />
          </div>
        )}
        <div className="st-conf-general">
          {porGrupo ? (
            b.grupos.map((g, gi) => (
              <div className="campo" key={gi}>
                <label htmlFor={`st-lt-${gi}`}>
                  {g.nombre || `Grupo ${gi + 1}`}{" "}
                  <span className="tenue">
                    {n(g.tiendas.length, "tienda", "tiendas")}
                  </span>
                </label>
                <Desplegable
                  id={`st-lt-${gi}`}
                  valor={g.grupoLeadtimeId || b.grupoLeadtimeId}
                  vacio={vacioLt}
                  opciones={mallas}
                  onCambio={(v) => cambiar((c) => vincular(c.grupos[gi], v))}
                />
              </div>
            ))
          ) : (
            <div className="campo">
              <label htmlFor="st-lt">Grupo de Lead time</label>
              <Desplegable
                id="st-lt"
                valor={b.grupoLeadtimeId}
                vacio={vacioLt}
                opciones={mallas}
                onCambio={(v) => cambiar((c) => (c.grupoLeadtimeId = v))}
              />
            </div>
          )}
        </div>
        <div className="st-conf-general">
          <div className="campo">
            <label htmlFor="st-corte">Hora de corte del ST</label>
            <SelectorHora
              id="st-corte"
              valor={b.horaCorte ?? null}
              vacio="Sin hora de corte"
              ahora={hora}
              quitar="Sin hora de corte"
              onCambio={(v) => cambiar((c) => (c.horaCorte = v))}
            />
          </div>
          <div className="st-reloj" aria-label={`Hora de ${NOMBRE_PAIS[pais]}`}>
            <small>Hora de {NOMBRE_PAIS[pais]}</small>
            <b>{segundos}</b>
          </div>
        </div>
        <p className={`st-corte-estado${pasado ? " pasado" : ""}`}>
          {!corte
            ? `Sin hora de corte: la fecha teórica es siempre la de una venta de hoy (${fechaLt(venta)}).`
            : pasado
              ? `Pasaron las ${corte} en ${NOMBRE_PAIS[pais]}: lo que se vende ahora cuenta como venta de mañana, ${fechaLt(venta)}.`
              : `Hasta las ${corte} de ${NOMBRE_PAIS[pais]} la venta es de hoy, ${fechaLt(venta)}; desde esa hora, de mañana.`}
        </p>
      </div>
      <Recorrido b={b} l={l} venta={venta} />
    </div>
  );
}

/**
 * El recorrido de cada tienda del ST para la venta de ahora: con qué versión
 * del Lead time, cuándo transfiere, recepciona y despacha. Es lo que da la
 * fecha teórica (sin inventarios ni feriados, que el reporte corre después).
 */
function Recorrido({
  b,
  l,
  venta,
}: {
  b: ConfiguracionSt;
  l: LecturaConfigSt;
  venta: string;
}) {
  // El de cada grupo de tiendas; si no tiene, el general o, sin vincular, el primero (como el reporte)
  const idDe = (g?: GrupoCfgSt) =>
    g?.grupoLeadtimeId || b.grupoLeadtimeId || l.gruposLeadtime[0]?.id || null;
  const usados = [
    ...new Set(
      b.grupos
        .filter((g) => g.tiendas.length)
        .map(idDe)
        .filter((id): id is string => !!id),
    ),
  ];
  const calculos = useQueries({
    queries: usados.map((id) => ({
      queryKey: ["lt-calculo", id, venta],
      queryFn: () => leadTime.leadTime(id, venta),
      staleTime: 60_000,
    })),
  });
  const porLeadtime = new Map(
    usados.map((id, i) => [
      id,
      {
        nombre: l.gruposLeadtime.find((g) => g.id === id)?.nombre ?? "",
        cargando: calculos[i].isLoading,
        error: calculos[i].error as Error | null,
        filas: new Map(
          (calculos[i].data?.filas ?? []).map((f) => [f.codigo, f]),
        ),
      },
    ]),
  );
  const varios = usados.length > 1;
  const grupoId = usados[0] ?? idDe();
  const tiendas = b.grupos.flatMap((g) =>
    g.tiendas.map((t) => ({ ...t, lt: porLeadtime.get(idDe(g) ?? "") })),
  );
  return (
    <div className="g12-c-seccion">
      <div className="g12-c-seccion-cab">
        <h4>Recorrido de hoy</h4>
        <span>
          Venta del {fechaLt(venta)}: lo que da la fecha teórica de cada tienda.
        </span>
      </div>
      {!grupoId ? (
        <p className="tenue st-recorrido-vacio">
          Elige el grupo de Lead time para ver el recorrido.
        </p>
      ) : !tiendas.length ? (
        <p className="tenue st-recorrido-vacio">
          Todavía no hay tiendas: añádelas en «Recepción».
        </p>
      ) : (
        <div className="st-recorrido">
          <table className="lt-tabla">
            <thead>
              <tr>
                <th className="izq">Código</th>
                <th className="izq">Tienda</th>
                {varios && <th className="izq">Lead time</th>}
                <th className="izq">Con</th>
                <th>Transfiere</th>
                <th>Recepciona</th>
                <th>Despacha</th>
              </tr>
            </thead>
            <tbody>
              {tiendas.map((t, i) => {
                const f = t.lt?.filas.get(t.codigo);
                return (
                  <tr key={`${t.codigo}-${i}`}>
                    <td className="izq mono">{t.codigo}</td>
                    <td className="izq">{t.nombre || f?.nombre || "—"}</td>
                    {varios && <td className="izq">{t.lt?.nombre}</td>}
                    {t.lt?.error ? (
                      <td className="izq lt-error" colSpan={4}>
                        {t.lt.error.message}
                      </td>
                    ) : t.lt?.cargando ? (
                      <td className="izq tenue" colSpan={4}>
                        Calculando…
                      </td>
                    ) : !f ? (
                      <td className="izq tenue" colSpan={4}>
                        No está en el grupo de Lead time
                      </td>
                    ) : f.error ? (
                      <td className="izq lt-error" colSpan={4}>
                        {f.error}
                      </td>
                    ) : (
                      <>
                        <td className="izq">
                          <span
                            className={`lt-con ${esBase(f.usada) ? "base" : "evento"}`}
                          >
                            {esBase(f.usada)
                              ? `${f.usada} (base)`
                              : `Evento ${f.usada}`}
                          </span>
                        </td>
                        <td>{fechaLt(f.transferencia)}</td>
                        <td>{fechaLt(f.recepcion)}</td>
                        <td>
                          <b>{fechaLt(f.despacho)}</b>
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ───────── Ids de Ripley ───────── */
function Ids({
  pais,
  l,
  recargar,
}: {
  pais: Pais;
  l: LecturaConfigSt;
  recargar: () => void;
}) {
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const [trabajando, setTrabajando] = useState(false);
  const r = l.ids;
  const items = r.items ?? r.tiendas;
  const guardados = r.guardados ?? r.conIds;
  const pct = items ? Math.round((guardados / items) * 100) : 0;
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <div className="g12-seccion-titulo">
          <h2>Ids de Ripley</h2>
          <p>
            Con qué ids se le pide a Ripley cada agenda y cada simulación. Se
            buscan una vez y se guardan.
          </p>
        </div>
      </header>
      <div className="g12-conexiones">
        <section className="bloque g12-conexion">
          <div className="g12-conexion-cab">
            <span className="g12-conexion-icono" aria-hidden="true">
              #
            </span>
            <div>
              <b>Ids guardados</b>
              <small>
                Agendas de recepción, transferencia y picking, y la simulación
                de cada tienda
              </small>
            </div>
          </div>
          {items ? (
            <>
              <div
                className="g12-ids-barra"
                role="img"
                aria-label={`${pct}% con ids`}
              >
                <span style={{ width: `${pct}%` }} />
              </div>
              <div className="g12-conexion-sub">
                <b>{nf(guardados)}</b> de {nf(items)} con sus ids guardados ·{" "}
                <b>{r.conIds}</b> de {r.tiendas} tiendas con todo.
                {r.porConsultar ? (
                  <>
                    {" "}
                    Las otras <b>{r.porConsultar}</b> se buscan en la próxima
                    actualización.
                  </>
                ) : null}
              </div>
            </>
          ) : (
            <div className="g12-conexion-sub">
              La configuración no tiene tiendas todavía.
            </div>
          )}
          <div className="g12-conexion-acciones">
            <button
              className="btn fantasma chico"
              disabled={trabajando || !guardados}
              onClick={async () => {
                const ok = await preguntar(
                  "Volver a consultar los ids",
                  [
                    "Se olvidan los ids de Ripley guardados de todas las tiendas del Reporte ST de este país.",
                    "La próxima actualización los vuelve a buscar todos por su nombre: tardará más, una sola vez.",
                    "Úsalo si en Ripley se creó, borró o rehízo una agenda u oficina con el mismo nombre.",
                  ],
                  { si: "Volver a consultarlos", peligro: true },
                );
                if (!ok) return;
                setTrabajando(true);
                try {
                  const x = await reporteSt.olvidarIds(pais);
                  notificar(
                    `Ids olvidados (${x.olvidados})`,
                    "Se buscan otra vez en la próxima actualización.",
                  );
                  recargar();
                } catch (e) {
                  notificar(
                    "No se pudieron olvidar",
                    (e as Error).message,
                    "mal",
                  );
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
            <p>
              Al elegir una agenda de la lista en una tienda, sus ids se guardan
              con la configuración y la actualización ya no la busca. Lo escrito
              a mano se busca por su nombre en la primera actualización y
              también queda guardado. Solo se vuelve a buscar lo que cambias. En
              cada tienda, la columna «Ids» dice qué tiene guardado.
            </p>
          </details>
        </section>
      </div>
    </div>
  );
}

/* ───────── Los ids de cada fila: guardados, elegidos ahora o se buscan al actualizar ───────── */
type EstadoId = "guardado" | "elegido" | "consulta" | null;
const TEXTO_ID: Record<Exclude<EstadoId, null>, [string, string]> = {
  guardado: [
    "Guardados",
    "Los ids de Ripley están guardados: la actualización va directo a las capacidades",
  ],
  elegido: [
    "Elegidos",
    "Elegida de la lista: sus ids se guardan al pulsar «Guardar»",
  ],
  consulta: [
    "Por buscar",
    "Se busca por su nombre en la próxima actualización, y sus ids quedan guardados",
  ],
};
const plano = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();

function EstadoIdCelda({ e }: { e: EstadoId }) {
  if (!e) return <span className="tenue">—</span>;
  return (
    <span className={`st-id ${e}`} title={TEXTO_ID[e][1]}>
      <i aria-hidden="true" />
      {TEXTO_ID[e][0]}
    </span>
  );
}

/** Qué ids tiene cada cosa, comparando el borrador con lo guardado */
function estadosIds(
  l: LecturaConfigSt,
  elegidos: Map<string, IdsElegidosSt>,
  b: ConfiguracionSt,
) {
  const guardadas = new Map(
    l.configuracion.grupos.flatMap((g) => g.tiendas).map((t) => [t.codigo, t]),
  );
  const ok = l.ids.porTienda ?? {};
  const igual = (t: TiendaCfgSt, campos: (keyof TiendaCfgSt)[]) => {
    const antes = guardadas.get(t.codigo);
    return (
      !!antes &&
      campos.every(
        (k) => plano(String(antes[k] ?? "")) === plano(String(t[k] ?? "")),
      )
    );
  };
  const elegida = (codigo: string, tabla: TablaSt, valor: string) => {
    const e = elegidos.get(`${codigo}|${tabla}`);
    return !!e && plano(e.ids.nombre) === plano(valor);
  };
  const agenda =
    (tabla: "recepcion" | "transferencia", campos: (keyof TiendaCfgSt)[]) =>
    (t: TiendaCfgSt): EstadoId => {
      const valor =
        tabla === "recepcion" ? t.agendaRecepcion : t.agendaTransferencia;
      if (!valor) return null;
      if (elegida(t.codigo, tabla, valor)) return "elegido";
      return igual(t, campos) && ok[t.codigo]?.[tabla]
        ? "guardado"
        : "consulta";
    };
  return {
    recepcion: agenda("recepcion", ["agendaRecepcion"]),
    transferencia: agenda("transferencia", ["origen", "agendaTransferencia"]),
    simulacion: (t: TiendaCfgSt): EstadoId =>
      !b.simulacion?.almacen || !t.distrito
        ? null
        : igual(t, ["region", "provincia", "distrito"]) &&
            ok[t.codigo]?.simulacion
          ? "guardado"
          : "consulta",
    picking:
      (tabla: TablaPickingSt) =>
      (t: TiendaPickingSt): EstadoId => {
        if (!t.agenda) return null;
        if (elegida(t.codigo, tabla, t.agenda)) return "elegido";
        const antes = (l.configuracion[tabla] ?? []).find(
          (x) => x.codigo === t.codigo,
        );
        return antes &&
          plano(antes.agenda) === plano(t.agenda) &&
          l.ids.porPicking?.[tabla]?.[t.codigo]
          ? "guardado"
          : "consulta";
      },
  };
}
type Estados = ReturnType<typeof estadosIds>;

/* ───────── Una tabla de filas editables, como las del G12 ───────── */
function TablaFilas<T extends object>({
  filas,
  columnas,
  pais,
  onCampo,
  estado,
  mover,
  quitar,
  vacio,
}: {
  filas: T[];
  columnas: Col<T>[];
  pais: Pais;
  onCampo: (i: number, clave: keyof T & string, v: string) => void;
  estado?: (f: T) => EstadoId;
  mover?: (i: number, d: number) => void;
  quitar?: (i: number) => void;
  vacio: string;
}) {
  const total = columnas.length + 1 + (estado ? 1 : 0) + (quitar ? 1 : 0);
  return (
    <div className="g12-desliza st-desliza">
      <table className="g12-editor g12-items st-tiendas-tabla">
        <thead>
          <tr>
            <th className="nu">#</th>
            {columnas.map((c) => (
              <th
                key={c.id ?? c.clave}
                className={c.req ? "req" : ""}
                title={c.ayuda}
                style={{ minWidth: c.ancho }}
              >
                {c.et}
              </th>
            ))}
            {estado && <th title="Los ids de Ripley de esta agenda">Ids</th>}
            {quitar && <th />}
          </tr>
        </thead>
        <tbody>
          {filas.map((f, i) => {
            const fila = f as unknown as Record<string, string>;
            const ctx: Record<string, string> = { ...fila, pais };
            return (
              <tr key={i}>
                <td className="nu tenue">{i + 1}</td>
                {columnas.map((c) =>
                  c.fija ? (
                    <td key={c.id ?? c.clave} className="st-fija">
                      {c.clave === "codigo" ? (
                        <span className="st-cod">{fila[c.clave] || "—"}</span>
                      ) : (
                        fila[c.clave] || (
                          <span className="tenue">Sin nombre</span>
                        )
                      )}
                    </td>
                  ) : c.celda ? (
                    <td key={c.id ?? c.clave}>{c.celda(f, i)}</td>
                  ) : (
                    <td key={c.id ?? c.clave}>
                      <CampoSugerido
                        valor={String(fila[c.clave] ?? "")}
                        onCambio={(v) => onCampo(i, c.clave, v)}
                        catalogo={c.catalogo}
                        clave={c.clave}
                        contexto={ctx}
                        etiqueta={`${c.et} de ${fila.nombre || `la fila ${i + 1}`}`}
                        placeholder={c.req ? "" : "Opcional"}
                      />
                    </td>
                  ),
                )}
                {estado && (
                  <td>
                    <EstadoIdCelda e={estado(f)} />
                  </td>
                )}
                {quitar && (
                  <td className="acciones">
                    {mover && (
                      <>
                        <button
                          className="btn icono fantasma chico"
                          disabled={i === 0}
                          aria-label="Subir"
                          onClick={() => mover(i, -1)}
                          style={{ transform: "rotate(180deg)" }}
                        >
                          <Icono nombre="abajo" />
                        </button>
                        <button
                          className="btn icono fantasma chico"
                          disabled={i === filas.length - 1}
                          aria-label="Bajar"
                          onClick={() => mover(i, 1)}
                        >
                          <Icono nombre="abajo" />
                        </button>
                      </>
                    )}
                    <button
                      className="btn icono fantasma chico quitar"
                      aria-label={`Quitar ${fila.nombre || "la fila"}`}
                      onClick={() => quitar(i)}
                    >
                      <Icono nombre="cerrar" />
                    </button>
                  </td>
                )}
              </tr>
            );
          })}
          {!filas.length && (
            <tr>
              <td colSpan={total} className="vacio-celda">
                {vacio}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

const intercambiar = <T,>(lista: T[], i: number, d: number) => {
  const j = i + d;
  if (j >= 0 && j < lista.length) [lista[i], lista[j]] = [lista[j], lista[i]];
};

/* ───────── Recepción: los grupos, sus tiendas y la agenda de recepción de cada una ───────── */
function SeccionRecepcion({
  b,
  pais,
  est,
  cambiar,
  onElegir,
}: {
  b: ConfiguracionSt;
  pais: Pais;
  est: Estados;
  cambiar: Cambiar;
  onElegir: Elegir;
}) {
  const preguntar = usePreguntar();
  const tiendas = b.grupos.reduce((x, g) => x + g.tiendas.length, 0);
  const quitarGrupo = async (gi: number) => {
    const g = b.grupos[gi];
    if (
      g.tiendas.length &&
      !(await preguntar(
        `Quitar el grupo ${g.nombre}`,
        [
          `Sale con sus ${g.tiendas.length} tiendas, también de la transferencia y la simulación. No se guarda hasta que pulses «Guardar».`,
        ],
        {
          si: "Quitar",
          no: "Dejarlo",
          peligro: true,
        },
      ))
    )
      return;
    cambiar((c) => c.grupos.splice(gi, 1));
  };
  const columnas = (gi: number): Col<TiendaCfgSt>[] => [
    {
      clave: "codigo",
      et: "Oficina",
      req: true,
      ancho: 230,
      ayuda: "Búscala por su código o su nombre, como en Recepción",
      celda: (t, i) => (
        <CampoOficina
          pais={pais}
          codigo={t.codigo}
          nombre={t.nombre}
          onElegir={(o) =>
            cambiar((c) => {
              const x = c.grupos[gi].tiendas[i];
              if (x.codigo !== o.code) x.agendaRecepcion = "";
              x.codigo = o.code;
              if (!x.nombre) x.nombre = o.nombre;
            })
          }
        />
      ),
    },
    {
      clave: "nombre",
      et: "Nombre",
      req: true,
      ancho: 170,
      ayuda: "Cómo se llama en el reporte",
    },
    {
      clave: "agendaRecepcion",
      et: "Agenda de recepción",
      req: true,
      ancho: 260,
      ayuda:
        "Las agendas de la oficina, como en Recepción. Con dos del mismo nombre (ST y SE), elige la ST",
      celda: (t, i) => (
        <AgendaRecepcionCampo
          pais={pais}
          oficina={t.codigo}
          nombre={t.agendaRecepcion}
          preferido="ST"
          etiqueta={`Agenda de recepción de ${t.nombre || `la tienda ${i + 1}`}`}
          onElegir={(a) => {
            cambiar(
              (c) => (c.grupos[gi].tiendas[i].agendaRecepcion = a.nombre),
            );
            onElegir(t.codigo, "recepcion", a);
          }}
        />
      ),
    },
  ];
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <span className="g12-comp-marca" aria-hidden="true" />
        <div className="g12-seccion-titulo">
          <h2>Recepción ST</h2>
          <p>
            Las tiendas del reporte, por grupo, con su agenda de recepción. Aquí
            se crean y se quitan las tiendas: su transferencia y su simulación
            van en sus partes. La oficina y su agenda se eligen como en
            Recepción; la agenda elegida de la lista guarda sus ids.
          </p>
        </div>
        <div className="g12-comp-cuentas">
          <span className="etiqueta neutra">
            {n(b.grupos.length, "grupo", "grupos")}
          </span>
          <span className="etiqueta neutra">
            {n(tiendas, "tienda", "tiendas")}
          </span>
        </div>
      </header>
      {b.grupos.map((g, gi) => (
        <div className="g12-c-seccion" key={gi}>
          <div className="g12-c-seccion-cab st-grupo-cab">
            <span className="st-indice-n" aria-hidden="true">
              {gi + 1}
            </span>
            <input
              className="st-grupo-nombre"
              value={g.nombre}
              maxLength={80}
              aria-label={`Nombre del grupo ${gi + 1}`}
              onChange={(e) =>
                cambiar((c) => (c.grupos[gi].nombre = e.target.value))
              }
            />
            <span className="espacio" />
            <button
              type="button"
              className="btn icono fantasma chico"
              disabled={gi === 0}
              aria-label="Subir el grupo"
              style={{ transform: "rotate(180deg)" }}
              onClick={() => cambiar((c) => intercambiar(c.grupos, gi, -1))}
            >
              <Icono nombre="abajo" />
            </button>
            <button
              type="button"
              className="btn icono fantasma chico"
              disabled={gi === b.grupos.length - 1}
              aria-label="Bajar el grupo"
              onClick={() => cambiar((c) => intercambiar(c.grupos, gi, 1))}
            >
              <Icono nombre="abajo" />
            </button>
            <button
              type="button"
              className="btn fantasma chico quitar"
              onClick={() => quitarGrupo(gi)}
            >
              <Icono nombre="quitar" />
              Quitar grupo
            </button>
          </div>
          <TablaFilas
            filas={g.tiendas}
            columnas={columnas(gi)}
            pais={pais}
            onCampo={(i, k, v) =>
              cambiar((c) => ((c.grupos[gi].tiendas[i][k] as string) = v))
            }
            estado={est.recepcion}
            mover={(i, d) =>
              cambiar((c) => intercambiar(c.grupos[gi].tiendas, i, d))
            }
            quitar={(i) => cambiar((c) => c.grupos[gi].tiendas.splice(i, 1))}
            vacio="Sin tiendas: añade la primera."
          />
          <button
            type="button"
            className="btn fantasma chico g12-anadir"
            disabled={g.tiendas.length >= 100}
            onClick={() =>
              cambiar((c) => c.grupos[gi].tiendas.push(tiendaVacia()))
            }
          >
            + Añadir tienda
          </button>
        </div>
      ))}
      <button
        type="button"
        className="btn secundario st-anadir-grupo"
        disabled={b.grupos.length >= 20}
        onClick={() =>
          cambiar((c) =>
            c.grupos.push({
              nombre: `Grupo ${c.grupos.length + 1}`,
              tiendas: [tiendaVacia()],
            }),
          )
        }
      >
        <Icono nombre="mas" />
        Añadir grupo
      </button>
    </div>
  );
}

/** El clúster de una tienda, como lo busca el backend: por su código o, si no, por el nombre */
function clusterDe(
  todos: { nombre: string; almacenes: { code: string }[] }[],
  codigo: string,
): string {
  if (!codigo) return "";
  const suyos = todos.filter((c) => c.almacenes.some((a) => a.code === codigo));
  return (suyos.length ? suyos : todos.filter((c) => c.nombre.includes(codigo)))
    .map((c) => c.nombre)
    .join(", ");
}

/* ───────── Transferencia: de dónde sale y su agenda, por tienda, como en Transferencia ───────── */
function SeccionTransferencia({
  b,
  pais,
  est,
  cambiar,
  onElegir,
  irA,
}: {
  b: ConfiguracionSt;
  pais: Pais;
  est: Estados;
  cambiar: Cambiar;
  onElegir: Elegir;
  irA: (s: Seccion) => void;
}) {
  const tiendas = b.grupos.flatMap((g) => g.tiendas);
  const [por, setPor] = useState<"origen" | "destino">("origen");
  const [origen, setOrigen] = useState<{ code: string; nombre: string } | null>(
    null,
  );
  const porDestino = por === "destino";
  // Una sola petición: el clúster de cada tienda sale del catálogo entero
  const clusters = useQuery({
    queryKey: ["transferencia-clusters", pais],
    queryFn: async () => (await transferencia.clusters("", pais)).clusters,
    enabled: porDestino,
    staleTime: 5 * 60_000,
  });
  const colDestino: Col<TiendaCfgSt> = {
    clave: "codigo",
    id: "cluster",
    et: "Clúster de destino",
    ancho: 220,
    ayuda: "El clúster de la tienda, al que llega la transferencia",
    celda: (t) => {
      const suyo = clusterDe(clusters.data ?? [], t.codigo);
      if (suyo) return <span className="st-cluster">{suyo}</span>;
      return (
        <span className="st-cluster tenue">
          {clusters.isLoading
            ? "Buscando…"
            : clusters.isError
              ? t.codigo
              : "Sin clúster en Ripley"}
        </span>
      );
    },
  };
  const colSaleDe: Col<TiendaCfgSt> = {
    clave: "origen",
    id: "saleDe",
    et: "Sale de",
    ancho: 80,
    ayuda: "La sucursal de stock de la agenda elegida: se pone sola",
    celda: (t) =>
      t.agendaTransferencia && t.origen ? (
        <span className="st-cod">{t.origen}</span>
      ) : (
        <span className="tenue">—</span>
      ),
  };
  const columnas = (gi: number): Col<TiendaCfgSt>[] => {
    const [origen, agenda] = colsOrigen(gi);
    return porDestino
      ? [...TIENDA_FIJA, colDestino, agenda, colSaleDe]
      : [...TIENDA_FIJA, origen, agenda];
  };
  const colsOrigen = (gi: number): Col<TiendaCfgSt>[] => [
    {
      clave: "origen",
      et: "Sucursal de stock",
      ancho: 220,
      ayuda:
        "De dónde sale la transferencia. Búscala por su código o su nombre",
      celda: (t, i) => (
        <CampoSucursal
          pais={pais}
          codigo={t.origen}
          onElegir={(o) =>
            cambiar((c) => {
              const x = c.grupos[gi].tiendas[i];
              if (x.origen !== o.code) x.agendaTransferencia = "";
              x.origen = o.code;
            })
          }
        />
      ),
    },
    {
      clave: "agendaTransferencia",
      et: "Agenda de transferencia",
      ancho: 280,
      ayuda: porDestino
        ? "Opcional: las que llegan a la tienda, desde cualquier sucursal"
        : "Opcional: la agenda que llega a la tienda desde esa sucursal",
      celda: (t, i) => (
        <AgendaTransferenciaCampo
          pais={pais}
          por={por}
          origen={t.origen}
          destino={t.codigo}
          nombre={t.agendaTransferencia}
          etiqueta={`Agenda de transferencia de ${t.nombre || `la tienda ${i + 1}`}`}
          onQuitar={() =>
            cambiar((c) => (c.grupos[gi].tiendas[i].agendaTransferencia = ""))
          }
          onElegir={(a) => {
            cambiar((c) => {
              const x = c.grupos[gi].tiendas[i];
              x.agendaTransferencia = a.nombre;
              if (a.origen?.code) x.origen = a.origen.code;
            });
            onElegir(t.codigo, "transferencia", a);
          }}
        />
      ),
    },
  ];
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <span className="g12-comp-marca" aria-hidden="true" />
        <div className="g12-seccion-titulo">
          <h2>Transferencia</h2>
          <p>
            La agenda de transferencia que abastece a cada tienda, como en
            Transferencia: por la sucursal de stock de la que sale, o por el
            clúster de destino (la tienda). Es opcional: sin ella, la vista por
            transferencia sale vacía. Se cruza con la recepción por la malla de
            Lead time.
          </p>
        </div>
        <div className="g12-comp-cuentas">
          <span className="etiqueta neutra">
            {tiendas.filter((t) => t.agendaTransferencia).length} de{" "}
            {tiendas.length} con agenda
          </span>
        </div>
      </header>
      {!tiendas.length ? (
        <SinTiendas irA={irA} />
      ) : (
        <>
          <div className="g12-c-seccion">
            <div className="st-trans-barra">
              <div className="campo">
                <label>Buscar agenda por</label>
                <Segmento
                  etiqueta="Buscar agenda por"
                  valor={por}
                  onCambio={setPor}
                  opciones={[
                    { valor: "origen", texto: "Sucursal de stock" },
                    { valor: "destino", texto: "Clúster de destino" },
                  ]}
                />
              </div>
              {porDestino ? (
                <p className="st-trans-nota">
                  Se listan las agendas que llegan a cada tienda, desde
                  cualquier sucursal. Al elegir una, su sucursal se pone sola.
                </p>
              ) : (
                <>
                  <div className="campo st-trans-origen">
                    <label htmlFor="st-origen-todas">
                      La misma sucursal para todas
                    </label>
                    <CampoSucursal
                      id="st-origen-todas"
                      pais={pais}
                      codigo={origen?.code ?? ""}
                      nombre={origen?.nombre}
                      onElegir={setOrigen}
                    />
                  </div>
                  <button
                    type="button"
                    className="btn secundario"
                    disabled={!origen}
                    title="Pone esta sucursal en todas las tiendas. Las que salen de otra se quedan sin agenda, para elegirla de nuevo"
                    onClick={() =>
                      cambiar((c) =>
                        c.grupos.forEach((g) =>
                          g.tiendas.forEach((t) => {
                            if (t.origen !== origen!.code)
                              t.agendaTransferencia = "";
                            t.origen = origen!.code;
                          }),
                        ),
                      )
                    }
                  >
                    Poner en todas
                  </button>
                </>
              )}
            </div>
          </div>
          {b.grupos.map((g, gi) => (
            <div className="g12-c-seccion" key={gi}>
              <div className="g12-c-seccion-cab">
                <h4>{g.nombre || `Grupo ${gi + 1}`}</h4>
                <span>
                  {g.tiendas.filter((t) => t.agendaTransferencia).length} de{" "}
                  {n(g.tiendas.length, "tienda", "tiendas")} con agenda
                </span>
              </div>
              <TablaFilas
                filas={g.tiendas}
                columnas={columnas(gi)}
                pais={pais}
                onCampo={(i, k, v) =>
                  cambiar((c) => ((c.grupos[gi].tiendas[i][k] as string) = v))
                }
                estado={est.transferencia}
                vacio="Este grupo no tiene tiendas: añádelas en «Recepción»."
              />
            </div>
          ))}
        </>
      )}
    </div>
  );
}

/* ───────── Simulación: con qué se pide la fecha real, y dónde está cada tienda ───────── */
function SeccionSimulacion({
  b,
  pais,
  est,
  cambiar,
  irA,
}: {
  b: ConfiguracionSt;
  pais: Pais;
  est: Estados;
  cambiar: Cambiar;
  irA: (s: Seccion) => void;
}) {
  const tiendas = b.grupos.flatMap((g) => g.tiendas);
  const sim = b.simulacion ?? {
    almacen: "",
    sku: "",
    metodo: "RT",
    servicio: "ST",
    canal: "TVI",
  };
  const ctx: Record<string, string> = { ...sim, pais };
  const ponerSim = (k: keyof typeof sim, v: string) =>
    cambiar((c) => (c.simulacion = { ...sim, ...c.simulacion, [k]: v }));
  const campoSim = (
    k: keyof typeof sim,
    et: string,
    ayuda: string,
    catalogo?: Catalogo,
  ) => (
    <div className="campo" key={k}>
      <label>{et}</label>
      <CampoSugerido
        valor={sim[k] ?? ""}
        onCambio={(v) =>
          ponerSim(
            k,
            k === "almacen" || k === "sku"
              ? v.replace(/\s/g, "")
              : v.toUpperCase(),
          )
        }
        catalogo={catalogo}
        clave={k}
        contexto={ctx}
        placeholder={ayuda}
        etiqueta={et}
      />
    </div>
  );
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <span className="g12-comp-marca" aria-hidden="true" />
        <div className="g12-seccion-titulo">
          <h2>Simulación</h2>
          <p>
            La fecha real de cada tienda: el simulador de Ripley, desde el
            almacén, hasta {pais === "CL" ? "la comuna" : "el distrito"} de la
            tienda. Los campos buscan como en Simulación. Sin almacén ni SKU, el
            reporte sale sin fecha real.
          </p>
        </div>
        <div className="g12-comp-cuentas">
          <span className="etiqueta neutra">
            {tiendas.filter((t) => t.distrito).length} de {tiendas.length} con{" "}
            {pais === "CL" ? "comuna" : "distrito"}
          </span>
        </div>
      </header>
      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Con qué se simula</h4>
          <span>El mismo para todas las tiendas.</span>
        </div>
        <div className="st-conf-general">
          {campoSim(
            "almacen",
            "Almacén",
            "10095",
            CATALOGOS.simulacion!.almacen,
          )}
          {campoSim(
            "sku",
            "SKU",
            "Con stock en el almacén",
            CATALOGOS.simulacion!.sku,
          )}
          {campoSim("metodo", "Método", "RT", CATALOGOS.simulacion!.metodo)}
          {campoSim("servicio", "Servicio", "ST")}
          {campoSim("canal", "Canal", "TVI")}
        </div>
      </div>
      {!tiendas.length ? (
        <SinTiendas irA={irA} />
      ) : (
        b.grupos.map((g, gi) => (
          <div className="g12-c-seccion" key={gi}>
            <div className="g12-c-seccion-cab">
              <h4>{g.nombre || `Grupo ${gi + 1}`}</h4>
              <span>
                {pais === "CL"
                  ? "Región y comuna del simulador. Con el código de la comuna (13101) no hace falta la región."
                  : "Región, provincia y distrito del simulador. Con el código del distrito (08314) no hace falta la región."}
              </span>
            </div>
            <TablaFilas
              filas={g.tiendas}
              columnas={columnasSimulacion(pais)}
              pais={pais}
              onCampo={(i, k, v) =>
                cambiar((c) => ((c.grupos[gi].tiendas[i][k] as string) = v))
              }
              estado={est.simulacion}
              vacio="Este grupo no tiene tiendas: añádelas en «Recepción»."
            />
          </div>
        ))
      )}
    </div>
  );
}

function SinTiendas({ irA }: { irA: (s: Seccion) => void }) {
  return (
    <div className="g12-c-seccion">
      <p className="tenue">
        Todavía no hay tiendas.{" "}
        <button
          type="button"
          className="g12-enlace st-enlace"
          onClick={() => irA("recepcion")}
        >
          Añádelas en «Recepción»
        </button>
        .
      </p>
    </div>
  );
}

/* ───────── Picking RT y DT: aparte de las tiendas del ST, como en Picking ───────── */

/**
 * Cada tienda de un picking guarda el nombre de su grupo: los grupos salen de
 * ahí, en el orden en que aparecen, igual que en el reporte. `filas` es dónde
 * está cada tienda en la lista entera.
 */
function gruposDePicking(lista: TiendaPickingSt[]) {
  const grupos = new Map<string, { nombre: string; filas: number[] }>();
  lista.forEach((t, i) => {
    const g = grupos.get(t.grupo);
    if (g) g.filas.push(i);
    else grupos.set(t.grupo, { nombre: t.grupo, filas: [i] });
  });
  return [...grupos.values()];
}

/** El nombre de un grupo de picking. Uno vacío o repetido no se aplica: juntaría dos grupos al escribir */
function NombreGrupoPicking({
  nombre,
  numero,
  otros,
  onCambio,
}: {
  nombre: string;
  numero: number;
  otros: string[];
  onCambio: (v: string) => void;
}) {
  // Lo que se escribe, y a qué nombre corresponde: si el grupo cambia de sitio, no vale
  const [borrador, setBorrador] = useState<{
    texto: string;
    de: string;
  } | null>(null);
  const texto = borrador?.de === nombre ? borrador.texto : null;
  const repetido = (v: string) =>
    otros.some((o) => plano(o || "Sin grupo") === plano(v));
  const mal = texto !== null && repetido(texto);
  return (
    <>
      <input
        className="st-grupo-nombre"
        value={texto ?? nombre}
        placeholder="Sin grupo"
        maxLength={80}
        aria-label={`Nombre del grupo ${numero}`}
        aria-invalid={mal || undefined}
        onChange={(e) => {
          const v = e.target.value;
          const vale = !!v.trim() && !repetido(v);
          setBorrador({ texto: v, de: vale ? v.trim() : nombre });
          if (vale) onCambio(v.trim());
        }}
        onBlur={() => setBorrador(null)}
      />
      {mal && (
        <span className="st-grupo-mal" role="status">
          Ya hay un grupo con ese nombre
        </span>
      )}
    </>
  );
}

function SeccionPicking({
  tabla,
  b,
  pais,
  est,
  cambiar,
  onElegir,
}: {
  tabla: TablaPickingSt;
  b: ConfiguracionSt;
  pais: Pais;
  est: Estados;
  cambiar: Cambiar;
  onElegir: Elegir;
}) {
  const lista = b[tabla] ?? [];
  const nombre = NOMBRE_PICKING[tabla];
  const servicio = tabla === "pickingRt" ? "RT" : "DT";
  const preguntar = usePreguntar();
  const grupos = gruposDePicking(lista);
  const llena = lista.length >= 100;
  /** Los grupos en otro orden: la lista se rehace con las tiendas de cada uno seguidas */
  const moverGrupo = (gi: number, d: number) =>
    cambiar((c) => {
      const orden = gruposDePicking(c[tabla]);
      intercambiar(orden, gi, d);
      c[tabla] = orden.flatMap((g) => g.filas.map((i) => c[tabla][i]));
    });
  const quitarGrupo = async (g: (typeof grupos)[number]) => {
    if (
      g.filas.some((i) => lista[i].codigo) &&
      !(await preguntar(
        `Quitar el grupo ${g.nombre || "Sin grupo"}`,
        [
          `Sale con ${g.filas.length === 1 ? "su tienda" : `sus ${g.filas.length} tiendas`}, solo de ${nombre}. No se guarda hasta que pulses «Guardar».`,
        ],
        { si: "Quitar", no: "Dejarlo", peligro: true },
      ))
    )
      return;
    cambiar((c) => (c[tabla] = c[tabla].filter((t) => t.grupo !== g.nombre)));
  };
  const anadirGrupo = () =>
    cambiar((c) => {
      const usados = new Set(c[tabla].map((t) => plano(t.grupo)));
      let k = gruposDePicking(c[tabla]).length + 1;
      while (usados.has(plano(`Grupo ${k}`))) k++;
      c[tabla].push({
        grupo: `Grupo ${k}`,
        codigo: "",
        nombre: "",
        agenda: "",
      });
    });
  const columnas = (filas: number[]): Col<TiendaPickingSt>[] => [
    {
      clave: "codigo",
      et: "Almacén",
      req: true,
      ancho: 230,
      ayuda: "Búscalo por su código o su nombre, como en Picking",
      celda: (t, i) => (
        <CampoAlmacen
          pais={pais}
          codigo={t.codigo}
          nombre={t.nombre}
          onElegir={(o) =>
            cambiar((c) => {
              const x = c[tabla][filas[i]];
              if (x.codigo !== o.code) x.agenda = "";
              x.codigo = o.code;
              if (!x.nombre) x.nombre = o.nombre;
            })
          }
        />
      ),
    },
    {
      clave: "nombre",
      et: "Nombre",
      req: true,
      ancho: 170,
      ayuda: "Cómo se llama en el reporte",
    },
    {
      clave: "agenda",
      et: `Tipo de servicio ${servicio}`,
      req: true,
      ancho: 240,
      ayuda: `Las agendas ${servicio} del almacén, como en Picking`,
      celda: (t, i) => (
        <AgendaPickingCampo
          pais={pais}
          almacen={t.codigo}
          nombre={t.agenda}
          solo={servicio}
          etiqueta={`Agenda ${servicio} de ${t.nombre || `la tienda ${i + 1}`}`}
          onElegir={(a) => {
            cambiar((c) => (c[tabla][filas[i]].agenda = a.nombre));
            onElegir(t.codigo, tabla, a);
          }}
        />
      ),
    },
    // Con un solo grupo no hay a dónde pasarla
    ...(grupos.length > 1
      ? [
          {
            clave: "grupo" as const,
            et: "Grupo",
            ancho: 150,
            ayuda: "Pasa la tienda a otro grupo",
            celda: (t: TiendaPickingSt, i: number) => (
              <Desplegable
                valor={t.grupo}
                opciones={grupos.map((g) => ({
                  valor: g.nombre,
                  texto: g.nombre || "Sin grupo",
                }))}
                etiqueta={`Grupo de ${t.nombre || `la tienda ${i + 1}`}`}
                onCambio={(v) => cambiar((c) => (c[tabla][filas[i]].grupo = v))}
              />
            ),
          },
        ]
      : []),
  ];
  const tiendasSt = b.grupos.flatMap((g) =>
    g.tiendas.map((t) => ({ grupo: g.nombre, t })),
  );
  const faltan = tiendasSt.filter(
    ({ t }) => t.codigo && !lista.some((x) => x.codigo === t.codigo),
  );
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <span className="g12-comp-marca" aria-hidden="true" />
        <div className="g12-seccion-titulo">
          <h2>{nombre}</h2>
          <p>
            La capacidad de picking de{" "}
            {tabla === "pickingRt" ? "retiro en tienda (RT)" : "despacho (DT)"}{" "}
            de cada tienda, de hoy en adelante. Tiene sus propios grupos y
            tiendas, aparte de los del ST y de los de{" "}
            {NOMBRE_PICKING[tabla === "pickingRt" ? "pickingDt" : "pickingRt"]}.
            El almacén y su agenda se eligen como en Picking, y la agenda
            elegida de la lista guarda sus ids.
          </p>
        </div>
        <div className="g12-comp-cuentas">
          <span className="etiqueta neutra">
            {n(grupos.length, "grupo", "grupos")}
          </span>
          <span className="etiqueta neutra">
            {n(lista.length, "tienda", "tiendas")}
          </span>
        </div>
      </header>
      {grupos.map((g, gi) => (
        <div className="g12-c-seccion" key={gi}>
          <div className="g12-c-seccion-cab st-grupo-cab">
            <span className="st-indice-n" aria-hidden="true">
              {gi + 1}
            </span>
            <NombreGrupoPicking
              nombre={g.nombre}
              numero={gi + 1}
              otros={grupos.filter((x) => x !== g).map((x) => x.nombre)}
              onCambio={(v) =>
                cambiar((c) => {
                  for (const i of g.filas) c[tabla][i].grupo = v;
                })
              }
            />
            <span className="espacio" />
            <button
              type="button"
              className="btn icono fantasma chico"
              disabled={gi === 0}
              aria-label="Subir el grupo"
              style={{ transform: "rotate(180deg)" }}
              onClick={() => moverGrupo(gi, -1)}
            >
              <Icono nombre="abajo" />
            </button>
            <button
              type="button"
              className="btn icono fantasma chico"
              disabled={gi === grupos.length - 1}
              aria-label="Bajar el grupo"
              onClick={() => moverGrupo(gi, 1)}
            >
              <Icono nombre="abajo" />
            </button>
            <button
              type="button"
              className="btn fantasma chico quitar"
              onClick={() => quitarGrupo(g)}
            >
              <Icono nombre="quitar" />
              Quitar grupo
            </button>
          </div>
          <TablaFilas
            filas={g.filas.map((i) => lista[i])}
            columnas={columnas(g.filas)}
            pais={pais}
            onCampo={(i, k, v) => cambiar((c) => (c[tabla][g.filas[i]][k] = v))}
            estado={est.picking(tabla)}
            mover={(i, d) =>
              cambiar((c) => {
                const [x, y] = [g.filas[i], g.filas[i + d]];
                [c[tabla][x], c[tabla][y]] = [c[tabla][y], c[tabla][x]];
              })
            }
            quitar={(i) => cambiar((c) => c[tabla].splice(g.filas[i], 1))}
            vacio="Sin tiendas: añade la primera."
          />
          <button
            type="button"
            className="btn fantasma chico g12-anadir"
            disabled={llena}
            onClick={() =>
              cambiar((c) =>
                c[tabla].splice(g.filas[g.filas.length - 1] + 1, 0, {
                  grupo: g.nombre,
                  codigo: "",
                  nombre: "",
                  agenda: "",
                }),
              )
            }
          >
            + Añadir tienda
          </button>
        </div>
      ))}
      <div className="st-picking-acciones">
        <button
          type="button"
          className="btn secundario"
          disabled={llena || grupos.length >= 20}
          onClick={anadirGrupo}
        >
          <Icono nombre="mas" />
          Añadir grupo
        </button>
        {faltan.length > 0 && (
          <button
            type="button"
            className="btn fantasma"
            disabled={llena}
            title="Añade las tiendas del ST que todavía no están, con su grupo. La agenda la eliges tú."
            onClick={() =>
              cambiar((c) =>
                c[tabla].push(
                  ...faltan
                    .slice(0, 100 - lista.length)
                    .map(({ grupo, t }) => ({
                      grupo,
                      codigo: t.codigo,
                      nombre: t.nombre,
                      agenda: "",
                    })),
                ),
              )
            }
          >
            Traer las tiendas del ST ({faltan.length})
          </button>
        )}
      </div>
    </div>
  );
}

/* ───────── Los inventarios y feriados ───────── */
function Bloqueos({
  b,
  tiendas,
  onCambio,
}: {
  b: BloqueoSt[];
  tiendas: TiendaCfgSt[];
  onCambio: (b: BloqueoSt[]) => void;
}) {
  const notificar = useNotificar();
  const [nuevo, setNuevo] = useState<BloqueoSt>({
    codigo: "",
    tipo: "inventario",
    desde: aIso(hoy()),
    hasta: aIso(hoy()),
    nota: "",
  });
  const nombre = (codigo: string) =>
    tiendas.find((t) => t.codigo === codigo)?.nombre ?? "";
  const ordenados = b
    .map((x, i) => ({ x, i }))
    .sort(
      (p, q) =>
        p.x.desde.localeCompare(q.x.desde) ||
        p.x.codigo.localeCompare(q.x.codigo),
    );
  const agregar = () => {
    if (!nuevo.codigo) return notificar("Elige la tienda", "", "alerta");
    if (nuevo.hasta < nuevo.desde)
      return notificar(
        "Termina antes de empezar",
        "Revisa las fechas.",
        "alerta",
      );
    onCambio([...b, { ...nuevo, nota: nuevo.nota?.trim() || null }]);
    setNuevo((x) => ({ ...x, nota: "" }));
  };
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <div className="g12-seccion-titulo">
          <h2>Inventarios y feriados</h2>
          <p>
            Los días que una tienda no recepciona. Si la recepción de Lead time
            cae en uno, se corre al siguiente día que la tienda recepciona
            (primero los inventarios y después los feriados), y el despacho con
            ella.
          </p>
        </div>
        <div className="g12-comp-cuentas">
          <span className="etiqueta neutra">{b.length} bloqueos</span>
        </div>
      </header>
      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Añadir</h4>
        </div>
        <div className="st-bloqueo-nuevo">
          <Desplegable
            valor={nuevo.codigo || null}
            vacio="Tienda"
            opciones={tiendas
              .filter((t) => t.codigo)
              .map((t) => ({
                valor: t.codigo,
                cod: t.codigo,
                texto: t.nombre,
              }))}
            onCambio={(v) => setNuevo((x) => ({ ...x, codigo: v }))}
            ancho={230}
          />
          <Segmento
            etiqueta="Tipo"
            valor={nuevo.tipo}
            onCambio={(v) => setNuevo((x) => ({ ...x, tipo: v }))}
            opciones={[
              { valor: "inventario", texto: "Inventario" },
              { valor: "feriado", texto: "Feriado" },
            ]}
          />
          <SelectorFecha
            valor={nuevo.desde}
            onCambio={(v) =>
              setNuevo((x) => ({
                ...x,
                desde: v,
                hasta: x.hasta < v ? v : x.hasta,
              }))
            }
          />
          <SelectorFecha
            valor={nuevo.hasta}
            onCambio={(v) => setNuevo((x) => ({ ...x, hasta: v }))}
          />
          <div className="control" style={{ width: 200 }}>
            <input
              value={nuevo.nota ?? ""}
              placeholder="Nota (opcional)"
              maxLength={120}
              onChange={(e) =>
                setNuevo((x) => ({ ...x, nota: e.target.value }))
              }
            />
          </div>
          <button type="button" className="btn secundario" onClick={agregar}>
            <Icono nombre="mas" />
            Agregar
          </button>
        </div>
      </div>
      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Bloqueos</h4>
          <span>{b.length ? "Ordenados por fecha." : "Ninguno todavía."}</span>
        </div>
        {b.length > 0 && (
          <div className="g12-desliza">
            <table className="g12-editor">
              <thead>
                <tr>
                  <th>Tienda</th>
                  <th>Tipo</th>
                  <th>Desde</th>
                  <th>Hasta</th>
                  <th>Nota</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {ordenados.map(({ x, i }) => (
                  <tr key={i}>
                    <td>
                      <span className="st-cod">{x.codigo}</span>{" "}
                      {nombre(x.codigo)}
                    </td>
                    <td>
                      <span className={`st-ajuste ${x.tipo}`}>
                        {x.tipo === "inventario" ? "Inventario" : "Feriado"}
                      </span>
                    </td>
                    <td>{ddmm(x.desde)}</td>
                    <td>{ddmm(x.hasta)}</td>
                    <td className="tenue">{x.nota || "—"}</td>
                    <td className="acciones">
                      <button
                        type="button"
                        className="btn icono fantasma chico quitar"
                        aria-label="Quitar"
                        onClick={() => onCambio(b.filter((_, k) => k !== i))}
                      >
                        <Icono nombre="cerrar" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
