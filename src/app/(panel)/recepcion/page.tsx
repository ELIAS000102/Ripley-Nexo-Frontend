"use client";

import { useCallback, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Buscador, Desplegable, SelectorFecha, type Sugerencia } from "@/componentes/controles";
import { PaginaCapacidad, SemanaMini } from "@/componentes/capacidad/pagina";
import { aDias, cuentaDias, DIAS_CONSULTA, opcionAgenda, primeraVigente, vigencia } from "@/componentes/capacidad/comun";
import { usePais } from "@/hooks/use-pais";
import { recepcion } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { aFechaAgenda, aIso, hoy } from "@/lib/formato";

/** Recepción: oficina (se busca mientras se escribe) → agenda → días desde una fecha */
export default function PaginaRecepcion() {
  const { pais } = usePais();
  return <Recepcion key={pais} pais={pais} />;
}

function Recepcion({ pais }: { pais: Pais }) {
  const [oficina, setOficina] = useState<Sugerencia | null>(null);
  const [elegida, setElegida] = useState<string | null>(null);
  const [desde, setDesde] = useState(aIso(hoy()));

  const buscarOficinas = useCallback(
    async (q: string) => (await recepcion.oficinas(q, pais)).oficinas.map((o) => ({ valor: o.code, cod: o.code, texto: o.nombre })),
    [pais],
  );
  const agendas = useQuery({ queryKey: ["recepcion-agendas", pais, oficina?.valor], queryFn: () => recepcion.agendas(oficina!.valor, pais), enabled: !!oficina });
  const lista = agendas.data ?? [];
  const scheduleId = elegida && lista.some((a) => a.scheduleId === elegida) ? elegida : (primeraVigente(lista, (a) => a.vigenteHasta)?.scheduleId ?? null);

  const cargar = useCallback(async () => {
    const r = await recepcion.dias({ officeCode: oficina!.valor, scheduleId: scheduleId!, from: aFechaAgenda(desde), dias: DIAS_CONSULTA, pais });
    const dias = aDias(r.dias);
    const a = r.agenda;
    return {
      titulo: "Recepción",
      nombreArchivo: `recepcion-${oficina!.valor}-${a.typeOfService ?? ""}-${desde}`,
      dias,
      aviso: r.aviso,
      resumen: [
        { titulo: "Agenda", valor: a.nombre },
        { titulo: "Servicio", valor: a.typeOfService ?? "—" },
        { titulo: "Unidad", valor: a.unitMeasure || "—" },
        { titulo: "Vigencia", valor: vigencia(a.vigenteDesde, a.vigenteHasta) },
        { titulo: "Días", valor: cuentaDias(dias) },
        { titulo: "Schedule ID", valor: scheduleId, id: true },
        { titulo: "Capacidad base", valor: <SemanaMini valores={a.capacidadSemanal} />, semana: true },
        { titulo: "Corte", valor: <SemanaMini valores={a.cortesSemanales} />, semana: true },
      ],
      guardar: async (d: { clave: string }, c: { asignado: number; activo: boolean }) => {
        await recepcion.guardar({ officeCode: oficina!.valor, scheduleId: scheduleId!, pais }, { day: d.clave, assigned: c.asignado, active: c.activo });
      },
    };
  }, [oficina, scheduleId, desde, pais]);

  const listo = !!oficina && !!scheduleId;
  return (
    <PaginaCapacidad
      titulo="Recepción"
      descripcion="Cuánto puede recibir al día una tienda u operador."
      unidad="paquetes"
      columnas="2fr 2fr 1fr auto"
      vacio={!oficina ? "Busca la oficina por su código o su nombre." : agendas.isLoading ? "Buscando las agendas de la oficina…" : agendas.isError ? (agendas.error as Error).message : "Esta oficina no tiene agendas de recepción."}
      cargar={listo ? cargar : null}
      claveConsulta={listo ? `${oficina.valor}|${scheduleId}|${desde}` : null}
      filtros={
        <>
          <div className="campo">
            <label htmlFor="f-oficina">Oficina</label>
            <Buscador
              id="f-oficina"
              elegido={oficina}
              buscar={buscarOficinas}
              minimo={2}
              placeholder="20021 o Chorrillos"
              onElegir={(s) => {
                setOficina(s);
                setElegida(null);
              }}
            />
          </div>
          <div className="campo">
            <label htmlFor="f-agenda">Agenda</label>
            <Desplegable
              id="f-agenda"
              valor={scheduleId}
              onCambio={setElegida}
              deshabilitado={!lista.length}
              vacio={agendas.isLoading ? "Cargando…" : "Elige una oficina"}
              opciones={lista.map((a) => opcionAgenda(a.scheduleId, a.typeOfService, a.nombre, a.vigenteHasta))}
            />
          </div>
          <div className="campo">
            <label htmlFor="f-desde">Desde</label>
            <SelectorFecha id="f-desde" valor={desde} onCambio={setDesde} />
          </div>
        </>
      }
    />
  );
}
