"use client";

import {
  useEffect,
  useRef,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
} from "react";
import { escala } from "@/lib/escala";

/** Lo que hay que mover el mouse para que sea un arrastre: menos, es un clic */
const UMBRAL = 4;

/**
 * Arrastrar una tabla ancha hacia los lados con el mouse, como en el reporte
 * de CDs. Un clic quieto sigue siendo un clic (y el clic derecho, su menú): el
 * arrastre empieza al mover unos píxeles con el botón apretado, y el clic que
 * llega al soltar se descarta. En pantallas táctiles ya se desliza solo.
 *
 * Marca el contenedor con `se-arrastra` cuando hay algo que arrastrar (para el
 * cursor de mano) y con `arrastrando` mientras se arrastra. Devuelve los
 * manejadores para ponerlos en el mismo elemento que `ref`.
 */
export function useArrastreLateral<T extends HTMLElement>(
  ref: RefObject<T | null>,
) {
  const arrastre = useRef<{
    id: number;
    x: number;
    inicio: number;
    movido: boolean;
  } | null>(null);
  const recien = useRef(false);

  const desborda = (el: HTMLElement) => el.scrollWidth - el.clientWidth > 2;
  const medir = () => {
    const el = ref.current;
    if (el) el.classList.toggle("se-arrastra", desborda(el));
  };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const marcar = () => el.classList.toggle("se-arrastra", desborda(el));
    marcar();
    const o = new ResizeObserver(marcar);
    o.observe(el);
    if (el.firstElementChild) o.observe(el.firstElementChild);
    return () => o.disconnect();
  }, [ref]);

  const terminar = () => {
    const a = arrastre.current;
    arrastre.current = null;
    if (!a?.movido) return;
    ref.current?.classList.remove("arrastrando");
    // El clic que llega al soltar no es un clic
    recien.current = true;
    setTimeout(() => (recien.current = false), 0);
  };

  const props = {
    onPointerEnter: medir,
    onPointerDown: (e: PointerEvent<T>) => {
      const el = ref.current;
      if (!el || e.pointerType !== "mouse" || e.button !== 0) return;
      if (!desborda(el)) return;
      // Los controles de dentro siguen funcionando como siempre
      if (
        (e.target as HTMLElement).closest("button, a, input, select, textarea")
      )
        return;
      arrastre.current = {
        id: e.pointerId,
        x: e.clientX,
        inicio: el.scrollLeft,
        movido: false,
      };
    },
    onPointerMove: (e: PointerEvent<T>) => {
      const el = ref.current;
      const a = arrastre.current;
      if (!el || !a || e.pointerId !== a.id) return;
      // Se soltó fuera antes de empezar
      if (!(e.buttons & 1)) return terminar();
      const dx = (e.clientX - a.x) / escala();
      if (!a.movido) {
        if (Math.abs(dx) < UMBRAL) return;
        a.movido = true;
        el.setPointerCapture(e.pointerId);
        el.classList.add("arrastrando");
        window.getSelection()?.removeAllRanges();
      }
      el.scrollLeft = a.inicio - dx;
    },
    onPointerUp: terminar,
    onPointerCancel: terminar,
    onClickCapture: (e: MouseEvent<T>) => {
      if (!recien.current) return;
      recien.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };

  return props;
}
