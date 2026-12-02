"use client";

import { useCallback, useMemo, useState } from "react";
import { useAlCambiar } from "@/hooks/use-al-cambiar";
import { useQuery } from "@tanstack/react-query";
import { Buscador, Desplegable, Interruptor, type Sugerencia } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { useNotificar } from "@/componentes/notas";
import { Paginacion } from "@/componentes/capacidad/tabla-dias";
import { usePais } from "@/hooks/use-pais";
import { sucursales, type DiaSemana, type RelacionSucursal } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { limpiar, nf } from "@/lib/formato";

/*
 * Transferencia entre sucursales: a qué destinos puede transferir una sucursal
 * de stock, en qué días, con cuántos días de tránsito y de pre-transferencia.
 * Cada relación se edita en su fila y se guarda sola.
 */

const DIAS: [DiaSemana, string][] = [
  ["monday", "L"],
  ["tuesday", "M"],
  ["wednesday", "X"],
  ["thursday", "J"],
  ["friday", "V"],
  ["saturday", "S"],
  ["sunday", "D"],
];

export default function PaginaRelaciones() {
  const { pais } = usePais();
  return <Relaciones key={pais} pais={pais} />;
}

function Relaciones({ pais }: { pais: Pais }) {
  const [sucursal, setSucursal] = useState<Sugerencia | null>(null);
  const [buscar, setBuscar] = useState("");
  const [fTransfiere, setFTransfiere] = useState("");
  const [porPagina, setPorPagina] = useState(20);
  const [pagina, setPagina] = useState(1);

  const buscarSucursal = useCallback(async (q: string) => (await sucursales.buscar(q, pais)).almacenes.map((a) => ({ valor: a.id, cod: a.code, texto: a.nombre })), [pais]);
  const relaciones = useQuery({
    queryKey: ["relaciones", pais, sucursal?.valor],
    queryFn: () => sucursales.relaciones(sucursal!.valor, pais),
    enabled: !!sucursal,
    staleTime: 0,
  });
  const [cambiadas, setCambiadas] = useState<Record<string, RelacionSucursal>>({});
  const todas = useMemo(
    () => (relaciones.data?.relaciones ?? []).map((r) => cambiadas[r.relacionId] ?? r).sort((a, b) => String(a.destino ?? "").localeCompare(String(b.destino ?? ""), "es", { numeric: true })),
    [relaciones.data, cambiadas],
  );
  const visibles = todas.filter((r) => (!fTransfiere || (fTransfiere === "si" ? r.canTransfer : !r.canTransfer)) && (!buscar.trim() || limpiar(r.destino ?? "").includes(limpiar(buscar.trim()))));
  // Con otros filtros se vuelve a la primera página (al volver al apartado, no)
  useAlCambiar([buscar, fTransfiere, porPagina, sucursal], () => setPagina(1));
  const total = Math.max(1, Math.ceil(visibles.length / porPagina));
  const desde = (pagina - 1) * porPagina;
  const habilitadas = todas.filter((r) => r.canTransfer).length;

  return (
    <>
      <div className="cabecera">
        <div>
          <h1>Transferencia entre sucursales</h1>
          <p>Los destinos de una sucursal de stock: si transfiere, qué días, y los días de tránsito y de pre-transferencia.</p>
        </div>
      </div>
      <form className="bloque filtros" style={{ gridTemplateColumns: "minmax(0, 420px) auto 1fr" }} onSubmit={(e) => (e.preventDefault(), relaciones.refetch())}>
        <div className="campo">
          <label htmlFor="t-sucursal">Sucursal de stock</label>
          <Buscador id="t-sucursal" elegido={sucursal} buscar={buscarSucursal} minimo={1} placeholder="20026 o Fulfillment" onElegir={(s) => (setSucursal(s), setCambiadas({}))} />
        </div>
        <button className="btn primario" style={{ height: 38 }} disabled={!sucursal || relaciones.isFetching}>
          {relaciones.isFetching ? "Consultando…" : "Consultar"}
        </button>
        <span />
      </form>

      {relaciones.isError && (
        <div className="aviso-linea error" role="alert">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{(relaciones.error as Error).message}</span>
        </div>
      )}
      {!relaciones.data && !relaciones.isError && (
        <div className="aviso-linea">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{relaciones.isLoading ? "Consultando las relaciones…" : "Busca la sucursal de origen por su código o su nombre."}</span>
        </div>
      )}

      {relaciones.data && (
        <>
          <div className="agenda-cab">
            <div className="datos-agenda">
              <div>
                <span>Sucursal de origen</span>
                <strong>
                  {sucursal?.cod} · {sucursal?.texto}
                </strong>
              </div>
            </div>
            <div className="kpis">
              <div className="kpi">
                <span>Destinos</span>
                <b>{nf(todas.length)}</b>
              </div>
              <div className="kpi" style={{ ["--k" as string]: "var(--bien)" }}>
                <span>Transfiere</span>
                <b>{nf(habilitadas)}</b>
                <small>de {nf(todas.length)}</small>
              </div>
            </div>
          </div>
          <section className="bloque">
            <div className="dias-cab">
              <h3>Relaciones de transferencia</h3>
              <div className="g12-herramientas">
                <div className="control" style={{ width: 280 }}>
                  <Icono nombre="buscar" />
                  <input placeholder="Filtra por código o nombre del destino" value={buscar} onChange={(e) => setBuscar(e.target.value)} aria-label="Filtrar destinos" />
                </div>
                <div style={{ width: 190 }}>
                  <Desplegable valor={fTransfiere} onCambio={setFTransfiere} opciones={[{ valor: "", texto: "Transfiere: todos" }, { valor: "si", texto: "Solo los que transfieren" }, { valor: "no", texto: "Solo los apagados" }]} />
                </div>
              </div>
            </div>
            {todas.length ? (
              <div className="g12-desliza">
                <table className="dias tabla-config">
                  <thead>
                    <tr>
                      <th>Destino</th>
                      <th>Transfiere</th>
                      <th className="der">Días de tránsito</th>
                      <th className="der">Pre-transferencia</th>
                      {DIAS.map(([, l]) => (
                        <th key={l} className="dia-col">
                          {l}
                        </th>
                      ))}
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {visibles.slice(desde, desde + porPagina).map((r) => (
                      <FilaRelacion key={`${r.relacionId}-${JSON.stringify(r)}`} r={r} warehouseId={sucursal!.valor} pais={pais} onGuardada={(n) => setCambiadas((c) => ({ ...c, [n.relacionId]: n }))} />
                    ))}
                    {!visibles.length && (
                      <tr>
                        <td colSpan={12} className="vacio-celda">
                          Ningún destino con ese filtro.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="vacio" style={{ padding: "32px 16px" }}>
                <h2>Sin relaciones</h2>
                <p>Esta sucursal no tiene relaciones de transferencia configuradas.</p>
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
    </>
  );
}

function FilaRelacion({ r, warehouseId, pais, onGuardada }: { r: RelacionSucursal; warehouseId: string; pais: Pais; onGuardada: (r: RelacionSucursal) => void }) {
  const notificar = useNotificar();
  const [v, setV] = useState({ canTransfer: r.canTransfer, transferPeriod: String(r.transferPeriod ?? 0), preTransferPeriod: String(r.preTransferPeriod ?? 0), dias: { ...r.availableDays } });
  const [guardando, setGuardando] = useState(false);
  const sucia =
    v.canTransfer !== r.canTransfer || v.transferPeriod !== String(r.transferPeriod ?? 0) || v.preTransferPeriod !== String(r.preTransferPeriod ?? 0) || DIAS.some(([d]) => !!v.dias[d] !== !!r.availableDays?.[d]);

  const guardar = async () => {
    setGuardando(true);
    const availableDays = Object.fromEntries(DIAS.map(([d]) => [d, !!v.dias[d]])) as Record<DiaSemana, boolean>;
    const cuerpo = { warehouseId, relacionId: r.relacionId, pais, canTransfer: v.canTransfer, transferPeriod: Number(v.transferPeriod) || 0, preTransferPeriod: Number(v.preTransferPeriod) || 0, availableDays };
    try {
      await sucursales.guardar(cuerpo);
      notificar("Relación guardada en Ripley", r.destino);
      onGuardada({ ...r, canTransfer: cuerpo.canTransfer, transferPeriod: cuerpo.transferPeriod, preTransferPeriod: cuerpo.preTransferPeriod, availableDays });
    } catch (e) {
      notificar("No se pudo guardar", (e as Error).message, "mal");
      setGuardando(false);
    }
  };

  return (
    <tr className={`${sucia ? "sucia" : ""} ${v.canTransfer ? "" : "inactiva"}`}>
      <td>
        <b className="peso">{r.destino}</b>
      </td>
      <td>
        <Interruptor activo={v.canTransfer} etiqueta={`Transfiere a ${r.destino}`} onCambio={(x) => setV({ ...v, canTransfer: x })} />
      </td>
      <td className="der">
        <input className="g12-input num" inputMode="numeric" value={v.transferPeriod} aria-label="Días de tránsito" onChange={(e) => setV({ ...v, transferPeriod: e.target.value.replace(/\D/g, "") })} />
      </td>
      <td className="der">
        <input className="g12-input num" inputMode="numeric" value={v.preTransferPeriod} aria-label="Días de pre-transferencia" onChange={(e) => setV({ ...v, preTransferPeriod: e.target.value.replace(/\D/g, "") })} />
      </td>
      {DIAS.map(([d, l]) => (
        <td key={d} className="dia-col">
          <button className="casilla" role="checkbox" aria-checked={!!v.dias[d]} aria-label={`Transfiere los ${l}`} onClick={() => setV({ ...v, dias: { ...v.dias, [d]: !v.dias[d] } })} />
        </td>
      ))}
      <td className="acc">
        <button className="btn primario chico" disabled={!sucia || guardando} onClick={guardar}>
          {guardando ? <span className="giro-chico" /> : null}
          Guardar
        </button>
      </td>
    </tr>
  );
}
