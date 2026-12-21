"use client";

import { useLayoutEffect, useRef } from "react";
import { escala } from "@/lib/escala";

/**
 * Para las páginas que en escritorio no se desplazan (Simulación, Atajos): la
 * sección ocupa justo el alto que queda bajo la cabecera y cada columna se
 * desplaza por dentro. Escribe ese alto en `--alto-disp` (en píxeles del panel);
 * el CSS decide en qué anchos usarlo. Se mide dónde empieza la sección porque la
 * cabecera puede ocupar una o dos líneas, y se vuelve a medir cuando cambia lo
 * que la rodea (una barra o un aviso que aparece encima).
 */
export function useAltoDisponible<T extends HTMLElement = HTMLDivElement>() {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const medir = () => {
      const el = ref.current;
      if (!el) return;
      const arriba = (el.getBoundingClientRect().top + scrollY) / escala();
      // 40 px: el margen de abajo del contenido, para que la página no llegue a desplazarse
      el.style.setProperty("--alto-disp", `calc(100vh / var(--escala) - ${Math.ceil(arriba) + 40}px)`);
    };
    medir();
    addEventListener("resize", medir);
    // Lo de arriba puede crecer o encogerse sin que cambie la ventana (una barra o un aviso que aparece)
    const padre = ref.current?.parentElement;
    const observador = padre ? new ResizeObserver(medir) : null;
    if (padre) observador?.observe(padre);
    return () => {
      removeEventListener("resize", medir);
      observador?.disconnect();
    };
  }, []);
  return ref;
}
