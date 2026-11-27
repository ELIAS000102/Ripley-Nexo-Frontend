"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Buscador, Desplegable, SelectorFecha, type Sugerencia } from "@/componentes/controles";
import { PaginaCapacidad } from "@/componentes/capacidad/pagina";
import { cuentaDias, DIAS_CONSULTA, vigencia } from "@/componentes/capacidad/comun";
import type { Dia } from "@/componentes/capacidad/tipos";
import { usePais } from "@/hooks/use-pais";
import { despacho } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { aFechaAgenda, aIso, deFechaAgenda, deIso, hoy } from "@/lib/formato";

/** Despacho: operador logístico → zona → agenda → días desde una fecha */
export default function PaginaDespacho() {
  const { pais } = usePais();
  return <Despacho key={pais} pais={pais} />;
}

function Despacho({ pais }: { pais: Pais }) {
  const [opl, setOpl] = useState<Sugerencia | null>(null);
  const [zonaElegida, setZona] = useState<string | null>(null);
  const [agendaElegida, setAgenda] = useState<string | null>(null);
  const [fecha, setFecha] = useState(aIso(hoy()));

  const operadores = useQuery({ queryKey: ["despacho-operadores", pais], queryFn: () => despacho.operadores(pais) });
  const zonas = useQuery({ queryKey: ["despacho-zonas", pais, opl?.valor], queryFn: () => despacho.zonas(opl!.valor, pais), enabled: !!opl });
  const listaZonas = zonas.data ?? [];
  const zoneId = zonaElegida && listaZonas.some((z) => z.zoneId === zonaElegida) ? zonaElegida : (listaZonas[0]?.zoneId ?? null);
  const agendas = useQuery({ queryKey: ["despacho-agendas", pais, zoneId], queryFn: () => despacho.agendas(zoneId!, pais), enabled: !!zoneId });
  const listaAgendas = agendas.data ?? [];
  const mainScheduleId = agendaElegida && listaAgendas.some((a) => a.mainScheduleId === agendaElegida) ? agendaElegida : (listaAgendas[0]?.mainScheduleId ?? null);

  const opcionesOpl = useMemo(() => (operadores.data ?? []).map((o) => ({ valor: o.code, cod: o.code, texto: o.name })), [operadores.data]);
  const zona = listaZonas.find((z) => z.zoneId === zoneId);
  const nombreAgenda = listaAgendas.find((a) => a.mainScheduleId === mainScheduleId)?.nombre;

  const cargar = useCallback(async () => {
    const r = await despacho.dias({ mainScheduleId: mainScheduleId!, date: aFechaAgenda(fecha), dias: DIAS_CONSULTA, pais });
    // En despacho la fecha va en DD-MM-YYYY y el asignado llega como texto
    const dias: Dia[] = r.dias.map((d) => ({ clave: d.date, fecha: deIso(deFechaAgenda(d.date)), activo: d.active, asignado: Number(d.assigned) || 0, ocupado: d.occupied }));
    return {
      titulo: "Despacho",
      nombreArchivo: `despacho-${opl!.valor}-${zona?.nombre ?? zoneId}-${fecha}`,
      dias,
      resumen: [
        { titulo: "Zona", valor: zona?.nombre ?? "—" },
        { titulo: "Agenda", valor: nombreAgenda ?? "—" },
        { titulo: "Servicios", valor: r.agenda.servicios.join(", ") || "—" },
        { titulo: "Unidad", valor: r.agenda.unitMeasure || "—" },
        { titulo: "Vigencia", valor: vigencia(r.agenda.vigencia.init, r.agenda.vigencia.end) },
        { titulo: "Días", valor: cuentaDias(dias) },
        { titulo: "Schedule ID", valor: mainScheduleId, id: true },
      ],
      guardar: async (d: Dia, c: { asignado: number; activo: boolean }) => {
        await despacho.guardar({ officeCode: opl!.valor, zoneId: zoneId!, mainScheduleId: mainScheduleId!, pais }, { date: d.clave, assigned: c.asignado, active: c.activo });
      },
    };
  }, [mainScheduleId, fecha, pais, opl, zona, zoneId, nombreAgenda]);

  const listo = !!opl && !!zoneId && !!mainScheduleId;
  const vacio = operadores.isError
    ? `No se pudieron leer los operadores: ${(operadores.error as Error).message}`
    : !opl
      ? "Elige un operador logístico para ver sus zonas."
      : zonas.isLoading || agendas.isLoading
        ? "Buscando las zonas y agendas del operador…"
        : zonas.isError
          ? (zonas.error as Error).message
          : agendas.isError
            ? (agendas.error as Error).message
            : !listaZonas.length
              ? "Este operador no tiene zonas de despacho."
              : "Esta zona no tiene agendas de despacho.";

  return (
    <PaginaCapacidad
      titulo="Despacho"
      descripcion="Capacidad diaria por operador logístico."
      unidad="pedidos"
      columnas="1.6fr 1fr 1.6fr 1fr auto"
      vacio={vacio}
      cargar={listo ? cargar : null}
      claveConsulta={listo ? `${opl.valor}|${zoneId}|${mainScheduleId}|${fecha}` : null}
      filtros={
        <>
          <div className="campo">
            <label htmlFor="f-opl">Operador logístico</label>
            <Buscador
              id="f-opl"
              elegido={opl}
              opciones={opcionesOpl}
              placeholder={operadores.isLoading ? "Cargando operadores…" : "1130 u Olva"}
              onElegir={(s) => {
                setOpl(s);
                setZona(null);
                setAgenda(null);
              }}
            />
          </div>
          <div className="campo">
            <label htmlFor="f-zona">Zona</label>
            <Desplegable
              id="f-zona"
              valor={zoneId}
              deshabilitado={!listaZonas.length}
              vacio={zonas.isLoading ? "Cargando…" : "Elige un operador"}
              onCambio={(z) => {
                setZona(z);
                setAgenda(null);
              }}
              opciones={listaZonas.map((z) => ({ valor: z.zoneId, texto: z.nombre }))}
            />
          </div>
          <div className="campo">
            <label htmlFor="f-agenda">Agenda</label>
            <Desplegable
              id="f-agenda"
              valor={mainScheduleId}
              deshabilitado={!listaAgendas.length}
              vacio={agendas.isLoading ? "Cargando…" : "Elige una zona"}
              onCambio={setAgenda}
              opciones={listaAgendas.map((a) => ({ valor: a.mainScheduleId, texto: a.nombre }))}
            />
          </div>
          <div className="campo">
            <label htmlFor="f-fecha">Fecha</label>
            <SelectorFecha id="f-fecha" valor={fecha} onCambio={setFecha} />
          </div>
        </>
      }
    />
  );
}
