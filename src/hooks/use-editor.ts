import { useEffect, useRef, useState } from "react";

/** Avisa antes de salir de la página (o recargarla) con cambios sin guardar */
export function useAvisarAlSalir(hayCambios: boolean) {
  useEffect(() => {
    if (!hayCambios) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", avisar);
    return () => removeEventListener("beforeunload", avisar);
  }, [hayCambios]);
}

/**
 * Si la barra de guardar se ve: cuando la de arriba sale de la pantalla, la
 * página enseña otra abajo. `lista` = la barra ya está pintada.
 */
export function useBarraVisible(lista = true) {
  const barra = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = barra.current;
    if (!lista || !el) return;
    const o = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    o.observe(el);
    return () => o.disconnect();
  }, [lista]);
  return [barra, visible] as const;
}
