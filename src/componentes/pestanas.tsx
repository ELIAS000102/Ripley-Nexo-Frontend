"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";

/**
 * Las pestañas de un reporte, como las del G12 y el ST: una raya que se
 * desliza bajo la elegida. Cada una puede llevar una cifra al lado.
 */
export function Pestanas<T extends string>({
  pestanas,
  valor,
  onCambio,
}: {
  pestanas: [T, string, ReactNode?][];
  valor: T;
  onCambio: (p: T) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const raya = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const mover = () => {
      const b = nav.current?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (b && raya.current) {
        raya.current.style.width = `${b.offsetWidth}px`;
        raya.current.style.transform = `translateX(${b.offsetLeft}px)`;
      }
    };
    mover();
    const o = new ResizeObserver(mover);
    if (nav.current) o.observe(nav.current);
    return () => o.disconnect();
  });
  return (
    <nav className="g12-pestanas" role="tablist" ref={nav}>
      <span className="raya" ref={raya} aria-hidden="true" />
      {pestanas.map(([p, nombre, cuenta]) => (
        <button key={p} role="tab" aria-selected={p === valor} onClick={() => onCambio(p)}>
          {nombre}
          {cuenta}
        </button>
      ))}
    </nav>
  );
}
