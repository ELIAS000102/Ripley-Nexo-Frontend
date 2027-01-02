"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Buscador, Desplegable, DesplegableVarios, type Sugerencia } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { useNotificar } from "@/componentes/notas";
import { aplicar, BarraPendientes, claveRuta as clave, DiaRuta, EstadoRuta, limpiar, MillaRuta, porTamano, volumenAlReves, VolumenRuta, type Parcial } from "@/componentes/rutas-edicion";
import { usePais } from "@/hooks/use-pais";
import { rutasDespacho, type CambioRuta, type RutaDistrito, type TamanoBulto } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { DIAS_CORTOS } from "@/lib/formato";
import { useAvisarAlSalir } from "@/hooks/use-editor";

/*
 * Rutas de despacho: operador logístico (o sucursal de despacho) → zona(s) →
 * los distritos que reparte cada una, qué días, con cuánta última milla y para
 * qué tamaños de bulto. Es la pantalla de rutas de Ripley.
 *
 * Se edita en la misma tabla: cada cambio deja la fila marcada y sin guardar, y
 * «Guardar» los manda por zona (Ripley guarda la zona entera) y vuelve a
 * consultar para enseñar cómo quedó.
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
  const tamanos = useMemo(() => porTamano(catalogos.data?.tamanos ?? []), [catalogos.data]);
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
          key={consulta.zonas.join(",")}
          pais={pais}
          opl={consulta.opl}
          zonas={consulta.zonas.map((id) => ({ id, nombre: listaZonas.find((z) => z.mainZone === id)?.nombre ?? id }))}
          filas={rutas.data.rutas}
          tamanos={tamanos}
          releer={() => rutas.refetch()}
        />
      )}
    </>
  );
}

function TablaRutas({
  pais,
  opl,
  zonas,
  filas,
  tamanos,
  releer,
}: {
  pais: Pais;
  opl: Sugerencia;
  zonas: { id: string; nombre: string }[];
  filas: RutaDistrito[];
  tamanos: TamanoBulto[];
  releer: () => Promise<unknown>;
}) {
  const notificar = useNotificar();
  const [texto, setTexto] = useState("");
  const [estado, setEstado] = useState("");
  const [zona, setZona] = useState("");
  const [cambios, setCambios] = useState<Record<string, Parcial>>({});
  const [guardando, setGuardando] = useState(false);

  const varias = zonas.length > 1;
  const nombreZona = (id: string) => zonas.find((z) => z.id === id)?.nombre ?? id;
  // Las rutas se numeran por orden de aparición: el id de Ripley no le dice nada a nadie
  const numeroRuta = useMemo(() => {
    const m = new Map<string, number>();
    filas.forEach((f) => m.has(f.mainRoute) || m.set(f.mainRoute, m.size + 1));
    return m;
  }, [filas]);
  const variasRutas = numeroRuta.size > 1;

  const vistas = filas.map((f) => ({ f, v: aplicar(f, cambios[clave(f)], tamanos) }));
  const activas = vistas.filter(({ v }) => v.activa).length;
  const malas = vistas.filter(({ f, v }) => cambios[clave(f)] && volumenAlReves(v, tamanos));
  const pendientes = Object.keys(cambios).length;

  const cambiar = (f: RutaDistrito, parte: Parcial) =>
    setCambios((cs) => {
      const k = clave(f);
      const nuevo = limpiar(f, { ...cs[k], ...parte });
      const resto = { ...cs };
      delete resto[k];
      return nuevo ? { ...resto, [k]: nuevo } : resto;
    });

  useAvisarAlSalir(pendientes > 0);

  const guardar = async () => {
    // Ripley guarda la zona entera: una llamada por zona, una tras otra
    const porZona = new Map<string, CambioRuta[]>();
    for (const f of filas) {
      const c = cambios[clave(f)];
      if (c) porZona.set(f.mainZone, [...(porZona.get(f.mainZone) ?? []), { distrito: f.distrito.id, mainRoute: f.mainRoute, ...c }]);
    }
    setGuardando(true);
    let bien = 0;
    try {
      for (const [mainZone, lista] of porZona) {
        try {
          await rutasDespacho.guardar(mainZone, lista, pais);
          bien += lista.length;
          setCambios((cs) => Object.fromEntries(Object.entries(cs).filter(([k]) => !k.startsWith(`${mainZone}|`))));
        } catch (e) {
          notificar(`No se pudo guardar ${nombreZona(mainZone)}`, (e as Error).message, "mal");
        }
      }
      if (bien) {
        notificar(bien === 1 ? "Distrito guardado en Ripley" : `${bien} distritos guardados en Ripley`, varias ? undefined : zonas[0]?.nombre);
        await releer();
      }
    } finally {
      setGuardando(false);
    }
  };

  const q = texto.trim().toLocaleLowerCase("es");
  const visibles = vistas
    .filter(({ v }) => (!q || v.distrito.nombre.toLocaleLowerCase("es").includes(q)) && (!estado || v.activa === (estado === "activo")) && (!zona || v.mainZone === zona))
    // Por lo que dice Ripley, no por lo editado: si no, la fila salta mientras se cambia
    .sort((a, b) => Number(b.f.activa) - Number(a.f.activa) || a.f.distrito.nombre.localeCompare(b.f.distrito.nombre, "es"));

  const cuantos = pendientes === 1 ? "1 distrito" : `${pendientes} distritos`;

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
              {visibles.map(({ f, v }) => {
                const c = cambios[clave(f)];
                const comun = { v, c, de: v.distrito.nombre, deshabilitado: guardando, onCambio: (parte: Parcial) => cambiar(f, parte) };
                return (
                  <tr key={clave(f)} className={`${v.activa ? "" : "inactiva"} ${c ? "sucia" : ""}`}>
                    <td>
                      <b className="peso">{v.distrito.nombre}</b>
                    </td>
                    {varias && <td className="tenue-celda">{nombreZona(v.mainZone)}</td>}
                    {variasRutas && (
                      <td>
                        <span className="op-cod" title={v.mainRoute}>
                          R{numeroRuta.get(v.mainRoute)}
                        </span>
                      </td>
                    )}
                    <td>
                      <EstadoRuta {...comun} textos={["Activo", "Inactivo"]} />
                    </td>
                    {DIAS_CORTOS.map((_, i) => (
                      <td key={i} className="dia-col">
                        <DiaRuta f={f} dia={i + 1} {...comun}>
                          {v.frecuencia.includes(i + 1) ? <Icono nombre="check" /> : "–"}
                        </DiaRuta>
                      </td>
                    ))}
                    <td>
                      <MillaRuta {...comun} />
                    </td>
                    <td>
                      <VolumenRuta {...comun} tamanos={tamanos} />
                    </td>
                  </tr>
                );
              })}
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
            {nf(visibles.length)} de {nf(filas.length)} distritos · clic en el estado o en un día para cambiarlo
          </span>
        </div>
      </section>

      <BarraPendientes
        hay={pendientes > 0}
        cuantos={cuantos}
        detalle={malas.length ? `revisa el volumen de ${malas.length === 1 ? malas[0].v.distrito.nombre : `${malas.length} distritos`}` : null}
        guardando={guardando}
        bloqueada={malas.length > 0}
        onDescartar={() => setCambios({})}
        onGuardar={guardar}
      />
    </>
  );
}
