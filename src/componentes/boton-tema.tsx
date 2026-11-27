"use client";

import { Icono } from "./icono";
import { useTema } from "@/hooks/use-tema";

export function BotonTema() {
  const { tema, alternar } = useTema();
  const oscuro = tema === "oscuro";
  return (
    <button type="button" className="btn icono fantasma" aria-label={oscuro ? "Cambiar a tema claro" : "Cambiar a tema oscuro"} onClick={alternar}>
      <Icono nombre={oscuro ? "sol" : "luna"} />
    </button>
  );
}
