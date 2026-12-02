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
  type GrupoCfgSt,
  type IdsDeTiendaSt,
  type IdsElegidosSt,
  type LecturaConfigSt,
  type TablaSt,
  type TiendaCfgSt,
} from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { aIso, fechaHora, hoy, nf } from "@/lib/formato";
import { ddmm } from "./vistas";

/*
 * La configuración del Reporte ST, con el diseño de la del G12: un índice a la
 * izquierda (General, Ids de Ripley, cada grupo de tiendas, Inventarios y
 * feriados) y la sección elegida a la derecha. Se edita en un borrador y se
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
  agendaRt: "",
  agendaDt: "",
  region: "",
  provincia: "",
  distrito: "",
  recepcionDesde: null,
});
const SEMANAS = Array.from({ length: 8 }, (_, i) => ({
  valor: String(i + 1),
  texto: `${i + 1} ${i ? "semanas" : "semana"}`,
}));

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
const CATALOGO_TIENDA: Partial<Record<keyof TiendaCfgSt, Catalogo>> = {
  codigo: {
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
  },
  agendaRecepcion: agendasDe("/agendas/recepcion/agendas"),
  agendaRt: agendasDe("/agendas/picking/agendas", "RT"),
  agendaDt: agendasDe("/agendas/picking/agendas", "DT"),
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

/** Qué agenda de la tienda llena cada campo, para guardar sus ids al elegirla */
const TABLA_DE: Partial<Record<keyof TiendaCfgSt, TablaSt>> = {
  agendaRecepcion: "recepcion",
  agendaTransferencia: "transferencia",
  agendaRt: "pickingRt",
  agendaDt: "pickingDt",
};

interface Columna {
  clave: keyof TiendaCfgSt;
  et: string;
  req?: boolean;
  ancho: number;
  ayuda?: string;
}
const COLUMNAS: Columna[] = [
  {
    clave: "codigo",
    et: "Código",
    req: true,
    ancho: 100,
    ayuda: "La oficina de la tienda en Ripley",
  },
  { clave: "nombre", et: "Nombre", req: true, ancho: 170 },
  {
    clave: "agendaRecepcion",
    et: "Recepción ST",
    req: true,
    ancho: 200,
    ayuda: "La agenda de recepción de la tienda",
  },
  {
    clave: "agendaRt",
    et: "Picking RT",
    ancho: 180,
    ayuda: "Opcional: su agenda de picking de retiro en tienda",
  },
  {
    clave: "agendaDt",
    et: "Picking DT",
    ancho: 180,
    ayuda: "Opcional: su agenda de picking de despacho",
  },
  {
    clave: "origen",
    et: "Origen",
    ancho: 100,
    ayuda: "La sucursal de stock de la que sale la transferencia",
  },
  {
    clave: "agendaTransferencia",
    et: "Transferencia",
    ancho: 200,
    ayuda: "Opcional: la agenda de transferencia del origen a la tienda",
  },
  {
    clave: "region",
    et: "Región",
    ancho: 150,
    ayuda: "Para el simulador. Con el código del distrito no hace falta",
  },
  { clave: "provincia", et: "Provincia", ancho: 130 },
  {
    clave: "distrito",
    et: "Distrito",
    ancho: 150,
    ayuda: "Su nombre, o su código (08314)",
  },
];

type Seccion = "general" | "ids" | "bloqueos" | `g${number}`;
type Cambiar = (fn: (c: ConfiguracionSt) => void) => void;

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
  const [seccion, setSeccion] = useState<Seccion>(
    l.configuracion.grupos.length ? "g0" : "general",
  );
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
      setSeccion(r.configuracion.grupos.length ? "g0" : "general");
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

  const gi = seccion.startsWith("g") ? Number(seccion.slice(1)) : -1;
  const grupo = gi >= 0 ? b.grupos[gi] : undefined;
  const tiendas = b.grupos.flatMap((g) => g.tiendas);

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
          cambiar={cambiar}
        />
        <div className="g12-config-contenido" key={seccion}>
          {seccion === "general" && (
            <General b={b} l={l} pais={pais} cambiar={cambiar} />
          )}
          {seccion === "ids" && <Ids pais={pais} l={l} recargar={recargar} />}
          {seccion === "bloqueos" && (
            <Bloqueos
              b={b.bloqueos}
              tiendas={tiendas}
              onCambio={(bloqueos) => cambiar((c) => (c.bloqueos = bloqueos))}
            />
          )}
          {grupo && (
            <GrupoEditor
              g={grupo}
              gi={gi}
              pais={pais}
              guardada={l.configuracion}
              porTienda={l.ids.porTienda ?? {}}
              elegidos={elegidos}
              simulacion={!!b.simulacion?.almacen}
              cambiar={cambiar}
              onElegir={elegir}
              onQuitar={async () => {
                if (
                  grupo.tiendas.length &&
                  !(await preguntar(
                    `Quitar el grupo ${grupo.nombre}`,
                    [
                      `Sale con sus ${grupo.tiendas.length} tiendas. No se guarda hasta que pulses «Guardar».`,
                    ],
                    { si: "Quitar", no: "Dejarlo", peligro: true },
                  ))
                )
                  return;
                cambiar((c) => c.grupos.splice(gi, 1));
                setSeccion(b.grupos.length > 1 ? "g0" : "general");
              }}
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

/* ───────── El índice: cada sección con sus cifras, lo que le falta y si tiene cambios ───────── */
/** Una entrada del índice, como en el G12 */
function Item({
  id,
  actual,
  onElegir,
  titulo,
  sub,
  alerta,
  sucio,
  icono,
}: {
  id: Seccion;
  actual: Seccion;
  onElegir: (s: Seccion) => void;
  titulo: string;
  sub: string;
  alerta?: number;
  sucio?: boolean;
  icono?: ReactNode;
}) {
  return (
    <button
      type="button"
      className="g12-indice-item"
      aria-current={actual === id ? "true" : undefined}
      onClick={() => onElegir(id)}
    >
      {icono}
      <span className="g12-indice-texto">
        <b>{titulo}</b>
        <small>{sub}</small>
      </span>
      {alerta ? (
        <span
          className="g12-indice-alerta"
          title={`${alerta} ${alerta === 1 ? "tienda incompleta" : "tiendas incompletas"}: les falta el código, el nombre o la agenda de recepción`}
        >
          {alerta}
        </span>
      ) : null}
      {sucio && (
        <span className="g12-indice-sucio" title="Cambios sin guardar" />
      )}
    </button>
  );
}

function Indice({
  seccion,
  onElegir,
  b,
  l,
  cambiar,
}: {
  seccion: Seccion;
  onElegir: (s: Seccion) => void;
  b: ConfiguracionSt;
  l: LecturaConfigSt;
  cambiar: Cambiar;
}) {
  const g0 = l.configuracion;
  const cambio = (a: unknown, c: unknown) =>
    JSON.stringify(a ?? null) !== JSON.stringify(c ?? null);
  const grupoLt = l.gruposLeadtime.find(
    (g) => g.id === b.grupoLeadtimeId,
  )?.nombre;
  const ids = l.ids;
  return (
    <nav
      className="bloque g12-indice"
      aria-label="Secciones de la configuración"
    >
      <div className="g12-indice-grupo">
        <Item
          actual={seccion}
          onElegir={onElegir}
          id="general"
          titulo="General"
          sub={
            grupoLt
              ? `${grupoLt} · ${b.semanas} sem.`
              : "Sin grupo de Lead time"
          }
          sucio={cambio(
            [b.grupoLeadtimeId, b.semanas, b.simulacion],
            [g0.grupoLeadtimeId, g0.semanas, g0.simulacion],
          )}
        />
        <Item
          actual={seccion}
          onElegir={onElegir}
          id="ids"
          titulo="Ids de Ripley"
          sub={
            ids.tiendas
              ? `${ids.conIds} de ${ids.tiendas} tiendas con todo guardado`
              : "Sin tiendas todavía"
          }
        />
      </div>
      <div className="g12-indice-grupo">
        <p>Tiendas por grupo</p>
        {b.grupos.map((g, i) => {
          const incompletas = g.tiendas.filter(
            (t) => !t.codigo || !t.nombre || !t.agendaRecepcion,
          ).length;
          return (
            <Item
              actual={seccion}
              onElegir={onElegir}
              key={i}
              id={`g${i}`}
              titulo={g.nombre || `Grupo ${i + 1}`}
              sub={`${g.tiendas.length} ${g.tiendas.length === 1 ? "tienda" : "tiendas"} · recepción desde +${g.recepcionDesde ?? 1}`}
              alerta={incompletas}
              sucio={cambio(g, g0.grupos[i])}
              icono={
                <span className="st-indice-n" aria-hidden="true">
                  {i + 1}
                </span>
              }
            />
          );
        })}
        <button
          type="button"
          className="btn fantasma chico g12-anadir st-indice-anadir"
          disabled={b.grupos.length >= 20}
          onClick={() => {
            cambiar((c) =>
              c.grupos.push({
                nombre: `Grupo ${c.grupos.length + 1}`,
                recepcionDesde: 2,
                tiendas: [tiendaVacia()],
              }),
            );
            onElegir(`g${b.grupos.length}`);
          }}
        >
          + Añadir grupo
        </button>
      </div>
      <div className="g12-indice-grupo">
        <Item
          actual={seccion}
          onElegir={onElegir}
          id="bloqueos"
          titulo="Inventarios y feriados"
          sub={`${b.bloqueos.length} ${b.bloqueos.length === 1 ? "bloqueo" : "bloqueos"}`}
          sucio={cambio(b.bloqueos, g0.bloqueos)}
        />
      </div>
    </nav>
  );
}

/* ───────── General: Lead time, semanas y la simulación ───────── */
function General({
  b,
  l,
  pais,
  cambiar,
}: {
  b: ConfiguracionSt;
  l: LecturaConfigSt;
  pais: Pais;
  cambiar: Cambiar;
}) {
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
        <div className="g12-seccion-titulo">
          <h2>General</h2>
          <p>
            La malla y la fecha teórica salen del grupo de Lead time; la fecha
            real, del simulador de Ripley (retiro en tienda desde el almacén).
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
      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Simulación</h4>
          <span>
            Con qué se pide la fecha real de cada tienda. Sin almacén ni SKU, el
            reporte sale sin fecha real.
          </span>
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

/* ───────── Un grupo: su nombre, desde cuándo se lee su recepción y sus tiendas ───────── */
type EstadoId = "guardado" | "elegido" | "consulta" | null;
const NOMBRE_ID: Record<keyof IdsDeTiendaSt, string> = {
  recepcion: "Recepción",
  transferencia: "Transferencia",
  pickingRt: "Picking RT",
  pickingDt: "Picking DT",
  simulacion: "Simulación",
};
const plano = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();

function GrupoEditor({
  g,
  gi,
  pais,
  guardada,
  porTienda,
  elegidos,
  simulacion,
  cambiar,
  onElegir,
  onQuitar,
}: {
  g: GrupoCfgSt;
  gi: number;
  pais: Pais;
  guardada: ConfiguracionSt;
  porTienda: Record<string, IdsDeTiendaSt>;
  elegidos: Map<string, IdsElegidosSt>;
  simulacion: boolean;
  cambiar: Cambiar;
  onElegir: (codigo: string, tabla: TablaSt, o: Sugerida) => void;
  onQuitar: () => void;
}) {
  const enG = (fn: (x: GrupoCfgSt) => void) => cambiar((c) => fn(c.grupos[gi]));
  const tiendaGuardada = (codigo: string) =>
    guardada.grupos.flatMap((x) => x.tiendas).find((t) => t.codigo === codigo);
  const mover = (i: number, d: number) =>
    enG((x) => {
      const j = i + d;
      if (j < 0 || j >= x.tiendas.length) return;
      [x.tiendas[i], x.tiendas[j]] = [x.tiendas[j], x.tiendas[i]];
    });

  /** Qué ids tiene cada cosa de la tienda: guardados, elegidos ahora, o se buscan al actualizar */
  const estados = (t: TiendaCfgSt): Record<keyof IdsDeTiendaSt, EstadoId> => {
    const antes = tiendaGuardada(t.codigo);
    const ok = porTienda[t.codigo];
    const igual = (...campos: (keyof TiendaCfgSt)[]) =>
      !!antes &&
      campos.every(
        (k) => plano(String(antes[k] ?? "")) === plano(String(t[k] ?? "")),
      );
    const de = (
      tabla: TablaSt,
      valor: string,
      campos: (keyof TiendaCfgSt)[],
    ): EstadoId => {
      if (!valor) return null;
      const e = elegidos.get(`${t.codigo}|${tabla}`);
      if (e && plano(e.ids.nombre) === plano(valor)) return "elegido";
      return igual(...campos) && ok?.[tabla] ? "guardado" : "consulta";
    };
    return {
      recepcion: de("recepcion", t.agendaRecepcion, ["agendaRecepcion"]),
      transferencia: de("transferencia", t.agendaTransferencia, [
        "origen",
        "agendaTransferencia",
      ]),
      pickingRt: de("pickingRt", t.agendaRt, ["agendaRt"]),
      pickingDt: de("pickingDt", t.agendaDt, ["agendaDt"]),
      simulacion:
        !simulacion || !t.distrito
          ? null
          : igual("region", "provincia", "distrito") && ok?.simulacion
            ? "guardado"
            : "consulta",
    };
  };

  return (
    <div className="g12-seccion">
      <header className="g12-seccion-cab">
        <span className="g12-comp-marca" aria-hidden="true" />
        <div className="g12-seccion-titulo st-grupo-titulo">
          <input
            className="st-grupo-nombre"
            value={g.nombre}
            maxLength={80}
            aria-label="Nombre del grupo"
            onChange={(e) => enG((x) => (x.nombre = e.target.value))}
          />
          <p>
            Escribe o busca cada agenda como en los Atajos: al entrar al campo
            te sugiere las que hay en Ripley. La agenda que eliges de la lista
            guarda sus ids. La transferencia y los pickings son opcionales.
          </p>
        </div>
        <div className="g12-comp-cuentas">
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
                enG(
                  (x) =>
                    (x.recepcionDesde = Math.max(
                      0,
                      Math.min(30, Number(e.target.value) || 0),
                    )),
                )
              }
            />
          </label>
          <button
            type="button"
            className="btn fantasma chico quitar"
            onClick={onQuitar}
          >
            <Icono nombre="quitar" />
            Quitar grupo
          </button>
        </div>
      </header>
      <div className="g12-c-seccion">
        <div className="g12-c-seccion-cab">
          <h4>Tiendas</h4>
          <span>
            {g.tiendas.length} {g.tiendas.length === 1 ? "tienda" : "tiendas"}.
            Región, provincia y distrito son los del simulador: con el código
            del distrito (08314) no hace falta la región.
          </span>
        </div>
        <div className="g12-desliza st-desliza">
          <table className="g12-editor g12-items st-tiendas-tabla">
            <thead>
              <tr>
                <th className="nu">#</th>
                {COLUMNAS.map((c) => (
                  <th
                    key={c.clave}
                    className={c.req ? "req" : ""}
                    title={c.ayuda}
                    style={{ minWidth: c.ancho }}
                  >
                    {c.et}
                  </th>
                ))}
                <th title="Vacío: el del grupo">Desde</th>
                <th title="Ids de Ripley: guardados, elegidos ahora (se guardan al guardar) o se buscan en la próxima actualización">
                  Ids
                </th>
                <th />
              </tr>
            </thead>
            <tbody>
              {g.tiendas.map((t, ti) => {
                const ctx: Record<string, string> = {
                  ...(t as unknown as Record<string, string>),
                  pais,
                };
                return (
                  <tr key={ti}>
                    <td className="nu tenue">{ti + 1}</td>
                    {COLUMNAS.map((c) => {
                      const tabla = TABLA_DE[c.clave];
                      return (
                        <td key={c.clave}>
                          <CampoSugerido
                            valor={String(t[c.clave] ?? "")}
                            onCambio={(v) =>
                              enG(
                                (x) =>
                                  ((x.tiendas[ti][c.clave] as string) =
                                    c.clave === "codigo" || c.clave === "origen"
                                      ? v.replace(/\D/g, "")
                                      : v),
                              )
                            }
                            catalogo={CATALOGO_TIENDA[c.clave]}
                            clave={c.clave}
                            contexto={ctx}
                            etiqueta={`${c.et} de ${t.nombre || `la tienda ${ti + 1}`}`}
                            placeholder={c.req ? "" : "Opcional"}
                            onElegir={
                              tabla
                                ? (o) => onElegir(t.codigo, tabla, o)
                                : c.clave === "codigo"
                                  ? (o) => {
                                      if (!t.nombre && o.texto)
                                        enG(
                                          (x) =>
                                            (x.tiendas[ti].nombre = o.texto!),
                                        );
                                    }
                                  : undefined
                            }
                          />
                        </td>
                      );
                    })}
                    <td>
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
                          enG(
                            (x) =>
                              (x.tiendas[ti].recepcionDesde =
                                e.target.value === ""
                                  ? null
                                  : Math.max(
                                      0,
                                      Math.min(30, Number(e.target.value)),
                                    )),
                          )
                        }
                      />
                    </td>
                    <td>
                      <EstadoIds e={estados(t)} />
                    </td>
                    <td className="acciones">
                      <button
                        className="btn icono fantasma chico"
                        disabled={ti === 0}
                        aria-label="Subir"
                        onClick={() => mover(ti, -1)}
                        style={{ transform: "rotate(180deg)" }}
                      >
                        <Icono nombre="abajo" />
                      </button>
                      <button
                        className="btn icono fantasma chico"
                        disabled={ti === g.tiendas.length - 1}
                        aria-label="Bajar"
                        onClick={() => mover(ti, 1)}
                      >
                        <Icono nombre="abajo" />
                      </button>
                      <button
                        className="btn icono fantasma chico quitar"
                        aria-label={`Quitar ${t.nombre || "la tienda"}`}
                        onClick={() => enG((x) => x.tiendas.splice(ti, 1))}
                      >
                        <Icono nombre="cerrar" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {!g.tiendas.length && (
                <tr>
                  <td colSpan={COLUMNAS.length + 4} className="vacio-celda">
                    Sin tiendas: añade la primera.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <button
          type="button"
          className="btn fantasma chico g12-anadir"
          disabled={g.tiendas.length >= 100}
          onClick={() => enG((x) => x.tiendas.push(tiendaVacia()))}
        >
          + Añadir tienda
        </button>
      </div>
    </div>
  );
}

/** Un punto por cada cosa de la tienda: verde guardado, morado elegido ahora, ámbar se busca al actualizar */
function EstadoIds({ e }: { e: Record<keyof IdsDeTiendaSt, EstadoId> }) {
  const partes = (Object.keys(NOMBRE_ID) as (keyof IdsDeTiendaSt)[]).filter(
    (k) => e[k],
  );
  const TEXTO: Record<string, string> = {
    guardado: "guardados",
    elegido: "elegidos (se guardan al guardar)",
    consulta: "se buscan al actualizar",
  };
  const titulo = partes
    .map((k) => `${NOMBRE_ID[k]}: ${TEXTO[e[k]!]}`)
    .join("\n");
  const listos = partes.filter((k) => e[k] !== "consulta").length;
  return (
    <span className="st-ids" title={titulo} aria-label={titulo}>
      {partes.map((k) => (
        <i key={k} className={e[k]!} />
      ))}
      <small>
        {listos}/{partes.length}
      </small>
    </span>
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
