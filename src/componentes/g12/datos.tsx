"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Desplegable, Segmento } from "../controles";
import { Icono } from "../icono";
import { g12, type ClaveG12, type FilaG12, type PeticionG12, type ReporteG12 } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { fechaHora, nf } from "@/lib/formato";
import { componenteDe, cuadroG12, fechaG12, CLAVES_G12, tituloG12 } from "./plantilla";
import { EtiquetasPedido, NOMBRE_TIPO_G12, textoPedido } from "./peticiones";
import { GRUPOS_CONSUMO, nivelDe, normaSubFlujo, UMBRAL_ALTO, type FocoConsumos } from "./consumo-fechas";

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

type VistaDatos = "simulacion" | "capacidad";

export function Datos({ pais, r, foco }: { pais: Pais; r: ReporteG12 | undefined; foco?: FocoConsumos | null }) {
  const disponibles = CLAVES_G12.filter((c) => r?.cuadros.some((x) => x.clave === c));
  // Desde el clic derecho de la plantilla se llega con Despacho domicilio elegido y sin filtro
  const [elegido, setElegido] = useState<ClaveG12 | null>(foco ? "dd_lima" : null);
  const [buscar, setBuscar] = useState("");
  // Una vista a la vez (2026-12-14): lo que dio el simulador, o la capacidad (agendas y, en DD Lima,
  // los consumos del Oracle). Sin bajar por toda la simulación para llegar a la capacidad. Vale para
  // todos los cuadros: se queda al cambiar de cuadro
  const [vista, setVista] = useState<VistaDatos>(foco ? "capacidad" : "simulacion");
  const [focoVisto, setFocoVisto] = useState(foco?.n);
  if (foco && foco.n !== focoVisto) {
    setFocoVisto(foco.n);
    setElegido("dd_lima");
    setBuscar("");
    setVista("capacidad");
  }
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
      <section className="bloque filtros" style={{ gridTemplateColumns: "300px 300px auto 1fr" }}>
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
        <div className="campo">
          <label id="d-vista-et">Ver</label>
          <Segmento
            id="d-vista"
            etiqueta="Ver"
            valor={vista}
            onCambio={setVista}
            opciones={[
              { valor: "simulacion", texto: <>Simulación{!cuadro.isLoading && <span className="g12-vista-n">{sims.length}</span>}</> },
              { valor: "capacidad", texto: <>Capacidad{!cuadro.isLoading && <span className="g12-vista-n">{nAgendas + (clave === "dd_lima" && r.oracle ? 1 : 0)}</span>}</> },
            ]}
          />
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

      {vista === "simulacion" && sims.length > 0 && (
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

      {vista === "capacidad" && agendas.length > 0 && (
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

      {vista === "capacidad" && clave === "dd_lima" && <ConsumosOracle r={r} dias={dias} q={q} foco={foco ?? null} />}

      {!cuadro.isLoading && !sims.length && !agendas.length && clave !== "dd_lima" ? (
        <div className="aviso-linea">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>Este cuadro no hizo peticiones a Ripley en su última generación.</span>
        </div>
      ) : (
        !cuadro.isLoading &&
        !cuadro.isError &&
        (vista === "simulacion" ? !sims.length : !agendas.length && clave !== "dd_lima") && (
          <div className="aviso-linea">
            <Icono nombre="info" estilo={{ width: 16 }} />
            <span>
              {vista === "simulacion" ? `${tituloG12(clave!)} no simula: lo suyo son agendas.` : `${tituloG12(clave!)} no lee agendas ni capacidad: solo simula.`}{" "}
              <button type="button" className="enlace-mini" style={{ fontSize: "inherit" }} onClick={() => setVista(vista === "simulacion" ? "capacidad" : "simulacion")}>
                Ver {vista === "simulacion" ? "la capacidad" : "la simulación"}
              </button>
            </span>
          </div>
        )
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

const SIN_FILA = "Sin fila del G12";

interface LineaConsumo {
  zona: string;
  subFlujo: string;
  porDia: Map<string, number>;
}
interface GrupoConsumo {
  nombre: string;
  filas: FilaG12[];
  lineas: LineaConsumo[];
}

function gruposDeConsumo(r: ReporteG12): GrupoConsumo[] {
  const filas = (componenteDe(r, "dd_lima")?.filas ?? []).filter((f) => !f.esTotal);
  const grupos: GrupoConsumo[] = GRUPOS_CONSUMO.map((g) => ({ nombre: g.nombre, filas: [], lineas: [] }));
  const grupoDeFila = new Map<FilaG12, GrupoConsumo>();
  for (const f of filas) {
    const k = GRUPOS_CONSUMO.findIndex((g) => g.patron.test(f.nombre));
    let g = k >= 0 ? grupos[k] : grupos.find((x) => x.nombre === f.nombre);
    if (!g) grupos.push((g = { nombre: f.nombre, filas: [], lineas: [] }));
    g.filas.push(f);
    grupoDeFila.set(f, g);
  }
  // Cada sub-flujo, al grupo de la fila que lo suma; si ninguna, por su nombre o su zona
  const deSubFlujo = new Map<string, GrupoConsumo>();
  for (const f of filas) for (const sf of f.subFlujosOracle ?? []) if (!deSubFlujo.has(normaSubFlujo(sf))) deSubFlujo.set(normaSubFlujo(sf), grupoDeFila.get(f)!);
  const lineas = new Map<string, LineaConsumo>();
  for (const c of r.consumos ?? []) {
    const k = `${c.zona ?? ""}|${c.subFlujo}`;
    if (!lineas.has(k)) lineas.set(k, { zona: c.zona ?? "", subFlujo: c.subFlujo, porDia: new Map() });
    const l = lineas.get(k)!;
    l.porDia.set(c.fecha, (l.porDia.get(c.fecha) ?? 0) + Number(c.unidades || 0));
  }
  const sinFila: GrupoConsumo = { nombre: SIN_FILA, filas: [], lineas: [] };
  for (const l of lineas.values()) {
    const porNombre = GRUPOS_CONSUMO.findIndex((g) => g.patron.test(l.subFlujo) || g.patron.test(l.zona));
    (deSubFlujo.get(normaSubFlujo(l.subFlujo)) ?? (porNombre >= 0 ? grupos[porNombre] : sinFila)).lineas.push(l);
  }
  for (const g of [...grupos, sinFila]) g.lineas.sort((a, b) => a.subFlujo.localeCompare(b.subFlujo, "es", { numeric: true }) || a.zona.localeCompare(b.zona));
  return [...grupos, sinFila].filter((g) => g.lineas.length || g.filas.some((f) => f.cuposPorFecha));
}

/**
 * La celda de un grupo o del total: consumo, y debajo su % y su cupo; el color,
 * según lo lleno. Sin consumo ese día, "—" y solo el cupo (menos números que leer).
 */
function CeldaCupo({ unidades, cupo, usado }: { unidades: number | null; cupo: number | null; usado: boolean }) {
  const { porcentaje, nivel } = nivelDe(unidades ?? 0, cupo);
  const sinConsumo = !unidades;
  const titulo = cupo === null ? undefined : `${nf(unidades ?? 0)} de ${nf(cupo)}${porcentaje === null ? (nivel === "lleno" ? ": sin cupo ese día" : "") : ` (${porcentaje} %)`}`;
  const debajo = cupo === null ? null : nivel === "lleno" && porcentaje === null ? "sin cupo" : sinConsumo || porcentaje === null ? `de ${nf(cupo)}` : `${porcentaje}% de ${nf(cupo)}`;
  return (
    <td className={`g12-calor g12-cupo-dia-c ${nivel}${sinConsumo ? " vacio" : ""}${usado ? " usado" : ""}`} title={usado ? `${titulo ?? ""}${titulo ? " · " : ""}Lo usa una fila del G12: es su fecha` : titulo}>
      {sinConsumo ? "—" : nf(unidades!)}
      {debajo && <small>{debajo}</small>}
    </td>
  );
}

/** Despacho domicilio: los consumos del Oracle por grupo, zona, sub-flujo y día, contra el cupo del DD Lima; resaltado, el día que usa cada fila */
function ConsumosOracle({ r, dias, q, foco }: { r: ReporteG12; dias: string[]; q: string; foco: FocoConsumos | null }) {
  // Plegados al entrar (2026-12-14): se ve la fila de cada grupo contra su cupo; sus sub-flujos, al desplegarlo
  const [abiertos, setAbiertos] = useState<Set<string>>(() => new Set(foco?.grupos ?? []));
  const [focoVisto, setFocoVisto] = useState(foco?.n);
  if (foco && foco.n !== focoVisto) {
    setFocoVisto(foco.n);
    setAbiertos((a) => new Set([...a, ...foco.grupos]));
  }
  // Se baja hasta el grupo pedido (o la tabla, si no hay) y se resalta un momento
  const seccion = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!foco) return;
    const t = setTimeout(() => {
      const fila = foco.grupos.length ? seccion.current?.querySelector<HTMLElement>(`tr[data-grupo="${CSS.escape(foco.grupos[0])}"]`) : null;
      (fila ?? seccion.current)?.scrollIntoView({ behavior: "smooth", block: fila ? "center" : "start" });
      const marcadas = foco.grupos.flatMap((g) => [...(seccion.current?.querySelectorAll<HTMLElement>(`tr[data-grupo="${CSS.escape(g)}"]`) ?? [])]);
      marcadas.forEach((m) => m.classList.add("destello"));
      setTimeout(() => marcadas.forEach((m) => m.classList.remove("destello")), 1800);
    }, 150);
    return () => clearTimeout(t);
  }, [foco]);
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
  const usada = new Map<string, string>();
  for (const f of componenteDe(r, "dd_lima")?.filas ?? []) {
    if (f.esTotal || !f.fecha) continue;
    for (const s of f.subFlujosOracle ?? [f.nombre]) usada.set(normaSubFlujo(s), f.fecha);
  }
  const todos = gruposDeConsumo(r);
  const grupos = todos
    .map((g) => ({ ...g, visibles: g.lineas.filter((l) => !q || `${g.nombre} ${l.zona} ${l.subFlujo}`.toLowerCase().includes(q)) }))
    .filter((g) => !q || g.visibles.length);
  // Buscando, todo desplegado: lo que encaja tiene que verse
  const abierto = (g: string) => !!q || abiertos.has(g);
  const todosAbiertos = grupos.every((g) => abierto(g.nombre));
  const alternar = (g: string) =>
    setAbiertos((a) => {
      const b = new Set(a);
      if (b.has(g)) b.delete(g);
      else b.add(g);
      return b;
    });
  const filas = grupos.flatMap((g) => g.visibles);
  const sumaDia = (lineas: LineaConsumo[], d: string) => (lineas.some((l) => l.porDia.has(d)) ? lineas.reduce((t, l) => t + (l.porDia.get(d) ?? 0), 0) : null);
  const cupoDia = (fs: FilaG12[], d: string) => {
    const con = fs.filter((f) => f.cuposPorFecha && d in f.cuposPorFecha);
    return con.length ? con.reduce((t, f) => t + f.cuposPorFecha![d], 0) : null;
  };
  const todasLasFilas = todos.flatMap((g) => g.filas);
  const todasLasLineas = todos.flatMap((g) => g.lineas);
  const maximo = Math.max(1, ...filas.flatMap((l) => [...l.porDia.values()]));
  return (
    <section ref={seccion} className="bloque g12-tarjeta g12-naranja g12-consumos">
      <div className="dias-cab">
        <h3>
          Consumos del Oracle <span className="etiqueta neutra">{filas.length}</span>
          {!q && grupos.length > 0 && (
            <button type="button" className="btn fantasma chico" style={{ marginLeft: 8 }} onClick={() => setAbiertos(todosAbiertos ? new Set() : new Set(grupos.map((g) => g.nombre)))}>
              {todosAbiertos ? "Plegar todo" : "Desplegar todo"}
            </button>
          )}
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
          {typeof o.filas === "number" ? ` · ${nf(o.filas)} filas` : ""} · <span className="g12-usado-muestra" /> el día que usa cada fila del G12 · en cada grupo, su consumo contra el cupo del DD Lima: <span className="g12-cupo-muestra alto" /> desde el {UMBRAL_ALTO} %, <span className="g12-cupo-muestra lleno" /> lleno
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
                {grupos.map((g) => (
                  <Fragment key={g.nombre}>
                    <tr
                      data-grupo={g.nombre}
                      className={`g12-consumo-grupo${abierto(g.nombre) ? " abierto" : ""}`}
                      onClick={() => !q && alternar(g.nombre)}
                      aria-expanded={abierto(g.nombre)}
                      title={q ? undefined : abierto(g.nombre) ? "Plegar sus sub-flujos" : `Ver sus ${g.lineas.length} sub-flujo(s)`}
                    >
                      <td className="g12-fija">
                        <Icono nombre="abajo" estilo={{ width: 13, height: 13, marginRight: 6, verticalAlign: -2, transform: abierto(g.nombre) ? "none" : "rotate(-90deg)", transition: "transform .15s" }} />
                        <b>{g.nombre}</b>
                        {!abierto(g.nombre) && g.lineas.length > 0 && <span className="tenue"> · {g.lineas.length}</span>}
                      </td>
                      <td className="tenue" title={g.filas.length ? `Su cupo: el de ${g.filas.map((f) => f.nombre).join(" + ")}` : undefined}>
                        {g.filas.some((f) => f.cuposPorFecha) ? `Cupo: ${g.filas.map((f) => f.nombre).join(" + ")}` : g.nombre === SIN_FILA ? "Ninguna fila del DD Lima lo suma" : "Sin cupo a mano para este grupo"}
                      </td>
                      {dias.map((d) => (
                        <CeldaCupo key={d} unidades={sumaDia(g.lineas, d)} cupo={cupoDia(g.filas, d)} usado={g.filas.some((f) => f.fecha === d)} />
                      ))}
                    </tr>
                    {(abierto(g.nombre) ? g.visibles : []).map((l) => {
                      const suya = usada.get(normaSubFlujo(l.subFlujo));
                      return (
                        <tr key={`${l.zona}|${l.subFlujo}`} className="g12-consumo-linea">
                          <td className="g12-fija">{l.zona || "—"}</td>
                          <td>{l.subFlujo}</td>
                          {dias.map((d) => {
                            const u = l.porDia.get(d);
                            return (
                              <td key={d} className={`g12-calor${u === undefined ? " nada" : ""}${d === suya ? " usado" : ""}`} style={{ ["--q" as string]: `${u === undefined ? 0 : Math.min(45, Math.round((u / maximo) * 45))}%` }} title={d === suya ? "Lo usa la fila del G12: es su fecha" : undefined}>
                                {u === undefined ? "—" : nf(u)}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </Fragment>
                ))}
                <tr className="total">
                  <td className="g12-fija">TOTAL</td>
                  <td className="tenue">{todasLasFilas.some((f) => f.cuposPorFecha) ? "Contra el cupo de todas las filas" : ""}</td>
                  {dias.map((d) => (
                    <CeldaCupo key={d} unidades={sumaDia(todasLasLineas, d)} cupo={cupoDia(todasLasFilas, d)} usado={false} />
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
