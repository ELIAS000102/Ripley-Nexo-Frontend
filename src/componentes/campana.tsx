"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icono } from "./icono";
import { marcarNovedadesVistas, useNovedadesSinVer } from "@/lib/novedades";

/*
 * La campana: la novedad de Nexo que aún no has visto. Pulsarla, o «Ver todo»,
 * lleva a la página de novedades, que solo se abre desde aquí (y desde Ajustes).
 * No pregunta nada al servidor: las novedades vienen en la propia aplicación.
 */
export function Campana() {
  const [abierta, setAbierta] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const novedades = useNovedadesSinVer();
  const novedad = novedades[0];
  const total = novedades.length;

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

  const cerrar = () => setAbierta(false);

  return (
    <>
      <button ref={boton} className="btn icono fantasma campana" aria-label={`Novedades${total ? `, ${total} sin ver` : ""}`} aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>
        <Icono nombre="campana" />
        {total > 0 && <span className="n">{total}</span>}
      </button>
      <div ref={caja} className={`bandeja${abierta ? "" : " cerrado"}`} role="dialog" aria-label="Novedades">
        <header>
          <b style={{ fontWeight: 600 }}>Novedades</b>
          <button
            className="btn fantasma chico"
            disabled={!total}
            onClick={() => {
              marcarNovedadesVistas();
              cerrar();
            }}
          >
            Marcar como vistas
          </button>
        </header>
        {novedad ? (
          <Link href={`/notificaciones?version=${novedad.version}`} className="aviso novedad" onClick={cerrar}>
            <span className="punto" style={{ background: "var(--marca-degradado)" }} />
            <div>
              <span className="bandeja-novedad">Novedad · v{novedad.version}</span>
              <b style={{ fontWeight: 500 }}>{novedad.titulo}</b>
              {novedad.resumen && <div className="apagado bandeja-texto">{novedad.resumen}</div>}
            </div>
          </Link>
        ) : (
          <div className="aviso apagado">Estás al día: no hay novedades sin ver.</div>
        )}
        <Link href="/notificaciones" className="bandeja-pie" onClick={cerrar}>
          Ver todas
          <Icono nombre="derecha" />
        </Link>
      </div>
    </>
  );
}
