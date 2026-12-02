"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Desplegable, Segmento, SelectorFecha } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { useNotificar } from "@/componentes/notas";
import { usePreguntar } from "@/componentes/preguntar";
import { ApiError } from "@/lib/api/cliente";
import { picking, recepcion, reporteSt, transferencia, type BloqueoSt, type ConfiguracionSt, type GrupoCfgSt, type LecturaConfigSt, type TiendaCfgSt } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { aIso, fechaHora, hoy } from "@/lib/formato";
import { ddmm } from "./vistas";

/*
 * La configuración del Reporte ST, como la del G12: se escribe con códigos y
 * nombres de agenda (al escribir, sugiere las que hay en Ripley), se guarda
 * entera con «Guardar» (avisa si otra persona guardó después), se exporta e
 * importa en Excel, y los ids de Ripley se consultan una vez en la primera
 * actualización y se guardan aparte.
 */

const tiendaVacia = (): TiendaCfgSt => ({ codigo: "", nombre: "", agendaRecepcion: "", origen: "10095", agendaTransferencia: "", agendaRt: "", agendaDt: "", region: "", provincia: "", distrito: "", recepcionDesde: null });
const SEMANAS = Array.from({ length: 8 }, (_, i) => ({ valor: String(i + 1), texto: `${i + 1} ${i ? "semanas" : "semana"}` }));

export function ConfiguracionStVista({ pais, onGuardado }: { pais: Pais; onGuardado: () => void }) {
  const lectura = useQuery({ queryKey: ["st-config", pais], queryFn: () => reporteSt.configuracion(pais) });
  if (lectura.isError)
    return (
      <div className="aviso-linea error" role="alert">
        <Icono nombre="info" estilo={{ width: 16 }} />
        <span>{(lectura.error as Error).message}</span>
      </div>
    );
  if (!lectura.data)
    return (
      <section className="bloque" style={{ padding: 16, display: "grid", gap: 10 }}>
        {Array.from({ length: 5 }, (_, k) => (
          <div key={k} className="esqueleto" style={{ height: 36 }} />
        ))}
      </section>
    );
  return <Editor key={lectura.data.actualizadoEn ?? "nueva"} pais={pais} l={lectura.data} onGuardado={onGuardado} recargar={() => lectura.refetch()} />;
}

function Editor({ pais, l, onGuardado, recargar }: { pais: Pais; l: LecturaConfigSt; onGuardado: () => void; recargar: () => void }) {
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const cliente = useQueryClient();
  const [b, setB] = useState<ConfiguracionSt>(l.configuracion);
  const [guardando, setGuardando] = useState(false);
  const [errores, setErrores] = useState<string[]>([]);
  const [conflicto, setConflicto] = useState<string | null>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const cambios = JSON.stringify(b) !== JSON.stringify(l.configuracion);
  const tiendas = b.grupos.flatMap((g) => g.tiendas);

  const grupo = (gi: number, fn: (g: GrupoCfgSt) => GrupoCfgSt) => setB((x) => ({ ...x, grupos: x.grupos.map((g, i) => (i === gi ? fn(g) : g)) }));
  const tienda = (gi: number, ti: number, cambio: Partial<TiendaCfgSt>) => grupo(gi, (g) => ({ ...g, tiendas: g.tiendas.map((t, i) => (i === ti ? { ...t, ...cambio } : t)) }));

  const guardar = async (forzar = false): Promise<void> => {
    setGuardando(true);
    try {
      const r = await reporteSt.guardar(pais, b, l.actualizadoEn, forzar);
      setErrores([]);
      setConflicto(null);
      notificar("Configuración del Reporte ST guardada", `${r.grupos} grupos y ${r.tiendas} tiendas. La próxima actualización ya la usa.`);
      cliente.invalidateQueries({ queryKey: ["st-config", pais] });
      onGuardado();
    } catch (e) {
      const datos = e instanceof ApiError ? (e.datos as { motivo?: string } | null) : null;
      if (e instanceof ApiError && e.status === 409 && datos?.motivo === "version") {
        setGuardando(false);
        if (await preguntar("Otra persona guardó la configuración", [e.message, "Si guardas la tuya, sus cambios se pierden."], { si: "Guardar la mía encima", no: "Todavía no", peligro: true })) return guardar(true);
        setConflicto(e.message);
        return;
      }
      if (e instanceof ApiError && e.status === 400) setErrores(e.message.split(/(?<=\.)\s+(?=[A-ZÁÉÍÓÚ"«])/));
      notificar("No se guardó la configuración", (e as Error).message, "mal");
    } finally {
      setGuardando(false);
    }
  };

  const importar = async (f: File | undefined) => {
    if (!f) return;
    try {
      const r = await reporteSt.importar(pais, f);
      setB(r.configuracion);
      setErrores(r.errores);
      notificar(r.errores.length ? "Importada con errores" : "Configuración importada", r.errores.length ? "Corrígelos antes de guardar." : "Revísala y pulsa «Guardar».", r.errores.length ? "alerta" : "bien");
    } catch (e) {
      notificar("No se pudo importar", (e as Error).message, "mal");
    } finally {
      if (archivo.current) archivo.current.value = "";
    }
  };

  const olvidar = async () => {
    if (!(await preguntar("Olvidar los ids de Ripley", ["La próxima actualización vuelve a buscar las agendas, regiones y oficinas de todas las tiendas por su nombre.", "Úsalo si en Ripley cambió una agenda con el mismo nombre."], { si: "Olvidar", peligro: true }))) return;
    try {
      const r = await reporteSt.olvidarIds(pais);
      notificar("Ids olvidados", `${r.olvidados} ids se vuelven a consultar en la próxima actualización.`);
      recargar();
    } catch (e) {
      notificar("No se pudieron olvidar", (e as Error).message, "mal");
    }
  };

  return (
    <div className="st-config">
      <div className="bloque st-conf-barra">
        <div>
          <b>Configuración del Reporte ST</b>
          <span className="tenue">
            {l.ids.tiendas ? `${l.ids.conIds} de ${l.ids.tiendas} tiendas con sus ids de Ripley guardados${l.ids.porConsultar ? ` · ${l.ids.porConsultar} se consultan en la próxima actualización` : ""}` : "Todavía sin tiendas"}
          </span>
        </div>
        <span className="espacio" />
        <input ref={archivo} type="file" accept=".xlsx" hidden onChange={(e) => importar(e.target.files?.[0])} />
        <button type="button" className="btn secundario chico" onClick={() => archivo.current?.click()}>
          <Icono nombre="hoja" />
          Importar Excel
        </button>
        <button type="button" className="btn secundario chico" onClick={() => reporteSt.exportar(pais, b).catch((e: Error) => notificar("No se pudo exportar", e.message, "mal"))}>
          <Icono nombre="bajar" />
          Exportar Excel
        </button>
        <button type="button" className="btn fantasma chico" onClick={olvidar} disabled={!l.ids.conIds}>
          Olvidar ids
        </button>
      </div>

      {conflicto && (
        <div className="aviso-linea error" role="alert">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>
            {conflicto} Tus cambios siguen aquí, sin guardar.{" "}
            <button type="button" className="enlace-mini" onClick={recargar}>
              Ver su versión
            </button>
          </span>
        </div>
      )}
      {errores.length > 0 && (
        <div className="aviso-linea error st-errores" role="alert">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <div>
            <b>{errores.length === 1 ? "Hay un error" : `Hay ${errores.length} errores`}: corrígelos antes de guardar.</b>
            <ul>
              {errores.slice(0, 12).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <Seccion titulo="General" texto="La malla y la fecha teórica salen del grupo de Lead time; la fecha real, del simulador de Ripley (retiro en tienda desde el almacén).">
        <div className="st-conf-cuerpo st-conf-general">
          <div className="campo">
            <label htmlFor="st-lt">Grupo de Lead time</label>
            <Desplegable
              id="st-lt"
              valor={b.grupoLeadtimeId}
              vacio={l.gruposLeadtime.length ? "Elige el grupo de matrices" : "No hay grupos de matrices en Lead time"}
              opciones={l.gruposLeadtime.map((g) => ({ valor: g.id, texto: g.nombre }))}
              onCambio={(v) => setB((x) => ({ ...x, grupoLeadtimeId: v }))}
            />
          </div>
          <div className="campo">
            <label htmlFor="st-semanas">Semanas del reporte</label>
            <Desplegable id="st-semanas" valor={String(b.semanas)} opciones={SEMANAS} onCambio={(v) => setB((x) => ({ ...x, semanas: Number(v) }))} />
          </div>
          {(
            [
              ["almacen", "Almacén", "10095"],
              ["sku", "SKU para simular", "Con stock en el almacén"],
              ["metodo", "Método", "RT"],
              ["servicio", "Servicio", "ST"],
              ["canal", "Canal", "TVI"],
            ] as const
          ).map(([k, etiqueta, ayuda]) => (
            <div className="campo" key={k}>
              <label htmlFor={`st-${k}`}>{etiqueta}</label>
              <div className="control">
                <input
                  id={`st-${k}`}
                  value={b.simulacion?.[k] ?? ""}
                  placeholder={ayuda}
                  onChange={(e) => {
                    const v = k === "sku" || k === "almacen" ? e.target.value.replace(/\D/g, "") : e.target.value.toUpperCase();
                    setB((x) => ({ ...x, simulacion: { almacen: "", sku: "", metodo: "RT", servicio: "ST", canal: "TVI", ...x.simulacion, [k]: v } }));
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </Seccion>

      <Seccion titulo="Tiendas" texto="Por grupo, como el Excel. Escribe el código y el nombre de cada agenda tal como está en Ripley: al escribir te sugiere las que hay. La transferencia, el RT y el DT son opcionales. Región, provincia y distrito son los del simulador; el distrito puede ir con su código (08314) y entonces no hace falta la región.">
        {b.grupos.map((g, gi) => (
          <div className="st-grupo-conf" key={gi}>
            <div className="st-grupo-cab">
              <div className="control st-grupo-nombre">
                <input value={g.nombre} aria-label="Nombre del grupo" onChange={(e) => grupo(gi, (x) => ({ ...x, nombre: e.target.value }))} />
              </div>
              <span className="tenue">{g.tiendas.length} tiendas</span>
              <span className="espacio" />
              <label className="st-desde">
                Recepción desde hoy +
                <input className="num" type="number" min={0} max={30} value={g.recepcionDesde ?? 1} onChange={(e) => grupo(gi, (x) => ({ ...x, recepcionDesde: Math.max(0, Math.min(30, Number(e.target.value) || 0)) }))} />
              </label>
              <button
                type="button"
                className="btn icono fantasma chico"
                aria-label={`Quitar el grupo ${g.nombre}`}
                onClick={async () => {
                  if (g.tiendas.length && !(await preguntar(`Quitar el grupo ${g.nombre}`, [`Sale con sus ${g.tiendas.length} tiendas. No se guarda hasta que pulses «Guardar».`], { si: "Quitar", peligro: true }))) return;
                  setB((x) => ({ ...x, grupos: x.grupos.filter((_, i) => i !== gi) }));
                }}
              >
                <Icono nombre="quitar" />
              </button>
            </div>
            <div className="st-tabla-conf">
              <table className="dias st-tiendas">
                <thead>
                  <tr>
                    <th>Código</th>
                    <th>Nombre</th>
                    <th>Agenda de recepción</th>
                    <th>Origen</th>
                    <th>Agenda de transferencia</th>
                    <th>Agenda RT</th>
                    <th>Agenda DT</th>
                    <th>Región</th>
                    <th>Provincia</th>
                    <th>Distrito</th>
                    <th>Desde</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {g.tiendas.map((t, ti) => (
                    <tr key={ti}>
                      <td>
                        <Texto valor={t.codigo} ancho={74} numerico onCambio={(v) => tienda(gi, ti, { codigo: v })} />
                      </td>
                      <td>
                        <Texto valor={t.nombre} ancho={170} onCambio={(v) => tienda(gi, ti, { nombre: v })} />
                      </td>
                      <td>
                        <CampoAgenda pais={pais} tipo="recepcion" t={t} valor={t.agendaRecepcion} onCambio={(v) => tienda(gi, ti, { agendaRecepcion: v })} />
                      </td>
                      <td>
                        <Texto valor={t.origen} ancho={74} numerico onCambio={(v) => tienda(gi, ti, { origen: v })} />
                      </td>
                      <td>
                        <CampoAgenda pais={pais} tipo="transferencia" t={t} valor={t.agendaTransferencia} onCambio={(v) => tienda(gi, ti, { agendaTransferencia: v })} />
                      </td>
                      <td>
                        <CampoAgenda pais={pais} tipo="RT" t={t} valor={t.agendaRt} onCambio={(v) => tienda(gi, ti, { agendaRt: v })} />
                      </td>
                      <td>
                        <CampoAgenda pais={pais} tipo="DT" t={t} valor={t.agendaDt} onCambio={(v) => tienda(gi, ti, { agendaDt: v })} />
                      </td>
                      <td>
                        <Texto valor={t.region} ancho={130} onCambio={(v) => tienda(gi, ti, { region: v })} />
                      </td>
                      <td>
                        <Texto valor={t.provincia} ancho={110} onCambio={(v) => tienda(gi, ti, { provincia: v })} />
                      </td>
                      <td>
                        <Texto valor={t.distrito} ancho={130} onCambio={(v) => tienda(gi, ti, { distrito: v })} />
                      </td>
                      <td>
                        <input
                          className="num st-num"
                          type="number"
                          min={0}
                          max={30}
                          placeholder={`+${g.recepcionDesde ?? 1}`}
                          title="Vacío: el del grupo"
                          value={t.recepcionDesde ?? ""}
                          onChange={(e) => tienda(gi, ti, { recepcionDesde: e.target.value === "" ? null : Math.max(0, Math.min(30, Number(e.target.value))) })}
                        />
                      </td>
                      <td className="der">
                        <button type="button" className="btn icono fantasma chico" aria-label={`Quitar ${t.nombre || "la tienda"}`} onClick={() => grupo(gi, (x) => ({ ...x, tiendas: x.tiendas.filter((_, i) => i !== ti) }))}>
                          <Icono nombre="quitar" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button type="button" className="btn fantasma chico st-agregar" onClick={() => grupo(gi, (x) => ({ ...x, tiendas: [...x.tiendas, tiendaVacia()] }))}>
              <Icono nombre="mas" />
              Agregar tienda
            </button>
          </div>
        ))}
        <div className="st-grupo-nuevo">
          <button type="button" className="btn secundario chico" onClick={() => setB((x) => ({ ...x, grupos: [...x.grupos, { nombre: `Grupo ${x.grupos.length + 1}`, recepcionDesde: 2, tiendas: [tiendaVacia()] }] }))}>
            <Icono nombre="mas" />
            Agregar grupo
          </button>
        </div>
      </Seccion>

      <Bloqueos b={b.bloqueos} tiendas={tiendas} onCambio={(bloqueos) => setB((x) => ({ ...x, bloqueos }))} />

      <div className="st-conf-pie">
        <span className={`etiqueta ${cambios ? "alerta" : "neutra"}`}>{cambios ? "Cambios sin guardar" : "Guardado"}</span>
        {l.actualizadoEn && (
          <span className="tenue">
            Última vez por {l.actualizadoPor ?? "—"}, {fechaHora(new Date(l.actualizadoEn))}
          </span>
        )}
        <span className="espacio" />
        <button type="button" className="btn fantasma" disabled={!cambios} onClick={() => (setB(l.configuracion), setErrores([]))}>
          Descartar cambios
        </button>
        <button type="button" className="btn primario" disabled={!cambios || guardando} onClick={() => guardar()}>
          {guardando ? (
            <>
              <span className="giro-chico" />
              Guardando…
            </>
          ) : (
            "Guardar configuración"
          )}
        </button>
      </div>
    </div>
  );
}

const Seccion = ({ titulo, texto, children }: { titulo: string; texto: string; children: ReactNode }) => (
  <section className="bloque st-conf">
    <header className="st-conf-cab">
      <h3>{titulo}</h3>
      <p>{texto}</p>
    </header>
    {children}
  </section>
);

function Texto({ valor, onCambio, ancho, numerico }: { valor: string; onCambio: (v: string) => void; ancho: number; numerico?: boolean }) {
  return <input className="st-in" style={{ width: ancho }} value={valor} inputMode={numerico ? "numeric" : undefined} onChange={(e) => onCambio(numerico ? e.target.value.replace(/\D/g, "") : e.target.value)} />;
}

/** El nombre de una agenda, con las que hay en Ripley como sugerencias (se piden al entrar al campo) */
function CampoAgenda({ pais, tipo, t, valor, onCambio }: { pais: Pais; tipo: "recepcion" | "transferencia" | "RT" | "DT"; t: TiendaCfgSt; valor: string; onCambio: (v: string) => void }) {
  const id = useId();
  const [foco, setFoco] = useState(false);
  const valida = /^\d{3,6}$/.test(t.codigo) && (tipo !== "transferencia" || /^\d{3,6}$/.test(t.origen));
  const sugerencias = useQuery({
    queryKey: ["st-sugerencias", pais, tipo, t.codigo, tipo === "transferencia" ? t.origen : ""],
    queryFn: async () =>
      tipo === "recepcion"
        ? (await recepcion.agendas(t.codigo, pais)).map((a) => a.nombre)
        : tipo === "transferencia"
          ? (await transferencia.agendas({ origen: t.origen, destino: t.codigo, pais })).map((a) => a.nombre)
          : [...new Set((await picking.agendas(t.codigo, pais)).filter((a) => a.typeOfService === tipo).map((a) => a.nombre))],
    enabled: foco && valida,
    staleTime: 10 * 60_000,
    retry: false,
  });
  return (
    <>
      <input className="st-in" style={{ width: tipo === "RT" || tipo === "DT" ? 170 : 220 }} list={id} value={valor} onFocus={() => setFoco(true)} onChange={(e) => onCambio(e.target.value)} placeholder={sugerencias.isFetching ? "Buscando agendas…" : tipo === "recepcion" ? undefined : "Opcional"} />
      <datalist id={id}>
        {(sugerencias.data ?? []).map((n) => (
          <option key={n} value={n} />
        ))}
      </datalist>
    </>
  );
}

/** Los inventarios y feriados: la recepción teórica que cae en uno se corre al siguiente día que la tienda recepciona */
function Bloqueos({ b, tiendas, onCambio }: { b: BloqueoSt[]; tiendas: TiendaCfgSt[]; onCambio: (b: BloqueoSt[]) => void }) {
  const notificar = useNotificar();
  const [nuevo, setNuevo] = useState<BloqueoSt>({ codigo: "", tipo: "inventario", desde: aIso(hoy()), hasta: aIso(hoy()), nota: "" });
  const nombre = (codigo: string) => tiendas.find((t) => t.codigo === codigo)?.nombre ?? "";
  const ordenados = b.map((x, i) => ({ x, i })).sort((p, q) => p.x.desde.localeCompare(q.x.desde) || p.x.codigo.localeCompare(q.x.codigo));
  const agregar = () => {
    if (!nuevo.codigo) return notificar("Elige la tienda", "", "alerta");
    if (nuevo.hasta < nuevo.desde) return notificar("Termina antes de empezar", "Revisa las fechas.", "alerta");
    onCambio([...b, { ...nuevo, nota: nuevo.nota?.trim() || null }]);
    setNuevo((x) => ({ ...x, nota: "" }));
  };
  return (
    <Seccion titulo="Inventarios y feriados" texto="Los días que una tienda no recepciona. Si la recepción de Lead time cae en uno, se corre al siguiente día que la tienda recepciona (primero los inventarios y después los feriados), y el despacho con ella.">
      {b.length > 0 && (
        <table className="dias st-bloqueos">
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
                  <span className="st-cod">{x.codigo}</span> {nombre(x.codigo)}
                </td>
                <td>
                  <span className={`st-ajuste ${x.tipo}`}>{x.tipo === "inventario" ? "Inventario" : "Feriado"}</span>
                </td>
                <td>{ddmm(x.desde)}</td>
                <td>{ddmm(x.hasta)}</td>
                <td className="tenue">{x.nota || "—"}</td>
                <td className="der">
                  <button type="button" className="btn icono fantasma chico" aria-label="Quitar" onClick={() => onCambio(b.filter((_, k) => k !== i))}>
                    <Icono nombre="quitar" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="st-bloqueo-nuevo">
        <Desplegable valor={nuevo.codigo || null} vacio="Tienda" opciones={tiendas.filter((t) => t.codigo).map((t) => ({ valor: t.codigo, cod: t.codigo, texto: t.nombre }))} onCambio={(v) => setNuevo((x) => ({ ...x, codigo: v }))} ancho={230} />
        <Segmento
          etiqueta="Tipo"
          valor={nuevo.tipo}
          onCambio={(v) => setNuevo((x) => ({ ...x, tipo: v }))}
          opciones={[
            { valor: "inventario", texto: "Inventario" },
            { valor: "feriado", texto: "Feriado" },
          ]}
        />
        <SelectorFecha valor={nuevo.desde} onCambio={(v) => setNuevo((x) => ({ ...x, desde: v, hasta: x.hasta < v ? v : x.hasta }))} />
        <SelectorFecha valor={nuevo.hasta} onCambio={(v) => setNuevo((x) => ({ ...x, hasta: v }))} />
        <div className="control" style={{ width: 200 }}>
          <input value={nuevo.nota ?? ""} placeholder="Nota (opcional)" maxLength={120} onChange={(e) => setNuevo((x) => ({ ...x, nota: e.target.value }))} />
        </div>
        <button type="button" className="btn secundario" onClick={agregar}>
          <Icono nombre="mas" />
          Agregar
        </button>
      </div>
    </Seccion>
  );
}
