"use client";

import { useEffect, useRef } from "react";

/**
 * Hace `accion` cuando alguno de `valores` cambia de verdad respecto a la vez
 * anterior. Al cambiar de apartado, la página no se desmonta: se oculta, y al
 * volver sus efectos se repiten. Un useEffect normal volvería entonces a
 * consultar o a reiniciar lo escrito; este solo actúa si los valores cambiaron.
 *
 * Con `alMontar`, también actúa la primera vez que la página se monta.
 */
export function useAlCambiar(valores: readonly unknown[], accion: () => void, { alMontar = false }: { alMontar?: boolean } = {}) {
  const previos = useRef<readonly unknown[] | null>(null);
  const ultimaAccion = useRef(accion);

  useEffect(() => {
    ultimaAccion.current = accion;
  });

  useEffect(() => {
    const antes = previos.current;
    previos.current = valores;
    const cambio = antes === null ? alMontar : valores.length !== antes.length || valores.some((v, i) => !Object.is(v, antes[i]));
    if (cambio) ultimaAccion.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, valores);
}
