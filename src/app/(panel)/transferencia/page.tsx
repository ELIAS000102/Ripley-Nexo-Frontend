"use client";

import { useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Buscador, Desplegable, Segmento, SelectorFecha, type Sugerencia } from "@/componentes/controles";
import { PaginaCapacidad, SemanaMini } from "@/componentes/capacidad/pagina";
import { aDias, cuentaDias, DIAS_CONSULTA, opcionAgenda, primeraVigente, vigencia } from "@/componentes/capacidad/comun";
import { usePais } from "@/hooks/use-pais";
import { transferencia } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { aFechaAgenda, aIso, hoy } from "@/lib/formato";

/**
 * Transferencia: cuánto puede transferir al día una sucursal de stock a un
 * clúster de destino. Se busca por los dos lados, como en el panel corporativo.
 */
export default function PaginaTransferencia() {
  const { pais } = usePais();
  return <Transferencia key={pais} pais={pais} />;
}

type Por = "origen" | "destino";

function Transferencia({ pais }: { pais: Pais }) {
  const [por, setPor] = useState<Por>("origen");
  const [lugar, setLugar] = useState<Sugerencia | null>(null);
  const [elegida, setElegida] = useState<string | null>(null);
  const [desde, setDesde] = useState(aIso(hoy()));

  const buscar = useCallback(
    async (q: string): Promise<Sugerencia[]> => {
      if (por === "origen") return (await transferencia.sucursales(q, pais)).oficinas.map((o) => ({ valor: o.code, cod: o.code, texto: o.nombre }));
      // Un clúster se busca por el código de su tienda o por su nombre (hay clústeres sin tienda)
      return (await transferencia.clusters(q, pais)).clusters.map((c) => ({ valor: c.almacenes[0]?.code ?? c.nombre, texto: c.nombre }));
    },
    [por, pais],
  );

  const agendas = useQuery({
    queryKey: ["transferencia-agendas", pais, por, lugar?.valor],
    queryFn: () => transferencia.agendas(por === "origen" ? { origen: lugar!.valor, pais } : { destino: lugar!.valor, pais }),
    enabled: !!lugar,
  });
  const lista = agendas.data ?? [];
  const scheduleId = elegida && lista.some((a) => a.scheduleId === elegida) ? elegida : (primeraVigente(lista, (a) => a.vigenteHasta)?.scheduleId ?? null);
  const agenda = lista.find((a) => a.scheduleId === scheduleId);
  // El origen de la agenda: al buscar por sucursal es esa; por destino, el de cada agenda
  const origen = agenda?.origen?.code ?? (por === "origen" ? lugar?.valor : undefined);

  const cargar = useCallback(async () => {
    if (!origen) throw new Error("No se pudo saber de qué sucursal sale esta agenda: búscala por su sucursal de stock.");
    const r = await transferencia.dias({ origen, scheduleId: scheduleId!, from: aFechaAgenda(desde), dias: DIAS_CONSULTA, pais });
    const dias = aDias(r.dias);
    const a = r.agenda;
    return {
      titulo: "Transferencia",
      nombreArchivo: `transferencia-${origen}-${a.destino?.code ?? a.destino?.nombre ?? ""}-${desde}`,
      dias,
      aviso: r.aviso,
      resumen: [
        { titulo: "Agenda", valor: a.nombre },
        { titulo: "Origen", valor: a.origen ? `${a.origen.code} - ${a.origen.nombre}` : origen },
        { titulo: "Destino", valor: a.destino?.nombre ?? "—" },
        { titulo: "Unidad", valor: a.unitMeasure || "—" },
        { titulo: "Vigencia", valor: vigencia(a.vigenteDesde, a.vigenteHasta) },
        { titulo: "Último día ocupado", valor: a.ultimoDiaOcupado ?? "—" },
        { titulo: "Schedule ID", valor: scheduleId, id: true },
        { titulo: "Capacidad base", valor: <SemanaMini valores={a.capacidadSemanal} />, semana: true },
        { titulo: "Corte", valor: <SemanaMini valores={a.cortesSemanales} />, semana: true },
      ],
      guardar: async (d: { clave: string }, c: { asignado: number; activo: boolean }) => {
        await transferencia.guardar({ origen, scheduleId: scheduleId!, pais }, { day: d.clave, assigned: c.asignado, active: c.activo });
      },
    };
  }, [origen, scheduleId, desde, pais]);

  const listo = !!lugar && !!scheduleId;
  return (
    <PaginaCapacidad
      titulo="Agenda de transferencia"
      descripcion="Cuánto puede transferir al día una sucursal de stock a un clúster de destino."
      unidad="unidades"
      columnas="auto 1.4fr 1.8fr 1fr auto"
      vacio={!lugar ? (por === "origen" ? "Busca la sucursal de stock por su código o su nombre." : "Busca el clúster de destino por el código de su tienda o su nombre.") : agendas.isLoading ? "Buscando las agendas…" : agendas.isError ? (agendas.error as Error).message : "No hay agendas de transferencia para lo elegido."}
      cargar={listo ? cargar : null}
      claveConsulta={listo ? `${por}|${lugar.valor}|${scheduleId}|${desde}` : null}
      filtros={
        <>
          <div className="campo">
            <label>Buscar agenda por</label>
            <Segmento
              etiqueta="Buscar agenda por"
              valor={por}
              onCambio={(p) => {
                setPor(p);
                setLugar(null);
                setElegida(null);
              }}
              opciones={[
                { valor: "origen", texto: "Sucursal de stock" },
                { valor: "destino", texto: "Clúster de destino" },
              ]}
            />
          </div>
          <div className="campo">
            <label htmlFor="f-lugar">{por === "origen" ? "Sucursal de stock" : "Clúster de destino"}</label>
            <Buscador
              key={por}
              id="f-lugar"
              elegido={lugar}
              buscar={buscar}
              minimo={2}
              placeholder={por === "origen" ? "20026 o Fulfillment" : "20021 o Chorrillos"}
              onElegir={(s) => {
                setLugar(s);
                setElegida(null);
              }}
            />
          </div>
          <div className="campo">
            <label htmlFor="f-agenda">Agenda de transferencia</label>
            <Desplegable
              id="f-agenda"
              valor={scheduleId}
              onCambio={setElegida}
              deshabilitado={!lista.length}
              vacio={agendas.isLoading ? "Cargando…" : "Elige dónde buscar"}
              opciones={lista.map((a) => opcionAgenda(a.scheduleId, a.typeOfService, por === "destino" && a.origen ? `${a.nombre} (desde ${a.origen.code})` : a.nombre, a.vigenteHasta))}
            />
          </div>
          <div className="campo">
            <label htmlFor="f-desde">Fecha desde</label>
            <SelectorFecha id="f-desde" valor={desde} onCambio={setDesde} />
          </div>
        </>
      }
    />
  );
}
