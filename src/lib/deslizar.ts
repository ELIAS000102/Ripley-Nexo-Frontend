import { flushSync } from "react-dom";
import { escala } from "./escala";

/** Igual que --plegar en estilos/menu.css: el menú y el contenido se mueven a la par */
const RITMO = { duration: 320, easing: "cubic-bezier(0.4, 0, 0.2, 1)" };

/**
 * Pliega o abre el menú y acompaña el contenido hasta su sitio. El contenido
 * toma su ancho nuevo de una vez y solo se desliza, así las tablas grandes no se
 * recalculan en cada cuadro. Con «Efectos ligeros» o «reducir movimiento» no se
 * desliza.
 */
export function conDeslizamiento(contenido: HTMLElement | null, cambiar: () => void) {
  const antes = contenido?.getBoundingClientRect().left ?? 0;
  flushSync(cambiar);
  if (!contenido || document.documentElement.dataset.efectos === "ligeros" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  // Si se pulsó a mitad, sigue desde donde iba
  contenido.getAnimations().forEach((a) => a.cancel());
  const recorrido = (antes - contenido.getBoundingClientRect().left) / escala();
  if (!recorrido) return;
  contenido.animate({ translate: [`${recorrido}px`, "0px"] }, RITMO);
  // Las barras flotantes van centradas en el contenido: recorren la mitad
  document.querySelectorAll(".pendientes, .barra-grupo").forEach((b) => b.animate({ translate: [`${recorrido / 2}px`, "0px"] }, RITMO));
}
