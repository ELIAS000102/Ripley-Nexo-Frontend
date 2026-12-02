"use client";

import { useMemo, useState } from "react";
import { useAlCambiar } from "@/hooks/use-al-cambiar";
import { createPortal } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { Desplegable, Segmento } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { useNotificar } from "@/componentes/notas";
import { usePreguntar } from "@/componentes/preguntar";
import { Paginacion } from "@/componentes/capacidad/tabla-dias";
import { usePais } from "@/hooks/use-pais";
import { masivo, type AgendaMasiva, type FiltroMasivo } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { limpiar, nf } from "@/lib/formato";

/*
 * Activación masiva: todas las agendas de un método de entrega y un tipo de
 * servicio, desde los orígenes de stock elegidos. Cada fila se guarda sola; con
 * las casillas se eligen varias y se cambian juntas desde la barra de abajo.
 */

export default function PaginaMasivo() {
  const { pais } = usePais();
  return <Masivo key={pais} pais={pais} />;
}

type Cambio3 = "igual" | "si" | "no";

function Masivo({ pais }: { pais: Pais }) {
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const metodos = useQuery({ queryKey: ["masivo-metodos", pais], queryFn: () => masivo.metodos(pais) });
  const origenes = useQuery({ queryKey: ["masivo-origenes", pais], queryFn: () => masivo.origenes(pais) });
  const [metodo, setMetodo] = useState<string | null>(null);
  const [servicio, setServicio] = useState<string | null>(null);
  const [elegidos, setElegidos] = useState<string[] | null>(null);
  const [filtro, setFiltro] = useState<FiltroMasivo | null>(null);
  const [agendas, setAgendas] = useState<AgendaMasiva[] | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [buscar, setBuscar] = useState("");
  const [fEstado, setFEstado] = useState("");
  const [fCheckout, setFCheckout] = useState("");
  const [porPagina, setPorPagina] = useState(20);
  const [pagina, setPagina] = useState(1);
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set());
  const [grupo, setGrupo] = useState<{ estado: Cambio3; checkout: Cambio3 }>({ estado: "igual", checkout: "igual" });
  const [aplicando, setAplicando] = useState(false);

  const listaMetodos = metodos.data ?? [];
  const m = listaMetodos.find((x) => x.code === metodo);
  const servicios = m?.servicios ?? [];
  const deOrigen = elegidos ?? (origenes.data ?? []).map((o) => o.code);
  const listo = !!metodo && !!servicio && deOrigen.length > 0;

  const consultar = async () => {
    if (!listo) return;
    const f = { deliveryCode: metodo!, serviceCode: servicio!, origenes: deOrigen, pais };
    setCargando(true);
    setError(null);
    try {
      const r = await masivo.consultar(f);
      setFiltro(f);
      setAgendas([...r.agendas].sort((a, b) => `${a.opl}`.localeCompare(`${b.opl}`, "es")));
      setMarcadas(new Set());
      setPagina(1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCargando(false);
    }
  };

  const visibles = useMemo(() => {
    const q = limpiar(buscar.trim());
    return (agendas ?? []).filter(
      (a) =>
        (!fEstado || (fEstado === "activo" ? a.isActive : !a.isActive)) &&
        (!fCheckout || (fCheckout === "si" ? a.enabledForCheckout : !a.enabledForCheckout)) &&
        (!q || limpiar(`${a.opl} ${a.agenda} ${a.zona} ${a.typeOfService}`).includes(q)),
    );
  }, [agendas, buscar, fEstado, fCheckout]);
  // Con otros filtros se vuelve a la primera página (al volver al apartado, no)
  useAlCambiar([buscar, fEstado, fCheckout, porPagina], () => setPagina(1));
  const total = Math.max(1, Math.ceil(visibles.length / porPagina));
  const desde = (pagina - 1) * porPagina;
  const pag = visibles.slice(desde, desde + porPagina);
  const todasMarcadas = pag.length > 0 && pag.every((a) => marcadas.has(a.mainRouteId));

  const actualizarLocal = (cambios: { mainRouteId: string; isActive?: boolean; enabledForCheckout?: boolean }[]) =>
    setAgendas((l) => l?.map((a) => {
      const c = cambios.find((x) => x.mainRouteId === a.mainRouteId);
      return c ? { ...a, isActive: c.isActive ?? a.isActive, enabledForCheckout: c.enabledForCheckout ?? a.enabledForCheckout } : a;
    }) ?? null);

  const aplicarGrupo = async () => {
    const cambios = [...marcadas].map((mainRouteId) => ({
      mainRouteId,
      ...(grupo.estado !== "igual" ? { isActive: grupo.estado === "si" } : {}),
      ...(grupo.checkout !== "igual" ? { enabledForCheckout: grupo.checkout === "si" } : {}),
    }));
    const que = [grupo.estado !== "igual" && (grupo.estado === "si" ? "activarlas" : "desactivarlas"), grupo.checkout !== "igual" && (grupo.checkout === "si" ? "habilitarlas en checkout" : "sacarlas del checkout")].filter(Boolean).join(" y ");
    if (!(await preguntar("Confirmar el cambio en bloque", [`Se van a modificar ${cambios.length} agenda(s) en Ripley: ${que}.`], { si: "Aplicar", peligro: grupo.estado === "no" }))) return;
    setAplicando(true);
    try {
      const r = await masivo.actualizar(filtro!, cambios);
      actualizarLocal(cambios);
      notificar(`${r.modificadas} de ${r.enviadas} agendas modificadas`, "Ya están así en Ripley.", r.modificadas === r.enviadas ? "bien" : "alerta");
      setMarcadas(new Set());
      setGrupo({ estado: "igual", checkout: "igual" });
    } catch (e) {
      notificar("No se aplicó el cambio en bloque", (e as Error).message, "mal");
    } finally {
      setAplicando(false);
    }
  };

  const activas = (agendas ?? []).filter((a) => a.isActive).length;
  const enCheckout = (agendas ?? []).filter((a) => a.enabledForCheckout).length;

  return (
    <>
      <div className="cabecera">
        <div>
          <h1>Activación masiva</h1>
          <p>Activar o desactivar agendas, y habilitarlas en el checkout, por método de entrega y tipo de servicio.</p>
        </div>
      </div>
      <form className="bloque filtros" style={{ gridTemplateColumns: "1fr 1fr minmax(0, 1.6fr) auto" }} onSubmit={(e) => (e.preventDefault(), consultar())}>
        <div className="campo">
          <label htmlFor="m-metodo">Método de entrega</label>
          <Desplegable
            id="m-metodo"
            valor={metodo}
            vacio={metodos.isLoading ? "Cargando…" : "Elige uno"}
            onCambio={(v) => {
              setMetodo(v);
              setServicio(null);
            }}
            opciones={listaMetodos.map((x) => ({ valor: x.code, cod: x.code, texto: x.nombre }))}
          />
        </div>
        <div className="campo">
          <label htmlFor="m-servicio">Tipo de servicio</label>
          <Desplegable id="m-servicio" valor={servicio} deshabilitado={!servicios.length} vacio={metodo ? "Elige uno" : "Elige un método"} onCambio={setServicio} opciones={servicios.map((x) => ({ valor: x.code, cod: x.code, texto: x.nombre }))} />
        </div>
        <div className="campo">
          <label>Orígenes de stock</label>
          <div className="chips-filtro" role="group" aria-label="Orígenes de stock">
            {(origenes.data ?? []).map((o) => {
              const on = deOrigen.includes(o.code);
              return (
                <button type="button" key={o.code} className="jornada" aria-pressed={on} onClick={() => setElegidos(on ? deOrigen.filter((x) => x !== o.code) : [...deOrigen, o.code])}>
                  {on && <Icono nombre="check" estilo={{ width: 13, height: 13 }} />}
                  {o.nombre}
                </button>
              );
            })}
            {origenes.isLoading && <span className="tenue">Cargando…</span>}
          </div>
        </div>
        <button className="btn primario" style={{ height: 38 }} disabled={!listo || cargando}>
          {cargando ? "Consultando…" : "Consultar"}
        </button>
      </form>

      {(error || metodos.error) && (
        <div className="aviso-linea error" role="alert">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{error ?? (metodos.error as Error).message}</span>
        </div>
      )}
      {!agendas && !error && (
        <div className="aviso-linea">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{cargando ? "Consultando las agendas…" : "Elige método, servicio y al menos un origen, y consulta."}</span>
        </div>
      )}

      {agendas && (
        <>
          <div className="agenda-cab">
            <div className="datos-agenda">
              <div>
                <span>Combinación</span>
                <strong>
                  {filtro?.deliveryCode} · {filtro?.serviceCode}
                </strong>
              </div>
              <div>
                <span>Orígenes</span>
                <strong>{(origenes.data ?? []).filter((o) => filtro?.origenes.includes(o.code)).map((o) => o.nombre).join(", ")}</strong>
              </div>
            </div>
            <div className="kpis">
              <div className="kpi">
                <span>Agendas</span>
                <b>{nf(agendas.length)}</b>
              </div>
              <div className="kpi" style={{ ["--k" as string]: "var(--bien)" }}>
                <span>Activas</span>
                <b>{nf(activas)}</b>
                <small>de {nf(agendas.length)}</small>
              </div>
              <div className="kpi" style={{ ["--k" as string]: "var(--tenue)" }}>
                <span>En checkout</span>
                <b>{nf(enCheckout)}</b>
                <small>de {nf(agendas.length)}</small>
              </div>
            </div>
          </div>

          <section className="bloque">
            <div className="dias-cab">
              <h3>Agendas que coinciden</h3>
              <div className="g12-herramientas">
                <div className="control" style={{ width: 260 }}>
                  <Icono nombre="buscar" />
                  <input placeholder="Filtra por OPL, agenda o zona" value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Filtrar agendas" />
                </div>
                <div style={{ width: 170 }}>
                  <Desplegable valor={fEstado} onCambio={setFEstado} opciones={[{ valor: "", texto: "Estado: todos" }, { valor: "activo", texto: "Solo activas" }, { valor: "inactivo", texto: "Solo inactivas" }]} />
                </div>
                <div style={{ width: 190 }}>
                  <Desplegable valor={fCheckout} onCambio={setFCheckout} opciones={[{ valor: "", texto: "Checkout: todos" }, { valor: "si", texto: "En checkout" }, { valor: "no", texto: "Fuera del checkout" }]} />
                </div>
              </div>
            </div>
            {agendas.length ? (
              <div className="g12-desliza">
                <table className="dias tabla-config">
                  <thead>
                    <tr>
                      <th className="col-check">
                        <button
                          className="casilla"
                          role="checkbox"
                          aria-checked={todasMarcadas ? "true" : pag.some((a) => marcadas.has(a.mainRouteId)) ? "mixed" : "false"}
                          aria-label="Elegir todas las de la página"
                          onClick={() => {
                            const n = new Set(marcadas);
                            pag.forEach((a) => (todasMarcadas ? n.delete(a.mainRouteId) : n.add(a.mainRouteId)));
                            setMarcadas(n);
                          }}
                        />
                      </th>
                      <th>OPL</th>
                      <th>Agenda</th>
                      <th>Zona</th>
                      <th>Servicio</th>
                      <th>Estado</th>
                      <th>Checkout</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {pag.map((a) => (
                      <FilaMasiva
                        key={`${a.mainRouteId}-${a.isActive}-${a.enabledForCheckout}`}
                        a={a}
                        marcada={marcadas.has(a.mainRouteId)}
                        onMarcar={() => {
                          const n = new Set(marcadas);
                          if (n.has(a.mainRouteId)) n.delete(a.mainRouteId);
                          else n.add(a.mainRouteId);
                          setMarcadas(n);
                        }}
                        onGuardar={async (c) => {
                          await masivo.actualizar(filtro!, [c]);
                          actualizarLocal([c]);
                        }}
                      />
                    ))}
                    {!pag.length && (
                      <tr>
                        <td colSpan={8} className="vacio-celda">
                          Ninguna agenda con esos filtros.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="vacio" style={{ padding: "32px 16px" }}>
                <h2>Ninguna agenda coincide</h2>
                <p>Prueba con otro servicio o con más orígenes de stock.</p>
              </div>
            )}
            <div className="paginas">
              <label>Filas</label>
              <Desplegable mini valor={String(porPagina)} ancho={90} onCambio={(v) => setPorPagina(+v)} opciones={[10, 20, 50, 100].map((n) => ({ valor: String(n), texto: String(n) }))} />
              <span>
                {visibles.length ? desde + 1 : 0} a {Math.min(desde + porPagina, visibles.length)} de {visibles.length}
              </span>
              <span className="espacio" />
              <Paginacion pagina={pagina} total={total} onIr={setPagina} />
            </div>
          </section>
        </>
      )}

      {typeof document !== "undefined" &&
        createPortal(
          <div className={`barra-grupo barra-masiva${marcadas.size ? "" : " cerrado"}`} role="region" aria-label="Agendas elegidas">
            <span className="bg-cuenta">
              <b>{marcadas.size}</b> {marcadas.size === 1 ? "agenda" : "agendas"}
            </span>
            <span className="bg-et">Estado</span>
            <Segmento
              valor={grupo.estado}
              onCambio={(x) => setGrupo({ ...grupo, estado: x })}
              opciones={[
                { valor: "igual", texto: "Igual" },
                { valor: "si", texto: "Activar" },
                { valor: "no", texto: "Desactivar" },
              ]}
            />
            <span className="bg-et">Checkout</span>
            <Segmento
              valor={grupo.checkout}
              onCambio={(x) => setGrupo({ ...grupo, checkout: x })}
              opciones={[
                { valor: "igual", texto: "Igual" },
                { valor: "si", texto: "Habilitar" },
                { valor: "no", texto: "Quitar" },
              ]}
            />
            <button className="btn primario chico" disabled={aplicando || (grupo.estado === "igual" && grupo.checkout === "igual")} onClick={aplicarGrupo}>
              {aplicando ? <span className="giro-chico" /> : null}
              Aplicar
            </button>
            <button className="btn icono chico" aria-label="Soltar la selección" onClick={() => setMarcadas(new Set())}>
              <Icono nombre="cerrar" />
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}

function FilaMasiva({ a, marcada, onMarcar, onGuardar }: { a: AgendaMasiva; marcada: boolean; onMarcar: () => void; onGuardar: (c: { mainRouteId: string; isActive: boolean; enabledForCheckout: boolean }) => Promise<void> }) {
  const notificar = useNotificar();
  const [activo, setActivo] = useState(a.isActive);
  const [checkout, setCheckout] = useState(a.enabledForCheckout);
  const [guardando, setGuardando] = useState(false);
  const sucia = activo !== a.isActive || checkout !== a.enabledForCheckout;
  return (
    <tr className={`${marcada ? "elegida" : ""} ${sucia ? "sucia" : ""}`}>
      <td className="col-check">
        <button className="casilla" role="checkbox" aria-checked={marcada} aria-label={`Elegir ${a.agenda}`} onClick={onMarcar} />
      </td>
      <td>
        <b className="peso">{a.opl}</b>
      </td>
      <td>{a.agenda}</td>
      <td className="tenue-celda">{a.zona}</td>
      <td>
        <span className="op-cod">{a.typeOfService}</span>
      </td>
      <td style={{ width: 150 }}>
        <Desplegable mini valor={String(activo)} ancho={140} onCambio={(v) => setActivo(v === "true")} opciones={[{ valor: "true", texto: "Activa" }, { valor: "false", texto: "Inactiva" }]} />
      </td>
      <td style={{ width: 120 }}>
        <Desplegable mini valor={String(checkout)} ancho={110} onCambio={(v) => setCheckout(v === "true")} opciones={[{ valor: "true", texto: "Sí" }, { valor: "false", texto: "No" }]} />
      </td>
      <td className="acc">
        <button
          className="btn primario chico"
          disabled={!sucia || guardando}
          onClick={async () => {
            setGuardando(true);
            try {
              await onGuardar({ mainRouteId: a.mainRouteId, isActive: activo, enabledForCheckout: checkout });
              notificar("Agenda guardada en Ripley", a.agenda);
            } catch (e) {
              notificar("No se pudo guardar", (e as Error).message, "mal");
            } finally {
              setGuardando(false);
            }
          }}
        >
          {guardando ? <span className="giro-chico" /> : null}
          Guardar
        </button>
      </td>
    </tr>
  );
}
