import { flushSync } from "react-dom";
import { escala } from "./escala";

/**
 * El cambio de tema como un foco: la luz sale del botón y, al abrirse, descubre
 * el tema nuevo sobre el viejo (los estilos, en estilos/menu.css). El navegador
 * guarda una foto de antes y otra de después (View Transitions) y solo se anima
 * el círculo que las separa. Sin esa función, con «Efectos ligeros» o con
 * «reducir movimiento», el tema cambia al instante.
 */
let ultima: ViewTransition | null = null;

export function cambiarConFoco(boton: HTMLElement, cambiar: () => void) {
  const raiz = document.documentElement;
  if (!document.startViewTransition || raiz.dataset.efectos === "ligeros" || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    cambiar();
    return;
  }
  const r = boton.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  // En porcentaje, para que no dependa de la escala del panel; el radio llega a la esquina más lejana (180 es el borde difuso)
  raiz.style.setProperty("--foco-x", `${(x / innerWidth) * 100}%`);
  raiz.style.setProperty("--foco-y", `${(y / innerHeight) * 100}%`);
  raiz.style.setProperty("--foco-fin", `${Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) / Math.min(1, escala()) + 180}px`);
  raiz.dataset.foco = "si";

  const luz = document.createElement("div");
  luz.className = "foco-luz";
  luz.setAttribute("aria-hidden", "true");

  const esta = document.startViewTransition(() => {
    document.querySelectorAll(".foco-luz").forEach((n) => n.remove());
    document.body.append(luz);
    flushSync(cambiar);
  });
  ultima = esta;
  const terminar = () => {
    luz.remove();
    // Si se pulsó otra vez a mitad, los datos ya son del foco nuevo
    if (ultima !== esta) return;
    ultima = null;
    delete raiz.dataset.foco;
    for (const v of ["--foco-x", "--foco-y", "--foco-fin"]) raiz.style.removeProperty(v);
  };
  esta.ready.catch(() => {});
  esta.finished.then(terminar, terminar);
}
