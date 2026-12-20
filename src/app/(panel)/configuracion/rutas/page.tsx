"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Buscador, Desplegable, DesplegableVarios, type Sugerencia } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { usePais } from "@/hooks/use-pais";
import { rutasDespacho, type RutaDistrito, type TamanoBulto } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { DIAS_CORTOS } from "@/lib/formato";

/*
 * Rutas de despacho: operador logístico (o sucursal de despacho) → zona(s) →
 * los distritos que reparte cada una, qué días, con cuánta última milla y para
 * qué tamaños de bulto. Solo lectura: es la pantalla de rutas de Ripley.
 */

const DIAS_LARGOS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const nf = (n: number) => n.toLocaleString("es-PE");

export default function PaginaRutasDespacho() {
  const { pais } = usePais();
  return <RutasDespacho key={pais} pais={pais} />;
}

function RutasDespacho({ pais }: { pais: Pais }) {
  const [opl, setOpl] = useState<Sugerencia | null>(null);
  const [zonasElegidas, setZonas] = useState<string[] | null>(null);
  const [consulta, setConsulta] = useState<{ opl: Sugerencia; zonas: string[] } | null>(null);

  const catalogos = useQuery({ queryKey: ["rutas-catalogos", pais], queryFn: () => rutasDespacho.catalogos(pais), staleTime: 10 * 60_000 });
  const buscar = useCallback(async (q: string) => (await rutasDespacho.buscar(q, pais)).opls.map((o) => ({ valor: o.id, cod: o.code, texto: o.nombre })), [pais]);
  const zonas = useQuery({ queryKey: ["rutas-zonas", pais, opl?.valor], queryFn: () => rutasDespacho.zonas(opl!.valor, pais), enabled: !!opl });
  const listaZonas = useMemo(() => zonas.data ?? [], [zonas.data]);
  // Sin elegir nada, todas las zonas del operador (casi siempre es una sola)
  const elegidas = zonasElegidas ? zonasElegidas.filter((z) => listaZonas.some((x) => x.mainZone === z)) : listaZonas.map((z) => z.mainZone);

  const rutas = useQuery({
    queryKey: ["rutas", pais, consulta?.zonas.join(",")],
    queryFn: () => rutasDespacho.rutas(consulta!.zonas, pais),
    enabled: !!consulta,
    staleTime: 0,
  });

  const error = (zonas.error ?? rutas.error) as Error | null;
  const aviso = !opl
    ? "Busca el operador logístico o la sucursal de despacho por su código o su nombre."
    : zonas.isLoading
      ? "Buscando las zonas del operador…"
      : !listaZonas.length
        ? "Este operador no tiene zonas configuradas."
        : !consulta
          ? "Elige las zonas y pulsa Consultar."
          : rutas.isLoading
            ? "Consultando las rutas…"
            : rutas.data && !rutas.data.total
              ? "Estas zonas no tienen distritos configurados."
              : null;

  const consultar = () => {
    if (!opl || !elegidas.length) return;
    const nueva = { opl, zonas: [...elegidas].sort() };
    if (consulta && consulta.zonas.join(",") === nueva.zonas.join(",")) rutas.refetch();
    else setConsulta(nueva);
  };

  return (
    <>
      <div className="cabecera">
        <div>
          <h1>Rutas de despacho</h1>
          <p>Qué distritos reparte cada zona de un operador logístico, qué días, con cuánta última milla y para qué tamaños.</p>
        </div>
      </div>
      <form className="bloque filtros" style={{ gridTemplateColumns: "1.4fr 1.2fr auto" }} onSubmit={(e) => (e.preventDefault(), consultar())}>
        <div className="campo">
          <label htmlFor="r-opl">Operador logístico</label>
          <Buscador
            id="r-opl"
            elegido={opl}
            buscar={buscar}
            minimo={1}
            placeholder="1130 o Miraflores"
            onElegir={(s) => {
              setOpl(s);
              setZonas(null);
            }}
          />
        </div>
        <div className="campo">
          <label htmlFor="r-zonas">Zona(s)</label>
          <DesplegableVarios
            id="r-zonas"
            valores={elegidas}
            onCambio={setZonas}
            deshabilitado={!listaZonas.length}
            cargando={zonas.isLoading}
            vacio={opl ? "Elige una o varias zonas" : "Elige un operador"}
            opciones={listaZonas.map((z) => ({ valor: z.mainZone, texto: z.nombre }))}
          />
        </div>
        <button className="btn primario" style={{ height: 38 }} disabled={!opl || !elegidas.length || rutas.isFetching}>
          {rutas.isFetching ? "Consultando…" : "Consultar"}
        </button>
      </form>

      {error && (
        <div className="aviso-linea error" role="alert">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{error.message}</span>
        </div>
      )}
      {!error && aviso && (
        <div className="aviso-linea">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{aviso}</span>
        </div>
      )}
      {rutas.isLoading && consulta && (
        <div className="bloque" style={{ padding: 16, display: "grid", gap: 10 }}>
          <div className="esqueleto" style={{ height: 24, width: "30%" }} />
          <div className="esqueleto" style={{ height: 220 }} />
        </div>
      )}
      {rutas.data && consulta && rutas.data.total > 0 && (
        <TablaRutas
          key={`${consulta.zonas.join(",")}-${rutas.dataUpdatedAt}`}
          opl={consulta.opl}
          zonas={consulta.zonas.map((id) => ({ id, nombre: listaZonas.find((z) => z.mainZone === id)?.nombre ?? id }))}
          filas={rutas.data.rutas}
          tamanos={catalogos.data?.tamanos ?? []}
        />
      )}
    </>
  );
}

function TablaRutas({ opl, zonas, filas, tamanos }: { opl: Sugerencia; zonas: { id: string; nombre: string }[]; filas: RutaDistrito[]; tamanos: TamanoBulto[] }) {
  const [texto, setTexto] = useState("");
  const [estado, setEstado] = useState("");
  const [zona, setZona] = useState("");

  const varias = zonas.length > 1;
  const nombreZona = (id: string) => zonas.find((z) => z.id === id)?.nombre ?? id;
  // Las rutas se numeran por orden de aparición: el id de Ripley no le dice nada a nadie
  const numeroRuta = useMemo(() => {
    const m = new Map<string, number>();
    filas.forEach((f) => m.has(f.mainRoute) || m.set(f.mainRoute, m.size + 1));
    return m;
  }, [filas]);
  const variasRutas = numeroRuta.size > 1;
  const activas = filas.filter((f) => f.activa).length;

  const q = texto.trim().toLocaleLowerCase("es");
  const visibles = filas
    .filter((f) => (!q || f.distrito.nombre.toLocaleLowerCase("es").includes(q)) && (!estado || f.activa === (estado === "activo")) && (!zona || f.mainZone === zona))
    .sort((a, b) => Number(b.activa) - Number(a.activa) || a.distrito.nombre.localeCompare(b.distrito.nombre, "es"));

  return (
    <>
      <div className="agenda-cab">
        <div className="datos-agenda">
          <div>
            <span>Operador</span>
            <strong>
              {opl.cod} · {opl.texto}
            </strong>
          </div>
          <div>
            <span>{varias ? "Zonas" : "Zona"}</span>
            <strong>{varias ? `${zonas.length} zonas` : zonas[0]?.nombre}</strong>
          </div>
        </div>
        <div className="kpis">
          <div className="kpi">
            <span>Distritos</span>
            <b>{nf(filas.length)}</b>
          </div>
          <div className="kpi" style={{ ["--k" as string]: "var(--bien)" }}>
            <span>Activos</span>
            <b>{nf(activas)}</b>
            <small>de {nf(filas.length)}</small>
          </div>
          <div className="kpi" style={{ ["--k" as string]: "var(--tenue)" }}>
            <span>Rutas</span>
            <b>{nf(numeroRuta.size)}</b>
          </div>
        </div>
      </div>

      <section className="bloque">
        <div className="dias-cab">
          <h3>Distritos de {varias ? "las zonas" : "la zona"}</h3>
          <div className="g12-herramientas">
            <div className="control" style={{ width: 240 }}>
              <Icono nombre="buscar" />
              <input placeholder="Filtra por distrito" value={texto} onChange={(e) => setTexto(e.target.value)} aria-label="Filtrar distritos" />
            </div>
            {varias && (
              <div style={{ width: 220 }}>
                <Desplegable valor={zona} onCambio={setZona} opciones={[{ valor: "", texto: "Zona: todas" }, ...zonas.map((z) => ({ valor: z.id, texto: z.nombre }))]} />
              </div>
            )}
            <div style={{ width: 170 }}>
              <Desplegable
                valor={estado}
                onCambio={setEstado}
                opciones={[
                  { valor: "", texto: "Estado: todos" },
                  { valor: "activo", texto: "Solo activos" },
                  { valor: "inactivo", texto: "Solo inactivos" },
                ]}
              />
            </div>
          </div>
        </div>
        <div className="g12-desliza">
          <table className="dias tabla-config tabla-rutas">
            <thead>
              <tr>
                <th>Distrito</th>
                {varias && <th>Zona</th>}
                {variasRutas && <th>Ruta</th>}
                <th>Estado</th>
                {DIAS_CORTOS.map((d, i) => (
                  <th key={i} className="dia-col" title={DIAS_LARGOS[i]}>
                    {d}
                  </th>
                ))}
                <th>Última milla</th>
                <th>Volumen</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((f) => (
                <tr key={`${f.mainZone}-${f.mainRoute}-${f.distrito.id}`} className={f.activa ? "" : "inactiva"}>
                  <td>
                    <b className="peso">{f.distrito.nombre}</b>
                  </td>
                  {varias && <td className="tenue-celda">{nombreZona(f.mainZone)}</td>}
                  {variasRutas && (
                    <td>
                      <span className="op-cod" title={f.mainRoute}>
                        R{numeroRuta.get(f.mainRoute)}
                      </span>
                    </td>
                  )}
                  <td>{f.activa ? <span className="etiqueta bien">Activo</span> : <span className="etiqueta neutra">Inactivo</span>}</td>
                  {DIAS_CORTOS.map((_, i) => {
                    const si = f.frecuencia.includes(i + 1);
                    return (
                      <td key={i} className="dia-col">
                        <span className={`ruta-dia${si ? " si" : ""}`} title={`${si ? "Reparte" : "No reparte"} el ${DIAS_LARGOS[i]}`}>
                          {si ? <Icono nombre="check" /> : "–"}
                        </span>
                      </td>
                    );
                  })}
                  <td className="num-celda">{ultimaMilla(f)}</td>
                  <td>
                    <Volumen f={f} tamanos={tamanos} />
                  </td>
                </tr>
              ))}
              {!visibles.length && (
                <tr>
                  <td colSpan={4 + DIAS_CORTOS.length + (varias ? 1 : 0) + (variasRutas ? 1 : 0)} className="vacio-celda">
                    Ningún distrito con esos filtros.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="paginas">
          <span>
            {nf(visibles.length)} de {nf(filas.length)} distritos
          </span>
        </div>
      </section>
    </>
  );
}

/** "0 días", "1 día", "4 horas"; el formato 1 es días y el 2 horas */
function ultimaMilla(f: RutaDistrito) {
  const n = f.ultimaMilla;
  if (!f.formato) return nf(n);
  const horas = f.formato.id === 2 || /hora/i.test(f.formato.nombre);
  return `${nf(n)} ${horas ? (n === 1 ? "hora" : "horas") : n === 1 ? "día" : "días"}`;
}

/** El rango de tamaños, con una barra de los que cubre entre todos los estándar */
function Volumen({ f, tamanos }: { f: RutaDistrito; tamanos: TamanoBulto[] }) {
  if (!f.volumenMin && !f.volumenMax) return <span className="tenue-celda">—</span>;
  const escala = tamanos.filter((t) => t.orden !== null);
  const orden = (id?: string) => escala.find((t) => t.id === id)?.orden ?? null;
  const desde = orden(f.volumenMin?.id);
  const hasta = orden(f.volumenMax?.id);
  const texto = f.volumenMin?.id === f.volumenMax?.id ? (f.volumenMin?.nombre ?? "") : `${f.volumenMin?.nombre ?? "…"} → ${f.volumenMax?.nombre ?? "…"}`;
  return (
    <div className="ruta-vol">
      <span>{texto}</span>
      {escala.length > 0 && desde !== null && hasta !== null && (
        <span className="ruta-vol-barra" aria-hidden title={escala.map((t) => t.nombre).join(" · ")}>
          {escala.map((t) => (
            <i key={t.id} className={t.orden! >= desde && t.orden! <= hasta ? "si" : ""} />
          ))}
        </span>
      )}
    </div>
  );
}
