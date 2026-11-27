"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Buscador, Desplegable, SelectorFecha, type Sugerencia } from "@/componentes/controles";
import { PaginaCapacidad } from "@/componentes/capacidad/pagina";
import { aDias, cuentaDias, DIAS_CONSULTA, opcionAgenda, primeraVigente } from "@/componentes/capacidad/comun";
import type { AgendaCargada } from "@/componentes/capacidad/tipos";
import { usePais } from "@/hooks/use-pais";
import { picking } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { aFechaAgenda, aIso, hoy } from "@/lib/formato";

/** Picking: almacén → tipo de servicio (agenda) → días desde una fecha */
export default function PaginaPicking() {
  const { pais } = usePais();
  return <Picking key={pais} pais={pais} />;
}

function Picking({ pais }: { pais: Pais }) {
  const [almacen, setAlmacen] = useState<Sugerencia | null>(null);
  const [elegida, setElegida] = useState<string | null>(null);
  const [desde, setDesde] = useState(aIso(hoy()));

  const almacenes = useQuery({ queryKey: ["picking-almacenes", pais], queryFn: () => picking.almacenes(pais) });
  const agendas = useQuery({ queryKey: ["picking-agendas", pais, almacen?.valor], queryFn: () => picking.agendas(almacen!.valor, pais), enabled: !!almacen });

  const opcionesAlmacen = useMemo(() => (almacenes.data ?? []).map((a) => ({ valor: a.code, cod: a.code, texto: a.name })), [almacenes.data]);
  const lista = agendas.data ?? [];
  const scheduleId = elegida && lista.some((a) => a.scheduleId === elegida) ? elegida : (primeraVigente(lista, (a) => a.vigenteHasta)?.scheduleId ?? null);

  const cargar = useCallback(async (): Promise<AgendaCargada> => {
    const r = await picking.dias({ officeCode: almacen!.valor, scheduleId: scheduleId!, from: aFechaAgenda(desde), dias: DIAS_CONSULTA, pais });
    const dias = aDias(r.dias);
    return {
      titulo: "Picking",
      nombreArchivo: `picking-${almacen!.valor}-${r.agenda.typeOfService}-${desde}`,
      dias,
      aviso: r.aviso,
      resumen: [
        { titulo: "Agenda", valor: r.agenda.nombre },
        { titulo: "Servicio", valor: r.agenda.typeOfService },
        { titulo: "Unidad", valor: r.agenda.unitMeasure || "—" },
        { titulo: "Días", valor: cuentaDias(dias) },
        { titulo: "Schedule ID", valor: scheduleId, id: true },
      ],
      guardar: async (d, c) => {
        await picking.guardar(scheduleId!, pais, { day: d.clave, assigned: c.asignado, active: c.activo });
      },
    };
  }, [almacen, scheduleId, desde, pais]);

  const listo = !!almacen && !!scheduleId;
  return (
    <PaginaCapacidad
      titulo="Picking"
      descripcion="Capacidad diaria por almacén."
      unidad="unidades"
      columnas="2fr 2fr 1fr auto"
      vacio={almacenes.isError ? `No se pudieron leer los almacenes: ${(almacenes.error as Error).message}` : !almacen ? "Elige un almacén para ver sus agendas." : agendas.isLoading ? "Buscando las agendas del almacén…" : agendas.isError ? (agendas.error as Error).message : "Este almacén no tiene agendas de picking."}
      cargar={listo ? cargar : null}
      claveConsulta={listo ? `${almacen.valor}|${scheduleId}|${desde}` : null}
      filtros={
        <>
          <div className="campo">
            <label htmlFor="f-almacen">Almacén</label>
            <Buscador
              id="f-almacen"
              elegido={almacen}
              opciones={opcionesAlmacen}
              placeholder={almacenes.isLoading ? "Cargando almacenes…" : "20026 o Lurín"}
              onElegir={(s) => {
                setAlmacen(s);
                setElegida(null);
              }}
            />
          </div>
          <div className="campo">
            <label htmlFor="f-agenda">Tipo de servicio</label>
            <Desplegable
              id="f-agenda"
              valor={scheduleId}
              onCambio={setElegida}
              deshabilitado={!lista.length}
              vacio={agendas.isLoading ? "Cargando…" : "Elige un almacén"}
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
