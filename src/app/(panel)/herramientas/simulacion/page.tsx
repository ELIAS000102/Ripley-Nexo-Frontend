"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Buscador, Desplegable, SelectorFecha, type Sugerencia } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { useAltoDisponible } from "@/hooks/use-alto-disponible";
import { usePais } from "@/hooks/use-pais";
import { simulacion, type OpcionSimulacion, type ResultadoSimulacion } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { aFechaSimulacion, hoyIso } from "@/lib/fechas";

/*
 * Simulación: cuándo llegaría un pedido. A la izquierda se arma el pedido
 * (producto, entrega, destino y venta), quieto; a la derecha, una
 * tarjeta por tipo de servicio con sus fechas para elegir y, de la elegida, el
 * día en grande y el recorrido del paquete, que una camioneta recorre hasta
 * dejarlo en el destino.
 *
 * El tipo de servicio y la sucursal de stock son opcionales: sin ellos Ripley
 * devuelve todos los servicios del método y decide de dónde sale el stock.
 */

export default function PaginaSimulacion() {
  const { pais } = usePais();
  return <Simulacion key={pais} pais={pais} />;
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const horaAhora = () => new Date().toTimeString().slice(0, 5);
const unir = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} y ${l.at(-1)}`);

/**
 * El pedido cabe siempre en la pantalla, sin desplazarse: si no entra, pasa a
 * una versión compacta (controles más bajos, menos aire) y, si aun así no
 * entra, a una más compacta. Al cambiar el tamaño de la ventana se vuelve a
 * probar desde la normal.
 */
function useCabeEnPantalla() {
  const ref = useRef<HTMLFormElement>(null);
  const [nivel, setNivel] = useState(0);
  const [vuelta, setVuelta] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && nivel < 2 && el.scrollHeight > el.clientHeight + 1) setNivel(nivel + 1);
  }, [nivel, vuelta]);
  useLayoutEffect(() => {
    const otraVez = () => {
      setNivel(0);
      setVuelta((v) => v + 1);
    };
    addEventListener("resize", otraVez);
    return () => removeEventListener("resize", otraVez);
  }, []);
  return { ref, clase: ["", " compacto", " compacto muy-compacto"][nivel] };
}

function Simulacion({ pais }: { pais: Pais }) {
  const pagina = useAltoDisponible();
  const pedido = useCabeEnPantalla();
  const [metodo, setMetodo] = useState<string | null>(null);
  const [servicio, setServicio] = useState("");
  const [almacen, setAlmacen] = useState<Sugerencia | null>(null);
  const [opl, setOpl] = useState<Sugerencia | null>(null);
  const [region, setRegion] = useState<string | null>(null);
  const [provincia, setProvincia] = useState<string | null>(null);
  const [distrito, setDistrito] = useState<string | null>(null);
  const [sku, setSku] = useState<Sugerencia | null>(null);
  const [cantidad, setCantidad] = useState("1");
  const [fecha, setFecha] = useState(hoyIso);
  const [hora, setHora] = useState(horaAhora);
  // Perú va de Departamento a Provincia y Distrito; Chile, de la Región a la Comuna
  const chile = pais === "CL";

  const metodos = useQuery({ queryKey: ["sim-metodos", pais], queryFn: () => simulacion.metodos(pais), staleTime: 3600_000 });
  const regiones = useQuery({ queryKey: ["sim-regiones", pais], queryFn: () => simulacion.regiones(pais), staleTime: 3600_000 });
  const provincias = useQuery({ queryKey: ["sim-provincias", pais, region], queryFn: () => simulacion.provincias(region!, pais), enabled: !!region && !chile, staleTime: 3600_000 });
  const distritos = useQuery({
    queryKey: ["sim-distritos", pais, region, chile ? null : provincia],
    queryFn: () => simulacion.distritos(region!, chile ? null : provincia, pais),
    enabled: !!region && (chile || !!provincia),
    staleTime: 3600_000,
  });

  const buscarAlmacen = useCallback(async (q: string) => (await simulacion.almacenes(q, pais)).map((a) => ({ valor: a.id, cod: a.code, texto: a.nombre })), [pais]);
  const buscarOpl = useCallback(async (q: string) => (await simulacion.opl(q, pais)).map((o) => ({ valor: o.id, cod: o.code, texto: o.nombre })), [pais]);
  const buscarSku = useCallback(async (q: string) => (await simulacion.sku(q, pais)).map((s) => ({ valor: String(s.sku), cod: String(s.sku), texto: s.nombre })), [pais]);

  const serviciosDelMetodo = metodos.data?.find((m) => m.code === metodo)?.servicios ?? [];
  const nombresServicio = Object.fromEntries((metodos.data ?? []).flatMap((m) => m.servicios.map((s) => [s.code, s.nombre])));
  const horaValida = !hora || HORA.test(hora);
  const falta = [!sku && "SKU", !metodo && "método", !opl && "punto de entrega", !distrito && (chile ? "comuna" : "distrito")].filter(Boolean) as string[];
  const listo = !falta.length && horaValida;

  const simular = useMutation({
    mutationFn: () =>
      simulacion.simular({
        pais,
        deliveryMethod: metodo!,
        // Los opcionales viajan solo si se eligieron: vacíos significan «resuélvelo tú»
        typeOfServiceCode: servicio || undefined,
        warehouseId: almacen?.valor,
        courierId: opl!.valor,
        regionId: region!,
        communeId: distrito!,
        products: [{ sku: Number(sku!.valor), quantity: Math.max(1, Number(cantidad) || 1) }],
        date: fecha ? aFechaSimulacion(fecha) : undefined,
        hour: hora || undefined,
      }),
  });

  const catalogoError = (metodos.error ?? regiones.error ?? provincias.error ?? distritos.error) as Error | null;

  return (
    <>
      <div className="cabecera">
        <div>
          <h1>Simulación</h1>
          <p>Cuándo llegaría un pedido: arma el pedido y mira el día de entrega y el camino que recorre.</p>
        </div>
      </div>

      <div className="sim-pagina" ref={pagina}>
        <form
          ref={pedido.ref}
          className={`bloque sim-form${pedido.clase}`}
          onSubmit={(e) => {
            e.preventDefault();
            if (listo) simular.mutate();
          }}
        >
          <fieldset className="sim-grupo">
            <legend>
              <span className="sim-grupo-n">1</span>Producto
            </legend>
            <div className="sim-fila sim-fila-sku">
              <div className="campo">
                <label htmlFor="s-sku">SKU</label>
                <Buscador id="s-sku" elegido={sku} buscar={buscarSku} minimo={3} placeholder="2013435160001" onElegir={setSku} />
              </div>
              <div className="campo">
                <label htmlFor="s-cantidad">Cantidad</label>
                <div className="control">
                  <input id="s-cantidad" inputMode="numeric" value={cantidad} onChange={(e) => setCantidad(e.target.value.replace(/\D/g, "").slice(0, 4))} onBlur={() => !Number(cantidad) && setCantidad("1")} />
                </div>
              </div>
            </div>
          </fieldset>

          <fieldset className="sim-grupo">
            <legend>
              <span className="sim-grupo-n">2</span>Entrega
            </legend>
            <div className="sim-fila">
              <div className="campo">
                <label htmlFor="s-metodo">Método</label>
                <Desplegable
                  id="s-metodo"
                  valor={metodo}
                  deshabilitado={!metodos.data?.length}
                  vacio={metodos.isLoading ? "Cargando…" : "Elige uno"}
                  opciones={(metodos.data ?? []).map((m) => ({ valor: m.code, cod: m.code, texto: m.nombre }))}
                  onCambio={(v) => {
                    setMetodo(v);
                    setServicio("");
                  }}
                />
              </div>
              <div className="campo">
                <label htmlFor="s-servicio">
                  Servicio <span className="tenue">(opcional)</span>
                </label>
                <Desplegable
                  id="s-servicio"
                  valor={metodo ? servicio : null}
                  deshabilitado={!metodo}
                  vacio="Elige un método"
                  opciones={[{ valor: "", texto: "Todos los del método" }, ...serviciosDelMetodo.map((s) => ({ valor: s.code, cod: s.code, texto: s.nombre }))]}
                  onCambio={setServicio}
                />
              </div>
            </div>
            <div className="campo">
              <label htmlFor="s-opl">Punto de entrega</label>
              <Buscador id="s-opl" elegido={opl} buscar={buscarOpl} minimo={1} placeholder="20021 o el nombre" onElegir={setOpl} />
            </div>
            <div className="campo">
              <div className="campo-cab">
                <label htmlFor="s-almacen">
                  Sucursal de stock <span className="tenue">(opcional)</span>
                </label>
                {almacen && (
                  <button type="button" className="enlace-mini" onClick={() => setAlmacen(null)}>
                    Quitar
                  </button>
                )}
              </div>
              <Buscador id="s-almacen" elegido={almacen} buscar={buscarAlmacen} minimo={1} placeholder="La decide Ripley" onElegir={setAlmacen} />
            </div>
          </fieldset>

          <fieldset className="sim-grupo">
            <legend>
              <span className="sim-grupo-n">3</span>Destino
            </legend>
            {chile ? (
              <div className="sim-fila">
                <div className="campo">
                  <label htmlFor="s-region">Región</label>
                  <Desplegable
                    id="s-region"
                    valor={region}
                    deshabilitado={!regiones.data?.length}
                    vacio={regiones.isLoading ? "Cargando…" : "Elige una"}
                    opciones={(regiones.data ?? []).map((r) => ({ valor: r.id, texto: r.nombre }))}
                    onCambio={(v) => {
                      setRegion(v);
                      setDistrito(null);
                    }}
                  />
                </div>
                <div className="campo">
                  <label htmlFor="s-distrito">Comuna</label>
                  <Desplegable
                    id="s-distrito"
                    valor={distrito}
                    deshabilitado={!distritos.data?.length}
                    vacio={distritos.isLoading ? "Cargando…" : region ? "Elige una" : "—"}
                    opciones={(distritos.data ?? []).map((d) => ({ valor: d.id, texto: d.nombre }))}
                    onCambio={setDistrito}
                  />
                </div>
              </div>
            ) : (
              <>
            <div className="campo">
              <label htmlFor="s-region">Departamento</label>
              <Desplegable
                id="s-region"
                valor={region}
                deshabilitado={!regiones.data?.length}
                vacio={regiones.isLoading ? "Cargando…" : "Elige uno"}
                opciones={(regiones.data ?? []).map((r) => ({ valor: r.id, texto: r.nombre }))}
                onCambio={(v) => {
                  setRegion(v);
                  setProvincia(null);
                  setDistrito(null);
                }}
              />
            </div>
            <div className="sim-fila">
              <div className="campo">
                <label htmlFor="s-provincia">Provincia</label>
                <Desplegable
                  id="s-provincia"
                  valor={provincia}
                  deshabilitado={!provincias.data?.length}
                  vacio={provincias.isLoading ? "Cargando…" : region ? "Elige una" : "—"}
                  opciones={(provincias.data ?? []).map((p) => ({ valor: p.id, texto: p.nombre }))}
                  onCambio={(v) => {
                    setProvincia(v);
                    setDistrito(null);
                  }}
                />
              </div>
              <div className="campo">
                <label htmlFor="s-distrito">Distrito</label>
                <Desplegable
                  id="s-distrito"
                  valor={distrito}
                  deshabilitado={!distritos.data?.length}
                  vacio={distritos.isLoading ? "Cargando…" : provincia ? "Elige uno" : "—"}
                  opciones={(distritos.data ?? []).map((d) => ({ valor: d.id, texto: d.nombre }))}
                  onCambio={setDistrito}
                />
              </div>
            </div>
              </>
            )}
          </fieldset>

          <fieldset className="sim-grupo">
            <legend>
              <span className="sim-grupo-n">4</span>Venta
            </legend>
            <div className="sim-fila">
              <div className="campo">
                <label htmlFor="s-fecha">Fecha</label>
                <SelectorFecha id="s-fecha" valor={fecha} onCambio={setFecha} />
              </div>
              <div className="campo">
                <label htmlFor="s-hora">Hora</label>
                <div className={`control${horaValida ? "" : " malo"}`}>
                  <input
                    id="s-hora"
                    inputMode="numeric"
                    placeholder="HH:MM"
                    maxLength={5}
                    value={hora}
                    onChange={(e) => {
                      let t = e.target.value.replace(/[^\d:]/g, "");
                      if (/^\d{3,4}$/.test(t)) t = `${t.slice(0, 2)}:${t.slice(2)}`;
                      setHora(t);
                    }}
                  />
                </div>
              </div>
            </div>
          </fieldset>

          <div className="sim-form-pie">
            <span className={`sim-falta${listo ? " listo" : ""}`}>{!horaValida ? "La hora va como HH:MM." : falta.length ? `Falta ${unir(falta)}.` : "Todo listo."}</span>
            <button className="btn primario sim-boton" disabled={!listo || simular.isPending} title={falta.length ? `Falta ${unir(falta)}` : undefined}>
              {simular.isPending ? (
                <>
                  <span className="giro-chico" />
                  Simulando…
                </>
              ) : (
                <>
                  <Icono nombre="simular" />
                  Simular entrega
                </>
              )}
            </button>
          </div>
        </form>

        <div className="sim-salida" aria-live="polite">
          {catalogoError && <Aviso tono="error">{catalogoError.message}</Aviso>}
          {simular.isPending ? (
            <CargaEntrega />
          ) : simular.error ? (
            <Aviso tono="error">{(simular.error as Error).message}</Aviso>
          ) : simular.data ? (
            <Resultado key={simular.submittedAt} r={simular.data} nombres={nombresServicio} />
          ) : (
            <Inicio />
          )}
        </div>
      </div>
    </>
  );
}

function Aviso({ tono, children }: { tono?: "error" | "alerta"; children: React.ReactNode }) {
  return (
    <div className={`aviso-linea${tono ? ` ${tono}` : ""}`} role={tono === "error" ? "alert" : undefined}>
      <Icono nombre="info" estilo={{ width: 16 }} />
      <span>{children}</span>
    </div>
  );
}

/* ───────── Dibujos ───────── */

/** La camioneta de reparto: la caja con la franja de la marca y la cabina */
function Camioneta() {
  return (
    <svg className="sim-camioneta" viewBox="0 0 56 32" aria-hidden="true">
      <rect className="caja" x="1" y="3" width="33" height="20" rx="3" />
      <rect className="franja" x="1" y="15" width="33" height="3" />
      <path className="cabina" d="M35 9h9.5a3 3 0 0 1 2.6 1.5l4.4 7.6c.3.5.5 1.1.5 1.7V23a2 2 0 0 1-2 2H35z" />
      <path className="ventana" d="M38 12h6.2l3.2 5.6H38z" />
      <g className="rueda">
        <circle cx="11" cy="25" r="4.5" />
        <circle className="centro" cx="11" cy="25" r="1.6" />
      </g>
      <g className="rueda">
        <circle cx="43" cy="25" r="4.5" />
        <circle className="centro" cx="43" cy="25" r="1.6" />
      </g>
    </svg>
  );
}

/** El destino: un marcador con la caja dentro */
function Destino() {
  return (
    <svg className="sim-destino" viewBox="0 0 28 36" aria-hidden="true">
      <path className="pin" d="M14 1C7 1 1.5 6.4 1.5 13.3 1.5 22.5 14 35 14 35s12.5-12.5 12.5-21.7C26.5 6.4 21 1 14 1z" />
      <path className="paquete" d="M8.5 10.5 14 7.8l5.5 2.7v6L14 19.2l-5.5-2.7z" />
      <path className="cinta" d="M8.5 10.5 14 13.2l5.5-2.7M14 13.2v6" />
    </svg>
  );
}

/** Antes de simular: la camioneta esperando al pie del camino */
function Inicio() {
  return (
    <div className="bloque sim-vacio">
      <div className="sim-escena quieta" aria-hidden="true">
        <span className="sim-camino" />
        <Camioneta />
        <Destino />
      </div>
      <h2>Arma el pedido y simula la entrega</h2>
      <p>Verás el día en que llegaría, por qué servicio y el camino que recorre, de la sucursal de stock al punto de entrega.</p>
    </div>
  );
}

/** Mientras Ripley responde: la camioneta en marcha */
function CargaEntrega() {
  return (
    <div className="bloque sim-vacio sim-cargando" role="status">
      <div className="sim-escena" aria-hidden="true">
        <span className="sim-camino" />
        <span className="sim-viento" />
        <Camioneta />
        <Destino />
      </div>
      <h2>Simulando la entrega…</h2>
      <p>Ripley calcula las agendas, las reglas del cálculo y el recorrido del pedido.</p>
    </div>
  );
}

/* ───────── Resultado ───────── */

const DIAS = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const DIAS_LARGOS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES_CORTOS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

/**
 * Un día de Ripley ("2026-12-03T00:00:00Z", "03/12/2026" o "03-12-2026") como
 * fecha local de ese mismo día: Ripley manda los días a las 00:00Z, y pasarlos
 * a la hora de Lima los movería al día anterior.
 */
function dia(v: string | null | undefined): Date | null {
  const t = String(v ?? "").trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/.exec(t);
  if (m) return new Date(+m[3], +m[2] - 1, +m[1]);
  return null;
}
const horaDe = (v: string | null | undefined) => /T(\d{2}:\d{2})/.exec(String(v ?? ""))?.[1] ?? null;
const diaCorto = (d: Date | null) => (d ? `${DIAS[d.getDay()]} ${d.getDate()} ${MESES_CORTOS[d.getMonth()]}` : "—");
const diaLargo = (d: Date) => `${DIAS_LARGOS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`;
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

interface Opcion {
  o: OpcionSimulacion;
  entrega: Date | null;
}
/** Un tipo de servicio con todas sus fechas, de la primera a la última */
interface Grupo {
  servicio: string;
  nombre: string | null;
  donde: string;
  opciones: Opcion[];
}
const tiempo = (d: Date | null) => d?.getTime() ?? Infinity;

/** Lo que devolvió Ripley: una tarjeta por tipo de servicio (el que llega antes, primero) y, dentro, sus fechas */
function Resultado({ r, nombres }: { r: ResultadoSimulacion; nombres: Record<string, string> }) {
  const grupos: Grupo[] = r.resultados
    .filter((x) => x.opciones.length)
    .map((x) => ({
      servicio: x.typeOfService,
      nombre: nombres[x.typeOfService] ?? null,
      donde: [x.agenda, x.zona].filter(Boolean).join(" · "),
      opciones: x.opciones.map((o) => ({ o, entrega: dia(o.fechaEntrega) })).sort((a, b) => tiempo(a.entrega) - tiempo(b.entrega)),
    }))
    .sort((a, b) => tiempo(a.opciones[0].entrega) - tiempo(b.opciones[0].entrega));
  const fechas = grupos.reduce((n, g) => n + g.opciones.length, 0);
  const sinOpciones = r.resultados.filter((x) => !x.opciones.length).map((x) => x.typeOfService);
  const producto = r.productos[0];
  const errores = r.errores.map(textoError).filter(Boolean);
  const primera = tiempo(grupos[0]?.opciones[0].entrega ?? null);

  return (
    <div className="sim-resultado">
      <header className="sim-res-cab">
        <div>
          <h2>{grupos.length ? `${plural(grupos.length, "servicio", "servicios")} · ${plural(fechas, "fecha", "fechas")} de entrega` : "Sin opciones de entrega"}</h2>
          <p>
            A <b>{r.parametros.distrito}</b>, vendido el {r.parametros.fecha} a las {r.parametros.hora}
          </p>
        </div>
        <div className="sim-res-chips">
          <span className="sim-chip">
            <small>Método</small>
            {r.deliveryMethod ?? r.parametros.deliveryMethod}
          </span>
          <span className="sim-chip">
            <small>Servicio</small>
            {r.parametros.typeOfServiceCode ?? "Todos"}
          </span>
          {producto && (
            <span className="sim-chip producto" title={`${producto.sku} · ${producto.description}`}>
              <small>{producto.sku}</small>
              <span>
                {producto.description}
                {producto.sizeName ? ` · ${producto.sizeName}` : ""}
              </span>
            </span>
          )}
        </div>
      </header>

      {r.skusEnListaNegra.length > 0 && <Aviso tono="alerta">El SKU está en la lista negra de Ripley: no se vende por este canal.</Aviso>}
      {errores.map((e, i) => (
        <Aviso key={i} tono="error">
          {e}
        </Aviso>
      ))}
      {!grupos.length && !errores.length && <Aviso>{r.mensaje || "Ripley no devolvió ninguna opción de entrega para este pedido."}</Aviso>}

      <div className="sim-ops">
        {grupos.map((g, i) => (
          <TarjetaServicio key={g.servicio} g={g} orden={i} masRapida={grupos.length > 1 && tiempo(g.opciones[0].entrega) === primera} distrito={r.parametros.distrito} />
        ))}
      </div>

      {sinOpciones.length > 0 && grupos.length > 0 && (
        <p className="sim-sin">
          Sin opciones de entrega: <b>{sinOpciones.join(", ")}</b>
        </p>
      )}
    </div>
  );
}

function textoError(e: unknown) {
  if (!e) return "";
  if (typeof e === "string") return e;
  const o = e as Record<string, unknown>;
  // Ripley lo manda como { msg, data }: el mensaje basta, data repite el pedido
  const texto = o.msg ?? o.message ?? o.mensaje ?? o.error;
  return typeof texto === "string" ? texto : JSON.stringify(e);
}

/** Una parada del recorrido: dónde está el paquete y qué pasa ahí */
interface Parada {
  clase: "venta" | "nodo" | "entrega";
  titulo: string;
  codigo?: string;
  hitos: { nombre: string; dia: Date | null }[];
}

/** Venta → cada nodo por el que pasa (sin repetir el destino de un tramo y el origen del siguiente) → entrega */
function paradas(o: OpcionSimulacion, distrito: string): Parada[] {
  const horaVenta = horaDe(o.fechaVenta);
  const lista: Parada[] = [{ clase: "venta", titulo: "Venta", hitos: [{ nombre: horaVenta ? `a las ${horaVenta}` : "Vendido", dia: dia(o.fechaVenta) }] }];
  for (const t of [...o.recorrido].sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))) {
    const ultima = lista.at(-1)!;
    const salida = { nombre: "Picking", dia: dia(t.pickingDate) };
    if (ultima.clase === "nodo" && ultima.codigo === t.warehouse) ultima.hitos.push(salida);
    else lista.push({ clase: "nodo", titulo: t.warehouseName || t.warehouse, codigo: t.warehouse, hitos: [salida] });
    const llegada = [
      { nombre: "Recepción", dia: dia(t.receptionDate ?? t.transferDate) },
      { nombre: "Despacho", dia: dia(t.dispatchDay) },
    ].filter((h) => h.dia);
    // Una tienda que prepara y entrega en el mismo sitio es una sola parada
    if (t.destinationNode === t.warehouse) lista.at(-1)!.hitos.push(...llegada);
    else lista.push({ clase: "nodo", titulo: t.destinationName || t.destinationNode, codigo: t.destinationNode, hitos: llegada });
  }
  lista.push({ clase: "entrega", titulo: distrito, hitos: [{ nombre: "Entrega", dia: dia(o.fechaEntrega) }] });
  return lista;
}

/**
 * Un tipo de servicio: sus fechas en una tira para elegir y, de la elegida, el
 * día en el calendario, el recorrido y los días. Al cambiar de fecha la
 * camioneta vuelve a hacer el camino.
 */
function TarjetaServicio({ g, orden, masRapida, distrito }: { g: Grupo; orden: number; masRapida: boolean; distrito: string }) {
  const [elegida, setElegida] = useState(0);
  const [cambiada, setCambiada] = useState(false);
  const { o, entrega } = g.opciones[elegida];
  const suman = o.pasos.filter((p) => p.activo && p.diasAgregados > 0);
  const varias = g.opciones.length > 1;
  // Al elegir otra fecha, el camino empieza enseguida (no espera el turno de la tarjeta)
  const estilo = { ["--orden" as string]: orden, ...(cambiada ? { ["--retraso" as string]: "60ms" } : {}) };
  return (
    <article className={`bloque sim-op${masRapida ? " rapida" : ""}`} style={estilo}>
      <div className="sim-op-cab">
        <div key={elegida} className="sim-cal" aria-label={entrega ? `Llega el ${diaLargo(entrega)}` : "Sin fecha"}>
          <span className="sim-cal-mes">{entrega ? MESES_CORTOS[entrega.getMonth()] : "—"}</span>
          <b className="sim-cal-dia">{entrega?.getDate() ?? "?"}</b>
          <span className="sim-cal-sem">{entrega ? DIAS_LARGOS[entrega.getDay()] : ""}</span>
        </div>
        <div className="sim-op-info">
          <div className="sim-op-titulo">
            <span className="sim-srv">{g.servicio}</span>
            <b>{g.nombre ?? o.courier}</b>
            {masRapida && <span className="sim-rapida">La más rápida</span>}
          </div>
          <p className="sim-op-llega">
            {varias && elegida === 0 ? "La primera llega" : "Llega"} en <b>{plural(o.diasTotales, "día", "días")}</b>
            {entrega ? ` · el ${diaLargo(entrega)}` : ""}
          </p>
          <small>{[g.nombre ? o.courier : null, g.donde || "Sin agenda"].filter(Boolean).join(" · ")}</small>
        </div>
        <dl className="sim-op-datos">
          <div>
            <dt>Corte</dt>
            <dd>{o.horaCorte || "—"}</dd>
          </div>
          <div>
            <dt>Tamaño</dt>
            <dd>{o.tamano || "—"}</dd>
          </div>
          <div>
            <dt>Bultos</dt>
            <dd>{o.bultos ?? "—"}</dd>
          </div>
        </dl>
      </div>

      {varias && (
        <div className="sim-fechas">
          <span className="sim-fechas-t">{plural(g.opciones.length, "fecha", "fechas")}</span>
          <div className="sim-fechas-tira" role="tablist" aria-label={`Fechas de entrega de ${g.servicio}`}>
            {g.opciones.map((x, i) => (
              <button
                key={i}
                type="button"
                role="tab"
                aria-selected={i === elegida}
                className="sim-fecha"
                style={{ ["--k" as string]: i }}
                title={`${x.o.courier}${x.o.almacen ? ` · stock en ${x.o.almacen}` : ""}`}
                onClick={() => {
                  setElegida(i);
                  setCambiada(true);
                }}
              >
                <small>{x.entrega ? DIAS[x.entrega.getDay()] : "—"}</small>
                <b>{x.entrega?.getDate() ?? "?"}</b>
                <small>{x.entrega ? MESES_CORTOS[x.entrega.getMonth()] : ""}</small>
                <span className="sim-fecha-dias">{plural(x.o.diasTotales, "día", "días")}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <Recorrido key={elegida} lista={paradas(o, distrito)} />

      <div className="sim-op-dias">
        <span className="sim-op-dias-t">Los días</span>
        {suman.length ? (
          suman.map((p, i) => (
            <span key={`${elegida}-${i}`} className="sim-dia" title={`Hasta el ${diaCorto(dia(p.fechaParcial))}`}>
              <b>+{p.diasAgregados}</b>
              {p.funcion}
            </span>
          ))
        ) : (
          <span className="tenue">Ninguna regla suma días: sale el mismo día de la venta.</span>
        )}
      </div>

      {o.pasos.length > 0 && (
        <details className="sim-reglas">
          <summary>Ver las {o.pasos.length} reglas del cálculo</summary>
          <div className="sim-reglas-caja">
            <table>
              <thead>
                <tr>
                  <th>Nodo</th>
                  <th>Regla</th>
                  <th className="num">Días</th>
                  <th className="num">Fecha parcial</th>
                </tr>
              </thead>
              <tbody>
                {o.pasos.map((p, i) => (
                  <tr key={i} className={p.activo ? (p.diasAgregados > 0 ? "suma" : "") : "inactiva"}>
                    <td>{p.tipo === "warehouse" ? "Sucursal" : p.tipo === "courier" ? "Operador" : p.tipo}</td>
                    <td>
                      {p.funcion}
                      {!p.activo && <span className="etiqueta neutra">inactiva</span>}
                    </td>
                    <td className="num">{p.activo && p.diasAgregados > 0 ? `+${p.diasAgregados}` : "—"}</td>
                    <td className="num">{diaCorto(dia(p.fechaParcial))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </article>
  );
}

/** El camino del paquete: la camioneta lo recorre al aparecer y deja la caja en el destino */
function Recorrido({ lista }: { lista: Parada[] }) {
  return (
    <div className="sim-ruta" style={{ ["--n" as string]: lista.length }}>
      <div className="sim-ruta-pista" aria-hidden="true">
        <i className="sim-ruta-avance" />
        <span className="sim-ruta-vehiculo">
          <Camioneta />
        </span>
      </div>
      <ol className="sim-paradas">
        {lista.map((p, i) => (
          <li key={i} className={`sim-parada ${p.clase}`} style={{ ["--i" as string]: i }}>
            <span className="sim-parada-marca">{p.clase === "entrega" ? <Destino /> : <i />}</span>
            <b title={p.titulo}>{p.titulo}</b>
            {p.codigo && <small className="sim-parada-cod">{p.codigo}</small>}
            {p.hitos.map((h, k) => (
              <span key={k} className="sim-hito">
                <small>{h.nombre}</small>
                {diaCorto(h.dia)}
              </span>
            ))}
          </li>
        ))}
      </ol>
    </div>
  );
}
