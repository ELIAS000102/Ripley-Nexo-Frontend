"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Icono } from "./icono";
import { useSesion } from "@/hooks/use-sesion";
import { celebrar } from "@/lib/anio-nuevo";
import { marcarNovedadesVistas, useNovedadesSinVer } from "@/lib/novedades";
import { marcarSaludoLeido, saludoEnCampana, saludoPara, useSaludoAnio } from "@/lib/saludo-anio";

/*
 * La campana: la novedad de Nexo que aún no has visto. Pulsarla, o «Ver todo»,
 * lleva a la página de novedades, que solo se abre desde aquí (y desde Ajustes).
 * No pregunta nada al servidor: las novedades vienen en la propia aplicación.
 * En enero guarda además el saludo de Año Nuevo, para ver la celebración de nuevo.
 */
export function Campana() {
  const [abierta, setAbierta] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const novedades = useNovedadesSinVer();
  const novedad = novedades[0];
  const usuario = useSesion().sesion?.usuario;
  const estadoSaludo = useSaludoAnio(usuario?.id);
  const saludo = usuario && estadoSaludo !== "no" && saludoEnCampana() ? saludoPara(usuario) : null;
  const total = novedades.length + (saludo && estadoSaludo === "sin-leer" ? 1 : 0);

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
              marcarSaludoLeido(usuario?.id);
              cerrar();
            }}
          >
            Marcar como vistas
          </button>
        </header>
        {saludo && (
          <button
            type="button"
            className="aviso saludo"
            onClick={() => {
              marcarSaludoLeido(usuario?.id);
              cerrar();
              celebrar(saludo);
            }}
          >
            <span className="punto saludo-anio" />
            <span>
              <b style={{ fontWeight: 500 }}>{saludo.titulo}</b>
              <span className="apagado bandeja-texto">{saludo.texto}</span>
              <span className="saludo-ver">Ver la celebración de nuevo</span>
            </span>
          </button>
        )}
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
