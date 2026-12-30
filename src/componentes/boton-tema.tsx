"use client";

import { Icono } from "./icono";
import { useTema } from "@/hooks/use-tema";
import { cambiarConFoco } from "@/lib/foco-tema";

/** Sol o luna: al pulsarlo, el tema nuevo se abre desde el botón como la luz de un foco */
export function BotonTema({ chico = false }: { chico?: boolean }) {
  const { tema, alternar } = useTema();
  const oscuro = tema === "oscuro";
  const texto = oscuro ? "Cambiar a tema claro" : "Cambiar a tema oscuro";
  return (
    <button
      type="button"
      className={`btn icono fantasma boton-tema${chico ? " chico" : ""}`}
      aria-label={texto}
      data-etiqueta={texto}
      onClick={(e) => cambiarConFoco(e.currentTarget, alternar)}
    >
      <Icono nombre={oscuro ? "sol" : "luna"} />
    </button>
  );
}
