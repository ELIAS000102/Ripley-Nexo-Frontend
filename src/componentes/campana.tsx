"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Icono } from "./icono";
import { useNotificar } from "./notas";
import { notificaciones } from "@/lib/api/rutas";
import { useEnVivo } from "@/componentes/en-vivo";
import { hace } from "@/lib/fechas";
import { tonoAviso } from "@/lib/avisos";
import { marcarNovedadesVistas, useNovedadesSinVer } from "@/lib/novedades";

/*
 * La campana: los avisos sin leer y la novedad de Nexo que aún no has visto.
 * Pulsar uno lleva a «Notificaciones», que solo se abre desde aquí («Ver todo»).
 */
export function Campana() {
  const [abierta, setAbierta] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const router = useRouter();
  const notificar = useNotificar();
  // Con Nexo en vivo, un aviso nuevo llega al momento; sin él, se pregunta cada minuto
  const { conectado } = useEnVivo();
  const consulta = useQuery({ queryKey: ["notificaciones"], queryFn: notificaciones.listar, refetchInterval: conectado ? false : 60_000, staleTime: 30_000 });
  const sinLeer = consulta.data?.sinLeer ?? 0;
  const avisos = consulta.data?.avisos.slice(0, 6) ?? [];
  const novedad = useNovedadesSinVer()[0];
  const total = sinLeer + (novedad ? 1 : 0);

  useEffect(() => {
    if (!abierta) return;
    const fuera = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node) && !boton.current?.contains(e.target as Node)) setAbierta(false);
    };
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && setAbierta(false);
    document.addEventListener("pointerdown", fuera);
    document.addEventListener("keydown", alTeclear);
    return () => {
      document.removeEventListener("pointerdown", fuera);
      document.removeEventListener("keydown", alTeclear);
    };
  }, [abierta]);

  const ir = (url: string) => {
    setAbierta(false);
    router.push(url);
  };

  return (
    <>
      <button ref={boton} className="btn icono fantasma campana" aria-label={`Notificaciones${total ? `, ${total} sin leer` : ""}`} aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>
        <Icono nombre="campana" />
        {total > 0 && <span className="n">{total > 99 ? "99+" : total}</span>}
      </button>
      <div ref={caja} className={`bandeja${abierta ? "" : " cerrado"}`} role="dialog" aria-label="Notificaciones">
        <header>
          <b style={{ fontWeight: 600 }}>Notificaciones</b>
          <button
            className="btn fantasma chico"
            disabled={!total}
            onClick={async () => {
              marcarNovedadesVistas();
              if (sinLeer) {
                await notificaciones.marcarTodas().catch(() => null);
                await consulta.refetch();
              }
              setAbierta(false);
              notificar("Notificaciones marcadas como leídas");
            }}
          >
            Marcar como leídas
          </button>
        </header>
        {novedad && (
          <button type="button" className="aviso novedad" onClick={() => ir(`/notificaciones?ver=novedades&version=${novedad.version}`)}>
            <span className="punto" style={{ background: "var(--marca-degradado)" }} />
            <div>
              <span className="bandeja-novedad">Novedad · v{novedad.version}</span>
              <b style={{ fontWeight: 500 }}>{novedad.titulo}</b>
              {novedad.resumen && <div className="apagado bandeja-texto">{novedad.resumen}</div>}
            </div>
          </button>
        )}
        {consulta.isError && <div className="aviso apagado">No se pudieron leer los avisos: {(consulta.error as Error).message}</div>}
        {!consulta.isError && !avisos.length && !novedad && <div className="aviso apagado">No hay notificaciones.</div>}
        {avisos.map((a) => (
          <button type="button" className={`aviso${a.leida ? " leida" : ""}`} key={a.id} onClick={() => ir(`/notificaciones?aviso=${a.id}`)}>
            <span className="punto" style={{ background: `var(--${tonoAviso(a)})` }} />
            <div>
              <b style={{ fontWeight: 500 }}>{a.titulo}</b>
              <div className="apagado bandeja-texto">{a.mensaje}</div>
              <div className="tenue" style={{ fontSize: 12, marginTop: 2 }}>
                {hace(a.creado_en)}
              </div>
            </div>
          </button>
        ))}
        <Link href="/notificaciones" className="bandeja-pie" onClick={() => setAbierta(false)}>
          Ver todo
          <Icono nombre="derecha" />
        </Link>
      </div>
    </>
  );
}
