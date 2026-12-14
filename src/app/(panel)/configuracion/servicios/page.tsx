"use client";

import { useCallback, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Buscador, Desplegable, Interruptor, type Sugerencia } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { useNotificar } from "@/componentes/notas";
import { usePais } from "@/hooks/use-pais";
import { serviciosOpl, type ServicioOpl } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";

/*
 * Servicios por OPL: operador logístico → zona → agenda → sus servicios. Cada
 * servicio se edita en su tarjeta (activo, en checkout, límites y la hora de
 * corte de cada día) y se guarda solo.
 */

export default function PaginaServiciosOpl() {
  const { pais } = usePais();
  return <ServiciosOpl key={pais} pais={pais} />;
}

function ServiciosOpl({ pais }: { pais: Pais }) {
  const [opl, setOpl] = useState<Sugerencia | null>(null);
  const [zonaElegida, setZona] = useState<string | null>(null);
  const [agendaElegida, setAgenda] = useState<string | null>(null);

  const buscar = useCallback(async (q: string) => (await serviciosOpl.buscar(q, pais)).opls.map((o) => ({ valor: o.id, cod: o.code, texto: o.nombre })), [pais]);
  const zonas = useQuery({ queryKey: ["opl-zonas", pais, opl?.valor], queryFn: () => serviciosOpl.zonas(opl!.valor, pais), enabled: !!opl });
  const listaZonas = zonas.data ?? [];
  const mainZone = zonaElegida && listaZonas.some((z) => z.mainZone === zonaElegida) ? zonaElegida : (listaZonas[0]?.mainZone ?? null);
  const agendas = useQuery({ queryKey: ["opl-agendas", pais, mainZone], queryFn: () => serviciosOpl.agendas(mainZone!, pais), enabled: !!mainZone });
  const listaAgendas = agendas.data ?? [];
  const mainSchedule = agendaElegida && listaAgendas.some((a) => a.mainSchedule === agendaElegida) ? agendaElegida : (listaAgendas[0]?.mainSchedule ?? null);
  const ubicacion = opl && mainZone && mainSchedule ? { courier: opl.valor, mainZone, mainSchedule, pais } : null;

  const servicios = useQuery({
    queryKey: ["opl-servicios", pais, opl?.valor, mainZone, mainSchedule],
    queryFn: () => serviciosOpl.servicios(ubicacion!),
    enabled: !!ubicacion,
    staleTime: 0,
  });

  const error = (zonas.error ?? agendas.error ?? servicios.error) as Error | null;
  const aviso = !opl
    ? "Busca el operador logístico por su código o su nombre."
    : zonas.isLoading || agendas.isLoading
      ? "Buscando las zonas y agendas del operador…"
      : !listaZonas.length
        ? "Este operador no tiene zonas configuradas."
        : !listaAgendas.length
          ? "Esta zona no tiene agendas."
          : servicios.isLoading
            ? "Consultando los servicios…"
            : servicios.data && !servicios.data.servicios.length
              ? "Esta agenda no tiene servicios configurados."
              : null;

  return (
    <>
      <div className="cabecera">
        <div>
          <h1>Servicios por OPL</h1>
          <p>Estado, checkout, límites y horas de corte de cada servicio de una agenda de despacho.</p>
        </div>
      </div>
      <form className="bloque filtros" style={{ gridTemplateColumns: "1.4fr 1fr 1.4fr auto" }} onSubmit={(e) => (e.preventDefault(), servicios.refetch())}>
        <div className="campo">
          <label htmlFor="o-opl">Operador logístico</label>
          <Buscador
            id="o-opl"
            elegido={opl}
            buscar={buscar}
            minimo={1}
            placeholder="1088 u Olva"
            onElegir={(s) => {
              setOpl(s);
              setZona(null);
              setAgenda(null);
            }}
          />
        </div>
        <div className="campo">
          <label htmlFor="o-zona">Zona</label>
          <Desplegable
            id="o-zona"
            valor={mainZone}
            deshabilitado={!listaZonas.length}
            vacio={zonas.isLoading ? "Cargando…" : "Elige un operador"}
            onCambio={(z) => {
              setZona(z);
              setAgenda(null);
            }}
            opciones={listaZonas.map((z) => ({ valor: z.mainZone, texto: z.nombre }))}
          />
        </div>
        <div className="campo">
          <label htmlFor="o-agenda">Agenda</label>
          <Desplegable id="o-agenda" valor={mainSchedule} deshabilitado={!listaAgendas.length} vacio={agendas.isLoading ? "Cargando…" : "Elige una zona"} onCambio={setAgenda} opciones={listaAgendas.map((a) => ({ valor: a.mainSchedule, texto: a.nombre }))} />
        </div>
        <button className="btn primario" style={{ height: 38 }} disabled={!ubicacion || servicios.isFetching}>
          {servicios.isFetching ? "Consultando…" : "Consultar"}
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
      {servicios.isLoading && ubicacion && (
        <div className="servicios-rejilla">
          {Array.from({ length: 2 }, (_, k) => (
            <div key={k} className="bloque" style={{ padding: 16, display: "grid", gap: 10 }}>
              <div className="esqueleto" style={{ height: 24, width: "40%" }} />
              <div className="esqueleto" style={{ height: 90 }} />
            </div>
          ))}
        </div>
      )}
      {servicios.data && ubicacion && servicios.data.servicios.length > 0 && (
        <>
          <div className="seccion-titulo">
            <h3>Servicios de la agenda</h3>
            <span className="etiqueta neutra">{servicios.data.servicios.length}</span>
          </div>
          <div className="servicios-rejilla">
            {servicios.data.servicios.map((s) => (
              <TarjetaServicio key={`${s.idServicio}-${servicios.dataUpdatedAt}`} s={s} ubicacion={ubicacion} />
            ))}
          </div>
        </>
      )}
    </>
  );
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Un servicio: lo que se puede cambiar, y Guardar solo si algo cambió */
function TarjetaServicio({ s, ubicacion }: { s: ServicioOpl; ubicacion: { courier: string; mainZone: string; mainSchedule: string; pais: Pais } }) {
  const notificar = useNotificar();
  const inicial = () => ({ isActive: s.isActive, enabledForCheckout: s.enabledForCheckout, maxOcurrence: String(s.maxOcurrence ?? 0), slackDays: String(s.slackDays ?? 0), cortes: Object.fromEntries((s.cortes ?? []).map((c) => [c.id, c.value])) as Record<number, string> });
  const [base, setBase] = useState(inicial);
  const [v, setV] = useState(inicial);
  const [estado, setEstado] = useState<"" | "guardando" | "ok">("");
  const sucia = JSON.stringify(v) !== JSON.stringify(base);
  const cortesMalos = Object.values(v.cortes).filter((x) => x && !HORA.test(x)).length;
  const canales = (s.canales ?? []).map((c) => c.label).join(", ") || "sin canales";

  useEffect(() => {
    if (estado !== "ok") return;
    const t = setTimeout(() => setEstado(""), 2000);
    return () => clearTimeout(t);
  }, [estado]);

  const guardar = async () => {
    setEstado("guardando");
    try {
      const cortes = (s.cortes ?? []).filter((c) => v.cortes[c.id] !== base.cortes[c.id]).map((c) => ({ id: c.id, value: v.cortes[c.id] }));
      await serviciosOpl.guardar(s.idServicio, ubicacion, { isActive: v.isActive, enabledForCheckout: v.enabledForCheckout, maxOcurrence: Number(v.maxOcurrence) || 0, slackDays: Number(v.slackDays) || 0, ...(cortes.length ? { cortes } : {}) });
      setBase(v);
      setEstado("ok");
      notificar(`Servicio ${s.code} guardado en Ripley`, s.descripcion ?? undefined);
    } catch (e) {
      setEstado("");
      notificar(`No se pudo guardar el servicio ${s.code}`, (e as Error).message, "mal");
    }
  };

  return (
    <section className={`bloque servicio-tarjeta${sucia ? " sucia" : ""}`}>
      <header className="servicio-cab">
        <span className="op-cod servicio-cod">{s.code}</span>
        <div>
          <b>{s.descripcion || s.code}</b>
          <small>
            {s.deliveryMethod ? `${s.deliveryMethod} · ` : ""}
            {canales}
          </small>
        </div>
        <span className={`chip-estado ${v.isActive ? "si" : "no"}`} style={{ pointerEvents: "none" }}>
          {v.isActive ? (
            <>
              <i />
              Activo
            </>
          ) : (
            <>
              <Icono nombre="candado" />
              Inactivo
            </>
          )}
        </span>
      </header>
      <div className="servicio-cuerpo">
        <div className="servicio-bloque">
          <h4>Estado</h4>
          <label className="servicio-fila">
            <span>Activo</span>
            <Interruptor activo={v.isActive} etiqueta="Activo" onCambio={(x) => setV({ ...v, isActive: x })} />
          </label>
          <label className="servicio-fila">
            <span>En checkout</span>
            <Interruptor activo={v.enabledForCheckout} etiqueta="En checkout" onCambio={(x) => setV({ ...v, enabledForCheckout: x })} />
          </label>
        </div>
        <div className="servicio-bloque">
          <h4>Límites</h4>
          <label className="servicio-fila">
            <span>Máx. ocurrencias</span>
            <input className="g12-input num" inputMode="numeric" value={v.maxOcurrence} onChange={(e) => setV({ ...v, maxOcurrence: e.target.value.replace(/\D/g, "") })} />
          </label>
          <label className="servicio-fila">
            <span>Días de holgura</span>
            <input className="g12-input num" inputMode="numeric" value={v.slackDays} onChange={(e) => setV({ ...v, slackDays: e.target.value.replace(/\D/g, "") })} />
          </label>
        </div>
        <div className="servicio-bloque cortes">
          <h4>Horas de corte</h4>
          <div className="cortes-rejilla">
            {(s.cortes ?? []).map((c) => {
              const valor = v.cortes[c.id] ?? "";
              return (
                <label key={c.id} className={`corte${valor !== base.cortes[c.id] ? " cambiado" : ""}${valor && !HORA.test(valor) ? " malo" : ""}`}>
                  <span>{c.label}</span>
                  <input
                    className="g12-input"
                    inputMode="numeric"
                    placeholder="HH:MM"
                    maxLength={5}
                    value={valor}
                    onChange={(e) => {
                      let t = e.target.value.replace(/[^\d:]/g, "");
                      if (/^\d{3,4}$/.test(t)) t = `${t.slice(0, 2)}:${t.slice(2)}`;
                      setV({ ...v, cortes: { ...v.cortes, [c.id]: t } });
                    }}
                  />
                </label>
              );
            })}
          </div>
        </div>
      </div>
      <footer className="servicio-pie">
        <span className={sucia ? "servicio-sucio" : "tenue"}>{cortesMalos ? `${cortesMalos} hora(s) no válidas: usa HH:MM` : sucia ? "Cambios sin guardar" : "Sin cambios"}</span>
        {sucia && (
          <button className="btn fantasma chico" onClick={() => setV(base)}>
            Descartar
          </button>
        )}
        <button className={`btn chico ${estado === "ok" ? "secundario" : "primario"}`} disabled={!sucia || estado === "guardando" || cortesMalos > 0} onClick={guardar}>
          {estado === "guardando" ? (
            <>
              <span className="giro-chico" />
              Guardando…
            </>
          ) : estado === "ok" ? (
            <>
              <Icono nombre="check" />
              Guardado
            </>
          ) : (
            "Guardar servicio"
          )}
        </button>
      </footer>
    </section>
  );
}
