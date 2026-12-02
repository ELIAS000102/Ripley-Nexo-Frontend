"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Desplegable, Segmento, SelectorFecha } from "@/componentes/controles";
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
  type Sugerida,
} from "@/componentes/atajos/campos";
import { ApiError } from "@/lib/api/cliente";
import {
  reporteSt,
  type BloqueoSt,
  type ConfiguracionSt,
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

/*
 * La configuración del Reporte ST, con el diseño de la del G12: un índice a la
 * izquierda (General, Ids de Ripley; Recepción, Transferencia y Simulación de
 * las tiendas del ST; Picking RT y DT, cada uno con sus tiendas; Inventarios y
 * feriados) y la parte elegida a la derecha. Se edita en un borrador y se
 * guarda entera; si otra persona guardó después, se pregunta antes de pisarla.
 *
 * Los campos buscan en Ripley igual que los de los Atajos: oficina, agendas de
 * recepción, transferencia y picking, región y distrito. Una agenda elegida de
 * la lista guarda sus ids al guardar, y la actualización ya no la busca.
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
  recepcionDesde: null,
});
const SEMANAS = Array.from({ length: 8 }, (_, i) => ({
  valor: String(i + 1),
  texto: `${i + 1} ${i ? "semanas" : "semana"}`,
}));
const NOMBRE_PICKING: Record<TablaPickingSt, string> = {
  pickingRt: "Picking RT",
  pickingDt: "Picking DT",
};

/* ───────── Lo que sugiere cada campo, como en los Atajos ───────── */

type Lista = Record<string, unknown>[];
const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const agendasDe = (ruta: string, servicio?: string): Catalogo => ({
  depende: "codigo",
  cargar: async (c) =>
    (await pedir<Lista>(ruta, { officeCode: c.codigo, pais: c.pais }))
      .filter((a) => !servicio || s(a.typeOfService).toUpperCase() === servicio)
      // La de servicio ST primero: en Ripley la ST y la SE se llaman igual
      .sort(
        (a, b) =>
          Number(s(b.typeOfService) === "ST") -
          Number(s(a.typeOfService) === "ST"),
      )
      .map((a) => ({
        valor: s(a.nombre),
        texto: s(a.typeOfService),
        datos: a,
      })),
});
const OFICINAS: Catalogo = {
  busca: true,
  cargar: async (c) =>
    (
      (
        await pedir<{ oficinas?: Lista }>("/agendas/recepcion/oficinas", {
          q: c.codigo,
          pais: c.pais,
        })
      ).oficinas ?? []
    ).map((o) => ({ valor: s(o.code), texto: s(o.nombre) })),
};
const CATALOGO_TIENDA: Partial<Record<keyof TiendaCfgSt, Catalogo>> = {
  codigo: OFICINAS,
  agendaRecepcion: agendasDe("/agendas/recepcion/agendas"),
  origen: {
    busca: true,
    cargar: async (c) =>
      (
        (
          await pedir<{ almacenes?: Lista }>(
            "/configuracion/transferencia-sucursales/buscar",
            { q: c.origen, pais: c.pais },
          )
        ).almacenes ?? []
      ).map((a) => ({ valor: s(a.code), texto: s(a.nombre) })),
  },
  agendaTransferencia: {
    depende: "origen",
    cargar: async (c) =>
      c.codigo
        ? (
            await pedir<Lista>("/agendas/transferencia/agendas", {
              origen: c.origen,
              destino: c.codigo,
              pais: c.pais,
            })
          ).map((a) => ({
            valor: s(a.nombre),
            texto: [
              s((a.origen as { code?: string } | null)?.code),
              s((a.destino as { nombre?: string } | null)?.nombre),
            ]
              .filter(Boolean)
              .join(" → "),
            datos: a,
          }))
        : [],
  },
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
const AGENDA_PICKING: Record<TablaPickingSt, Catalogo> = {
  pickingRt: agendasDe("/agendas/picking/agendas", "RT"),
  pickingDt: agendasDe("/agendas/picking/agendas", "DT"),
};

/* ───────── Las columnas de cada parte ───────── */

interface Col<T> {
  clave: keyof T & string;
  et: string;
  req?: boolean;
  ancho: number;
  ayuda?: string;
  catalogo?: Catalogo;
  /** Solo se enseña: la tienda se define en «Recepción» */
  fija?: boolean;
  /** Solo cifras (códigos) */
  cifras?: boolean;
  /** La agenda que llena el campo, para guardar sus ids al elegirla de la lista */
  tabla?: TablaSt;
}
const C = CATALOGO_TIENDA;
const TIENDA_FIJA: Col<TiendaCfgSt>[] = [
  { clave: "codigo", et: "Código", ancho: 80, fija: true },
  { clave: "nombre", et: "Tienda", ancho: 170, fija: true },
];
const COL_RECEPCION: Col<TiendaCfgSt>[] = [
  {
    clave: "codigo",
    et: "Código",
    req: true,
    ancho: 100,
    ayuda: "La oficina de la tienda en Ripley",
    catalogo: C.codigo,
    cifras: true,
  },
  { clave: "nombre", et: "Nombre", req: true, ancho: 190 },
  {
    clave: "agendaRecepcion",
    et: "Agenda de recepción ST",
    req: true,
    ancho: 240,
    ayuda: "La agenda de recepción de la tienda",
    catalogo: C.agendaRecepcion,
    tabla: "recepcion",
  },
];
const COL_TRANSFERENCIA: Col<TiendaCfgSt>[] = [
  ...TIENDA_FIJA,
  {
    clave: "origen",
    et: "Origen",
    ancho: 110,
    ayuda: "La sucursal de stock de la que sale la transferencia",
    catalogo: C.origen,
    cifras: true,
  },
  {
    clave: "agendaTransferencia",
    et: "Agenda de transferencia",
    ancho: 260,
    ayuda: "Opcional: la agenda de transferencia del origen a la tienda",
    catalogo: C.agendaTransferencia,
    tabla: "transferencia",
  },
];
const COL_SIMULACION: Col<TiendaCfgSt>[] = [
  ...TIENDA_FIJA,
  {
    clave: "region",
    et: "Región",
    ancho: 170,
    ayuda: "Con el código del distrito no hace falta",
    catalogo: C.region,
  },
  {
    clave: "provincia",
    et: "Provincia",
    ancho: 150,
    ayuda: "Solo si hay dos distritos con el mismo nombre",
    catalogo: C.provincia,
  },
  {
    clave: "distrito",
    et: "Distrito",
    ancho: 170,
    ayuda: "Su nombre, o su código (08314)",
    catalogo: C.distrito,
  },
];

type Seccion =
  | "general"
  | "ids"
  | "recepcion"
  | "transferencia"
  | "simulacion"
  | TablaPickingSt
  | "bloqueos";
type Cambiar = (fn: (c: ConfiguracionSt) => void) => void;
type Elegir = (codigo: string, tabla: TablaSt, o: Sugerida) => void;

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

  const elegir = (codigo: string, tabla: TablaSt, o: Sugerida) => {
    const a = o.datos;
    if (!a?.scheduleId || !codigo) return;
    setElegidos((m) =>
      new Map(m).set(`${codigo}|${tabla}`, {
        codigo,
        tabla,
        ids: {
          scheduleId: s(a.scheduleId),
          capacityId: a.capacityId ? s(a.capacityId) : null,
          nombre: s(a.nombre),
          servicio: a.typeOfService ? s(a.typeOfService) : null,
          ...(tabla === "transferencia"
            ? {
                origen: (a.origen as never) ?? null,
                destino: (a.destino as never) ?? null,
              }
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
        <Indice seccion={seccion} onElegir={setSeccion} b={b} l={l} />
        <div className="g12-config-contenido" key={seccion}>
          {seccion === "general" && <General b={b} l={l} cambiar={cambiar} />}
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
            <SeccionPicking tabla={seccion} {...parte} onElegir={elegir} />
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
const deRecepcion = (c: ConfiguracionSt) =>
  c.grupos.map((g) => [
    g.nombre,
    g.recepcionDesde,
    g.tiendas.map((t) => [
      t.codigo,
      t.nombre,
      t.agendaRecepcion,
      t.recepcionDesde,
    ]),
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
}: {
  seccion: Seccion;
  onElegir: (s: Seccion) => void;
  b: ConfiguracionSt;
  l: LecturaConfigSt;
}) {
  const g0 = l.configuracion;
  const grupoLt = l.gruposLeadtime.find(
    (g) => g.id === b.grupoLeadtimeId,
  )?.nombre;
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
            grupoLt
              ? `${grupoLt} · ${b.semanas} sem.`
              : "Sin grupo de Lead time"
          }
          sucio={distinto(
            [b.grupoLeadtimeId, b.semanas],
            [g0.grupoLeadtimeId, g0.semanas],
          )}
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
              ? `Almacén ${b.simulacion.almacen} · ${conDistrito} de ${tiendas.length} con distrito`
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

/* ───────── General: Lead time y semanas ───────── */
function General({
  b,
  l,
  cambiar,
}: {
  b: ConfiguracionSt;
  l: LecturaConfigSt;
  cambiar: Cambiar;
}) {
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <div className="g12-seccion-titulo">
          <h2>General</h2>
          <p>
            La malla y la fecha teórica salen del grupo de Lead time. Todas las
            capacidades se piden de hoy en adelante.
          </p>
        </div>
      </header>
      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Lead time</h4>
          <span>
            Las matrices con las que se une la transferencia a la recepción, y
            las semanas que enseña el reporte.
          </span>
        </div>
        <div className="st-conf-general">
          <div className="campo">
            <label htmlFor="st-lt">Grupo de Lead time</label>
            <Desplegable
              id="st-lt"
              valor={b.grupoLeadtimeId}
              vacio={
                l.gruposLeadtime.length
                  ? "Elige el grupo de matrices"
                  : "No hay grupos de matrices en Lead time"
              }
              opciones={l.gruposLeadtime.map((g) => ({
                valor: g.id,
                texto: g.nombre,
              }))}
              onCambio={(v) => cambiar((c) => (c.grupoLeadtimeId = v))}
            />
          </div>
          <div className="campo">
            <label htmlFor="st-semanas">Semanas del reporte</label>
            <Desplegable
              id="st-semanas"
              valor={String(b.semanas)}
              opciones={SEMANAS}
              onCambio={(v) => cambiar((c) => (c.semanas = Number(v)))}
            />
          </div>
        </div>
      </div>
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
  onElegir,
  estado,
  extra,
  mover,
  quitar,
  vacio,
}: {
  filas: T[];
  columnas: Col<T>[];
  pais: Pais;
  onCampo: (i: number, clave: keyof T & string, v: string) => void;
  onElegir?: (i: number, col: Col<T>, o: Sugerida) => void;
  estado?: (f: T) => EstadoId;
  extra?: { et: string; ayuda?: string; celda: (f: T, i: number) => ReactNode };
  mover?: (i: number, d: number) => void;
  quitar?: (i: number) => void;
  vacio: string;
}) {
  const total =
    columnas.length + 1 + (extra ? 1 : 0) + (estado ? 1 : 0) + (quitar ? 1 : 0);
  return (
    <div className="g12-desliza st-desliza">
      <table className="g12-editor g12-items st-tiendas-tabla">
        <thead>
          <tr>
            <th className="nu">#</th>
            {columnas.map((c) => (
              <th
                key={c.clave}
                className={c.req ? "req" : ""}
                title={c.ayuda}
                style={{ minWidth: c.ancho }}
              >
                {c.et}
              </th>
            ))}
            {extra && <th title={extra.ayuda}>{extra.et}</th>}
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
                    <td key={c.clave} className="st-fija">
                      {c.clave === "codigo" ? (
                        <span className="st-cod">{fila[c.clave] || "—"}</span>
                      ) : (
                        fila[c.clave] || (
                          <span className="tenue">Sin nombre</span>
                        )
                      )}
                    </td>
                  ) : (
                    <td key={c.clave}>
                      <CampoSugerido
                        valor={String(fila[c.clave] ?? "")}
                        onCambio={(v) =>
                          onCampo(
                            i,
                            c.clave,
                            c.cifras ? v.replace(/\D/g, "") : v,
                          )
                        }
                        catalogo={c.catalogo}
                        clave={c.clave}
                        contexto={ctx}
                        etiqueta={`${c.et} de ${fila.nombre || `la fila ${i + 1}`}`}
                        placeholder={c.req ? "" : "Opcional"}
                        onElegir={
                          onElegir ? (o) => onElegir(i, c, o) : undefined
                        }
                      />
                    </td>
                  ),
                )}
                {extra && <td>{extra.celda(f, i)}</td>}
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
const desde = (v: string) =>
  v === "" ? null : Math.max(0, Math.min(30, Number(v) || 0));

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
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <span className="g12-comp-marca" aria-hidden="true" />
        <div className="g12-seccion-titulo">
          <h2>Recepción ST</h2>
          <p>
            Las tiendas del reporte, por grupo, con su agenda de recepción. Aquí
            se crean y se quitan las tiendas: su transferencia y su simulación
            van en sus partes. Escribe o busca como en los Atajos; la agenda que
            eliges de la lista guarda sus ids.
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
            <label
              className="st-desde"
              title="La vista resumida enseña su recepción desde este día"
            >
              Recepción desde hoy +
              <input
                className="g12-input mini"
                type="number"
                min={0}
                max={30}
                value={g.recepcionDesde ?? 1}
                onChange={(e) =>
                  cambiar(
                    (c) =>
                      (c.grupos[gi].recepcionDesde =
                        desde(e.target.value) ?? 0),
                  )
                }
              />
            </label>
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
            columnas={COL_RECEPCION}
            pais={pais}
            onCampo={(i, k, v) =>
              cambiar((c) => ((c.grupos[gi].tiendas[i][k] as string) = v))
            }
            onElegir={(i, col, o) => {
              const t = g.tiendas[i];
              if (col.tabla) onElegir(t.codigo, col.tabla, o);
              else if (col.clave === "codigo" && !t.nombre && o.texto)
                cambiar((c) => (c.grupos[gi].tiendas[i].nombre = o.texto!));
            }}
            estado={est.recepcion}
            extra={{
              et: "Desde",
              ayuda: "Recepción desde hoy + días. Vacío: el del grupo",
              celda: (t, i) => (
                <input
                  className="g12-input mini"
                  type="number"
                  min={0}
                  max={30}
                  placeholder={`+${g.recepcionDesde ?? 1}`}
                  title="Vacío: el del grupo"
                  aria-label="Recepción desde"
                  value={t.recepcionDesde ?? ""}
                  onChange={(e) =>
                    cambiar(
                      (c) =>
                        (c.grupos[gi].tiendas[i].recepcionDesde = desde(
                          e.target.value,
                        )),
                    )
                  }
                />
              ),
            }}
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
              recepcionDesde: 2,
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

/* ───────── Transferencia: de dónde sale y su agenda, por tienda ───────── */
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
  const [origen, setOrigen] = useState("10095");
  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <span className="g12-comp-marca" aria-hidden="true" />
        <div className="g12-seccion-titulo">
          <h2>Transferencia</h2>
          <p>
            La agenda de transferencia que abastece a cada tienda, desde la
            sucursal de stock de origen. Es opcional: sin ella, la vista por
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
            <div className="g12-c-seccion-cab">
              <h4>El mismo origen para todas</h4>
              <span>
                Pone este origen en todas las tiendas. Las agendas que ya tienen
                se quedan.
              </span>
            </div>
            <div className="st-bloqueo-nuevo">
              <div className="control" style={{ width: 140 }}>
                <input
                  value={origen}
                  inputMode="numeric"
                  aria-label="Origen para todas"
                  onChange={(e) => setOrigen(e.target.value.replace(/\D/g, ""))}
                />
              </div>
              <button
                type="button"
                className="btn secundario"
                disabled={!/^\d{3,6}$/.test(origen)}
                onClick={() =>
                  cambiar((c) =>
                    c.grupos.forEach((g) =>
                      g.tiendas.forEach((t) => (t.origen = origen)),
                    ),
                  )
                }
              >
                Poner en todas
              </button>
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
                columnas={COL_TRANSFERENCIA}
                pais={pais}
                onCampo={(i, k, v) =>
                  cambiar((c) => ((c.grupos[gi].tiendas[i][k] as string) = v))
                }
                onElegir={(i, col, o) =>
                  col.tabla && onElegir(g.tiendas[i].codigo, col.tabla, o)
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
            almacén, hasta el distrito de la tienda. Sin almacén ni SKU, el
            reporte sale sin fecha real.
          </p>
        </div>
        <div className="g12-comp-cuentas">
          <span className="etiqueta neutra">
            {tiendas.filter((t) => t.distrito).length} de {tiendas.length} con
            distrito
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
                Región, provincia y distrito del simulador. Con el código del
                distrito (08314) no hace falta la región.
              </span>
            </div>
            <TablaFilas
              filas={g.tiendas}
              columnas={COL_SIMULACION}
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

/* ───────── Picking RT y DT: aparte de las tiendas del ST, con sus propias tiendas ───────── */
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
  const servicio =
    tabla === "pickingRt" ? "retiro en tienda (RT)" : "despacho (DT)";
  // Los grupos que se sugieren: los del ST y los que ya usa este picking
  const nombresGrupos = [
    ...new Set(
      [...b.grupos.map((g) => g.nombre), ...lista.map((t) => t.grupo)].filter(
        Boolean,
      ),
    ),
  ];
  const columnas: Col<TiendaPickingSt>[] = [
    {
      clave: "grupo",
      et: "Grupo",
      ancho: 170,
      ayuda: "Las tiendas del mismo grupo van juntas y con su total",
      catalogo: {
        cargar: async () => nombresGrupos.map((g) => ({ valor: g })),
      },
    },
    {
      clave: "codigo",
      et: "Código",
      req: true,
      ancho: 100,
      ayuda: "El almacén de la tienda en Ripley",
      catalogo: OFICINAS,
      cifras: true,
    },
    { clave: "nombre", et: "Nombre", req: true, ancho: 190 },
    {
      clave: "agenda",
      et: `Agenda ${tabla === "pickingRt" ? "RT" : "DT"}`,
      req: true,
      ancho: 240,
      ayuda: "Suele llamarse como la tienda",
      catalogo: AGENDA_PICKING[tabla],
      tabla,
    },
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
            La capacidad de picking de {servicio} de cada tienda, de hoy en
            adelante. Va aparte de las tiendas del ST: puede llevar otras
            tiendas y otros grupos. Sin tiendas, la pestaña{" "}
            {tabla === "pickingRt" ? "RT" : "DT"} sale vacía.
          </p>
        </div>
        <div className="g12-comp-cuentas">
          <span className="etiqueta neutra">
            {n(lista.length, "tienda", "tiendas")}
          </span>
        </div>
      </header>
      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Tiendas</h4>
          <span>
            Escribe o busca la agenda como en los Atajos; la que eliges de la
            lista guarda sus ids.
          </span>
        </div>
        <TablaFilas
          filas={lista}
          columnas={columnas}
          pais={pais}
          onCampo={(i, k, v) => cambiar((c) => (c[tabla][i][k] = v))}
          onElegir={(i, col, o) => {
            const t = lista[i];
            if (col.tabla) onElegir(t.codigo, col.tabla, o);
            else if (col.clave === "codigo" && !t.nombre && o.texto)
              cambiar((c) => (c[tabla][i].nombre = o.texto!));
          }}
          estado={est.picking(tabla)}
          mover={(i, d) => cambiar((c) => intercambiar(c[tabla], i, d))}
          quitar={(i) => cambiar((c) => c[tabla].splice(i, 1))}
          vacio="Sin tiendas: añádelas o trae las del ST."
        />
        <div className="st-picking-acciones">
          <button
            type="button"
            className="btn fantasma chico g12-anadir"
            disabled={lista.length >= 100}
            onClick={() =>
              cambiar((c) =>
                c[tabla].push({
                  grupo: c[tabla].at(-1)?.grupo ?? b.grupos[0]?.nombre ?? "",
                  codigo: "",
                  nombre: "",
                  agenda: "",
                }),
              )
            }
          >
            + Añadir tienda
          </button>
          {faltan.length > 0 && (
            <button
              type="button"
              className="btn fantasma chico"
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
