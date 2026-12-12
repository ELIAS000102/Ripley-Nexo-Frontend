"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Desplegable } from "../controles";
import { Icono } from "../icono";
import { g12, type ClaveG12, type PeticionG12, type ReporteG12 } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { fechaHora, nf } from "@/lib/formato";
import { componenteDe, cuadroG12, fechaG12, CLAVES_G12, tituloG12 } from "./plantilla";
import { EtiquetasPedido, NOMBRE_TIPO_G12, textoPedido } from "./peticiones";

/*
 * Todo lo que trajo de Ripley cada cuadro: una fila por servicio que devolvió
 * el simulador (como las hojas DC, STS, RT… del Excel) y cada agenda con sus
 * próximos 14 días, ocupado/asignado con el fondo según lo lleno. En
 * Despacho domicilio, además, los consumos del Oracle que subió el Excel.
 */

const DIAS = 14;
const sumarDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
type Simulada = Extract<NonNullable<PeticionG12["datos"]>, { servicios: unknown }>;
type Agendas = Extract<NonNullable<PeticionG12["datos"]>, unknown[]>;

export function Datos({ pais, r }: { pais: Pais; r: ReporteG12 | undefined }) {
  const disponibles = CLAVES_G12.filter((c) => r?.cuadros.some((x) => x.clave === c));
  const [elegido, setElegido] = useState<ClaveG12 | null>(null);
  const [buscar, setBuscar] = useState("");
  const clave = elegido && disponibles.includes(elegido) ? elegido : (disponibles[0] ?? null);
  const guardado = r?.cuadros.find((c) => c.clave === clave);

  // El reporte ligero no trae lo que devolvió Ripley: se pide para este cuadro, una vez por generación
  const cuadro = useQuery({
    queryKey: ["g12-cuadro", pais, clave, guardado?.generado],
    queryFn: () => g12.cuadro(pais, clave!),
    enabled: !!clave && !!guardado,
    staleTime: Infinity,
  });

  if (!r || !disponibles.length)
    return (
      <div className="aviso-linea">
        <Icono nombre="info" estilo={{ width: 16 }} />
        <span>Todavía no hay datos: actualiza el G12 en «Plantilla».</span>
      </div>
    );

  const q = buscar.trim().toLowerCase();
  const pasa = (p: PeticionG12, extra = "") => !q || `${p.fila} ${textoPedido(p)} ${extra}`.toLowerCase().includes(q);
  const peticiones = cuadro.data?.peticiones ?? [];
  const hoyCuadro = cuadro.data?.hoy ?? guardado!.hoy;
  const dias = Array.from({ length: DIAS }, (_, i) => sumarDias(hoyCuadro, i));
  const sims = peticiones.filter((p) => p.tipo === "simulacion");
  const agendas = peticiones.filter((p) => p.tipo !== "simulacion" && p.tipo !== "capacidad");
  const color = cuadroG12(clave!)?.color ?? "azul";

  // Simulaciones: una fila por servicio que devolvió Ripley
  const filasSim = sims.flatMap((p, ip) => {
    const x = p.pedido ?? {};
    const datos = p.datos as Simulada | null;
    const base = (
      <>
        <td className="g12-fija">
          <b>{p.fila}</b>
        </td>
        <td>
          {x.servicio && <span className="g12-servicio">{String(x.servicio)}</span>}
          {x.metodo && x.metodo !== x.servicio && <small>{String(x.metodo)}</small>}
        </td>
        <td>
          {String(x.almacen ?? "—")} <span className="tenue">→</span> {String(x.operador ?? "—")}
        </td>
        <td>{[x.distrito, x.provincia, x.region].filter(Boolean).join(", ") || "—"}</td>
      </>
    );
    const servicios = datos?.servicios ?? [];
    if (!servicios.length || !pasa(p, servicios.map((s) => `${s.agenda} ${s.zona}`).join(" "))) {
      if (!pasa(p)) return [];
      const motivo = [p.mensaje, ...(datos?.errores ?? [])].filter(Boolean).join(" · ");
      return [
        <tr key={`s${ip}`} className={p.estado === "error" ? "con-error" : "sin-fecha"}>
          {base}
          <td colSpan={7}>
            <span className={p.estado === "error" ? "g12-texto-error" : "tenue"}>{motivo || "Sin respuesta"}</span>
          </td>
        </tr>,
      ];
    }
    return servicios.map((s, k) => {
      const o = s.opciones[0] ?? ({} as Simulada["servicios"][number]["opciones"][number]);
      const otras = s.opciones.slice(1).map((y) => fechaG12(y.fecha)).filter(Boolean).join(", ");
      const pedido = (s.servicio ?? "").toUpperCase() === String(x.servicio ?? "").toUpperCase();
      return (
        <tr key={`s${ip}-${k}`}>
          {base}
          <td>
            <span className={`g12-servicio${pedido ? "" : " apagado"}`} title={pedido ? "El servicio pedido" : "Otro servicio que devolvió Ripley"}>
              {s.servicio}
            </span>
          </td>
          <td>
            <b>{s.agenda ?? "—"}</b>
            {s.zona && <small>{s.zona}</small>}
          </td>
          <td>{o.tamano ?? "—"}</td>
          <td className="nu">{o.horaCorte ?? "—"}</td>
          <td className="nu">{o.fecha ? <b>{fechaG12(o.fecha)}</b> : <span className="tenue">—</span>}</td>
          <td className="tenue">{otras || "—"}</td>
          <td>
            <span className="g12-etqs" style={{ marginTop: 0 }}>
              {o.almacen && (
                <span className="g12-etq">
                  <b>Stock</b>
                  {o.almacen}
                </span>
              )}
              {o.operador && (
                <span className="g12-etq">
                  <b>Entrega</b>
                  {o.operador}
                </span>
              )}
            </span>
          </td>
        </tr>
      );
    });
  });

  // Agendas: cada una con sus días desde hoy
  let nAgendas = 0;
  const filasAg = agendas.flatMap((p, ip) => {
    const lista = Array.isArray(p.datos) ? (p.datos as Agendas) : [];
    if (!lista.length)
      return pasa(p)
        ? [
            <tr key={`a${ip}`} className="con-error">
              <td className="g12-fija">
                <b>{p.fila}</b>
              </td>
              <td>
                <span className={`g12-tipo ${p.tipo}`}>{NOMBRE_TIPO_G12[p.tipo] ?? p.tipo}</span>
              </td>
              <td colSpan={2}>
                <EtiquetasPedido p={p} />
              </td>
              <td colSpan={dias.length}>
                <span className="g12-texto-error">{p.mensaje ?? "No se encontró"}</span>
              </td>
            </tr>,
          ]
        : [];
    return lista
      .filter((a) => pasa(p, `${a.agenda} ${a.zona ?? ""}`))
      .map((a, k) => {
        nAgendas++;
        const porFecha = new Map(a.dias.map((d) => [d.fecha, d]));
        return (
          <tr key={`a${ip}-${k}`}>
            <td className="g12-fija">
              <b>{p.fila}</b>
            </td>
            <td>
              <span className={`g12-tipo ${p.tipo}`}>{NOMBRE_TIPO_G12[p.tipo] ?? p.tipo}</span>
            </td>
            <td>
              <EtiquetasPedido p={p} />
            </td>
            <td style={{ minWidth: 190 }}>
              <b>{a.agenda}</b>
              <small>{[a.servicio, a.zona].filter(Boolean).join(" · ") || "—"}</small>
            </td>
            {dias.map((f) => (
              <CeldaCalor key={f} d={porFecha.get(f)} />
            ))}
          </tr>
        );
      });
  });

  const cabDias = dias.map((f, i) => (
    <th key={f} className={`g12-calor${i === 0 ? " hoy" : ""}`}>
      {i === 0 ? "Hoy" : fechaG12(f)}
    </th>
  ));

  return (
    <div className={`g12-entra g12-datos g12-${color}`}>
      <section className="bloque filtros" style={{ gridTemplateColumns: "300px 300px 1fr" }}>
        <div className="campo">
          <label htmlFor="d-cuadro">Cuadro</label>
          <Desplegable id="d-cuadro" valor={clave} onCambio={(v) => setElegido(v as ClaveG12)} opciones={disponibles.map((c) => ({ valor: c, texto: tituloG12(c) }))} />
        </div>
        <div className="campo">
          <label htmlFor="d-buscar">Buscar</label>
          <div className="control">
            <Icono nombre="buscar" />
            <input id="d-buscar" placeholder="Fila, código, agenda o zona" value={buscar} onChange={(e) => setBuscar(e.target.value)} />
          </div>
        </div>
        <div className="g12-origen">
          {guardado && (
            <span>
              Traído de Ripley el <b>{fechaHora(new Date(guardado.generado))}</b> · hoy <b>{fechaG12(hoyCuadro)}</b>
            </span>
          )}
        </div>
      </section>

      {cuadro.isLoading && (
        <div className="aviso-linea">
          <span className="giro-chico" />
          <span>Cargando lo que devolvió Ripley en este cuadro…</span>
        </div>
      )}
      {cuadro.isError && (
        <div className="aviso-linea error">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{(cuadro.error as Error).message}</span>
        </div>
      )}

      {sims.length > 0 && (
        <section className="bloque g12-tarjeta">
          <div className="dias-cab">
            <h3>
              Simulaciones <span className="etiqueta neutra">{sims.length}</span>
            </h3>
            <span className="tenue" style={{ fontSize: 12.5 }}>
              Una fila por servicio que devolvió Ripley; resaltado, el servicio pedido.
            </span>
          </div>
          <div className="g12-desliza">
            <table className="g12-lista">
              <thead>
                <tr>
                  <th className="g12-fija">Fila</th>
                  <th>Pedido</th>
                  <th>Stock → despacho</th>
                  <th>Destino</th>
                  <th>Servicio</th>
                  <th>Agenda · zona</th>
                  <th>Tamaño</th>
                  <th className="nu">Corte</th>
                  <th className="nu">Entrega</th>
                  <th>Otras fechas</th>
                  <th>Más</th>
                </tr>
              </thead>
              <tbody>
                {filasSim.length ? (
                  filasSim
                ) : (
                  <tr>
                    <td colSpan={11} className="vacio-celda">
                      Nada con ese filtro
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {agendas.length > 0 && (
        <section className="bloque g12-tarjeta">
          <div className="dias-cab">
            <h3>
              Agendas <span className="etiqueta neutra">{nAgendas}</span>
            </h3>
            <span className="leyenda">
              <span>
                <i style={{ background: "color-mix(in srgb, var(--g12) 14%, var(--superficie))" }} />
                Poco ocupado
              </span>
              <span>
                <i style={{ background: "color-mix(in srgb, var(--g12) 50%, var(--superficie))" }} />
                Lleno
              </span>
              <span>
                <i style={{ background: "repeating-linear-gradient(135deg, var(--superficie-2) 0 3px, var(--linea) 3px 5px)" }} />
                Cerrado
              </span>
            </span>
          </div>
          <div className="g12-desliza">
            <table className="g12-lista">
              <thead>
                <tr>
                  <th className="g12-fija">Fila</th>
                  <th>Tipo</th>
                  <th>Pedida</th>
                  <th>Agenda</th>
                  {cabDias}
                </tr>
              </thead>
              <tbody>
                {filasAg.length ? (
                  filasAg
                ) : (
                  <tr>
                    <td colSpan={4 + dias.length} className="vacio-celda">
                      Nada con ese filtro
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {clave === "dd_lima" && <ConsumosOracle r={r} dias={dias} q={q} />}

      {!cuadro.isLoading && !sims.length && !agendas.length && clave !== "dd_lima" && (
        <div className="aviso-linea">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>Este cuadro no hizo peticiones a Ripley en su última generación.</span>
        </div>
      )}
    </div>
  );
}

/** Un día de una agenda: ocupado/asignado, con el fondo según lo ocupado */
function CeldaCalor({ d }: { d?: { activo: boolean; asignado: number; ocupado: number; disponible: number } }) {
  if (!d) return <td className="g12-calor nada">—</td>;
  const pct = d.asignado ? Math.round((d.ocupado / d.asignado) * 100) : null;
  const titulo = `${d.activo ? "Abierto" : "Cerrado"} · ocupado ${nf(d.ocupado)} de ${nf(d.asignado)} · disponible ${nf(d.disponible)}`;
  if (!d.activo)
    return (
      <td className="g12-calor cerrado" title={titulo}>
        {nf(d.ocupado)}/{nf(d.asignado)}
        <small>cerrado</small>
      </td>
    );
  return (
    <td className={`g12-calor${pct !== null && pct >= 100 ? " lleno" : ""}`} style={{ ["--q" as string]: `${pct === null ? 0 : Math.min(50, Math.round(pct * 0.5))}%` }} title={titulo}>
      {nf(d.ocupado)}/{nf(d.asignado)}
      <small>{pct === null ? "—" : `${pct}%`}</small>
    </td>
  );
}

/** "11/11 13:27:30": la hora del Oracle viene sin zona (es la de Lima) y se enseña tal cual */
const horaOracle = (t: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}:\d{2}:\d{2})/.exec(String(t ?? ""));
  return m ? `${m[3]}/${m[2]} ${m[4]}` : String(t ?? "");
};

/** Despacho domicilio: los consumos del Oracle por zona y sub-flujo y día; resaltado, el día que usa cada fila */
function ConsumosOracle({ r, dias, q }: { r: ReporteG12; dias: string[]; q: string }) {
  const o = r.oracle;
  if (!o)
    return (
      <section className="bloque g12-tarjeta">
        <div className="dias-cab">
          <h3>Consumos del Oracle</h3>
        </div>
        <p className="aviso-linea" style={{ margin: 14 }}>
          Todavía no se han cargado: los sube el Excel de carga del Oracle al actualizar (Configuración → «Excel de carga del Oracle»).
        </p>
      </section>
    );
  const norma = (t: string) => String(t ?? "").normalize("NFC").trim().replace(/\s+/g, " ").toLowerCase();
  const usada = new Map<string, string>();
  for (const f of componenteDe(r, "dd_lima")?.filas ?? []) {
    if (f.esTotal || !f.fecha) continue;
    for (const s of f.subFlujosOracle ?? [f.nombre]) usada.set(norma(s), f.fecha);
  }
  const grupos = new Map<string, { zona: string; subFlujo: string; porDia: Map<string, number> }>();
  for (const c of r.consumos ?? []) {
    const k = `${c.zona ?? ""}|${c.subFlujo}`;
    if (!grupos.has(k)) grupos.set(k, { zona: c.zona ?? "", subFlujo: c.subFlujo, porDia: new Map() });
    const g = grupos.get(k)!;
    g.porDia.set(c.fecha, (g.porDia.get(c.fecha) ?? 0) + Number(c.unidades || 0));
  }
  const filas = [...grupos.values()].filter((g) => !q || `${g.zona} ${g.subFlujo}`.toLowerCase().includes(q)).sort((a, b) => a.zona.localeCompare(b.zona) || a.subFlujo.localeCompare(b.subFlujo));
  const totales = dias.map((d) => (filas.some((g) => g.porDia.has(d)) ? filas.reduce((t, g) => t + (g.porDia.get(d) ?? 0), 0) : null));
  const maximo = Math.max(1, ...filas.flatMap((g) => [...g.porDia.values()]));
  return (
    <section className="bloque g12-tarjeta g12-naranja">
      <div className="dias-cab">
        <h3>
          Consumos del Oracle <span className="etiqueta neutra">{filas.length}</span>
        </h3>
        <span className="tenue" style={{ fontSize: 12.5 }}>
          {o.consultadoEn ? (
            <>
              Oracle consultado a las <b>{horaOracle(o.consultadoEn)}</b> ·{" "}
            </>
          ) : null}
          subido el <b>{fechaHora(new Date(o.cargadoEn))}</b>
          {o.usuarioEmail ? ` por el Excel de ${o.usuarioEmail}` : ""}
          {o.desde ? ` · del ${fechaG12(o.desde)} al ${fechaG12(o.hasta ?? null)}` : ""}
          {typeof o.filas === "number" ? ` · ${nf(o.filas)} filas` : ""} · <span className="g12-usado-muestra" /> el día que usa cada fila del G12
        </span>
      </div>
      <div className="g12-desliza">
        <table className="g12-lista">
          <thead>
            <tr>
              <th className="g12-fija">Zona</th>
              <th>Sub-flujo</th>
              {dias.map((d, i) => (
                <th key={d} className={`g12-calor${i === 0 ? " hoy" : ""}`}>
                  {i === 0 ? "Hoy" : fechaG12(d)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filas.length ? (
              <>
                {filas.map((g) => {
                  const suya = usada.get(norma(g.subFlujo));
                  return (
                    <tr key={`${g.zona}|${g.subFlujo}`}>
                      <td className="g12-fija">{g.zona || "—"}</td>
                      <td>
                        <b>{g.subFlujo}</b>
                      </td>
                      {dias.map((d) => {
                        const u = g.porDia.get(d);
                        return (
                          <td key={d} className={`g12-calor${u === undefined ? " nada" : ""}${d === suya ? " usado" : ""}`} style={{ ["--q" as string]: `${u === undefined ? 0 : Math.min(45, Math.round((u / maximo) * 45))}%` }} title={d === suya ? "Lo usa la fila del G12: es su fecha" : undefined}>
                            {u === undefined ? "—" : nf(u)}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
                <tr className="total">
                  <td className="g12-fija">TOTAL</td>
                  <td />
                  {totales.map((t, i) => (
                    <td key={i} className="g12-calor">
                      {t === null ? "—" : nf(t)}
                    </td>
                  ))}
                </tr>
              </>
            ) : (
              <tr>
                <td colSpan={2 + dias.length} className="vacio-celda">
                  Nada con ese filtro
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
