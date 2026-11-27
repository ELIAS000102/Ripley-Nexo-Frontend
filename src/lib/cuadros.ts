/*
 * Lo que hace un cuadro del chat cuando no cabe a lo ancho (las barras de
 * desplazamiento están ocultas en todo el panel):
 * - una barra propia con flechas y un asa que se arrastra;
 * - arrastrar el cuadro con el mouse lo mueve, como un mapa;
 * - con el foco en el cuadro, las flechas del teclado lo mueven;
 * - «Ampliar» lo abre a pantalla completa (Esc o el velo lo cierran).
 * Devuelve la función que lo deshace todo (al cambiar o desmontar el mensaje).
 */

import { escala } from "./escala";

const DURA_MS = 320;

/** Desplaza con animación propia: el «smooth» del navegador no avanza en todos los entornos */
function deslizar(el: HTMLElement, hasta: number) {
  const max = el.scrollWidth - el.clientWidth;
  const fin = Math.max(0, Math.min(max, hasta));
  const desde = el.scrollLeft;
  if (Math.abs(fin - desde) < 1) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.scrollLeft = fin;
    return;
  }
  const t0 = performance.now();
  const paso = (t: number) => {
    const k = Math.min(1, (t - t0) / DURA_MS);
    el.scrollLeft = desde + (fin - desde) * (1 - Math.pow(1 - k, 3));
    if (k < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}

/** Copiar para Excel o como imagen: lo resuelve quien activa (tiene los avisos) */
export type AccionCuadro = (accion: "tsv" | "png", cuadro: HTMLElement, boton: HTMLButtonElement) => void;

function activarUno(t: HTMLElement, alAccion: AccionCuadro): () => void {
  const cuerpo = t.querySelector<HTMLElement>(".md-tabla-cuerpo");
  const pista = t.querySelector<HTMLElement>(".md-tabla-pista");
  const asa = t.querySelector<HTMLElement>(".md-tabla-asa");
  if (!cuerpo || !pista || !asa) return () => undefined;
  const quitar: (() => void)[] = [];
  const en = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Document, tipo: K, fn: (e: HTMLElementEventMap[K]) => void, op?: AddEventListenerOptions) => {
    el.addEventListener(tipo, fn as EventListener, op);
    quitar.push(() => el.removeEventListener(tipo, fn as EventListener, op));
  };

  /* La barra sigue a lo que se ve */
  const medir = () => {
    const ancho = cuerpo.scrollWidth;
    const visible = cuerpo.clientWidth;
    const max = ancho - visible;
    const ancha = max > 2;
    t.classList.toggle("ancha", ancha);
    t.classList.toggle("sigue", ancha && cuerpo.scrollLeft < max - 2);
    t.classList.toggle("empezado", cuerpo.scrollLeft > 2);
    if (!ancha) return;
    const largo = pista.clientWidth;
    const w = Math.max(36, (largo * visible) / ancho);
    asa.style.width = `${w}px`;
    asa.style.transform = `translateX(${(largo - w) * (cuerpo.scrollLeft / max)}px)`;
  };
  medir();
  en(cuerpo, "scroll", medir, { passive: true });
  const obs = new ResizeObserver(medir);
  obs.observe(cuerpo);
  obs.observe(pista);
  quitar.push(() => obs.disconnect());

  /* Copiar: con su propio oyente, para que funcione también con el cuadro ampliado (fuera del mensaje) */
  t.querySelectorAll<HTMLButtonElement>('[data-accion="tsv"], [data-accion="png"]').forEach((b) => en(b, "click", () => alAccion(b.dataset.accion as "tsv" | "png", t, b)));

  /* Flechas de la barra: casi una pantalla de columnas por pulsación */
  t.querySelectorAll<HTMLButtonElement>("[data-desliz]").forEach((b) =>
    en(b, "click", () => deslizar(cuerpo, cuerpo.scrollLeft + Number(b.dataset.desliz) * cuerpo.clientWidth * 0.8)),
  );

  /* La pista: un clic salta hacia ahí; el asa se arrastra */
  en(pista, "pointerdown", (e) => {
    const max = cuerpo.scrollWidth - cuerpo.clientWidth;
    const caja = pista.getBoundingClientRect();
    const factor = cuerpo.scrollWidth / caja.width;
    if (e.target !== asa) {
      const asaCaja = asa.getBoundingClientRect();
      deslizar(cuerpo, cuerpo.scrollLeft + (e.clientX < asaCaja.left ? -1 : 1) * cuerpo.clientWidth * 0.8);
      return;
    }
    e.preventDefault();
    const x0 = e.clientX;
    const s0 = cuerpo.scrollLeft;
    asa.setPointerCapture(e.pointerId);
    t.classList.add("arrastrando");
    const mover = (m: PointerEvent) => (cuerpo.scrollLeft = Math.max(0, Math.min(max, s0 + (m.clientX - x0) * factor)));
    const soltar = () => {
      t.classList.remove("arrastrando");
      asa.removeEventListener("pointermove", mover);
      asa.removeEventListener("pointerup", soltar);
      asa.removeEventListener("pointercancel", soltar);
    };
    asa.addEventListener("pointermove", mover);
    asa.addEventListener("pointerup", soltar);
    asa.addEventListener("pointercancel", soltar);
  });

  /* Arrastrar el cuadro con el mouse lo mueve; un clic quieto sigue siendo un clic (y se puede seleccionar con doble clic) */
  en(cuerpo, "pointerdown", (e) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || !t.classList.contains("ancha")) return;
    if ((e.target as HTMLElement).closest("a, button")) return;
    const x0 = e.clientX;
    const s0 = cuerpo.scrollLeft;
    let moviendo = false;
    const mover = (m: PointerEvent) => {
      const dx = (m.clientX - x0) / escala();
      if (!moviendo && Math.abs(dx) < 6) return;
      if (!moviendo) {
        moviendo = true;
        cuerpo.setPointerCapture(e.pointerId);
        t.classList.add("arrastrando");
        getSelection()?.removeAllRanges();
      }
      cuerpo.scrollLeft = s0 - dx;
    };
    const soltar = () => {
      t.classList.remove("arrastrando");
      cuerpo.removeEventListener("pointermove", mover);
      cuerpo.removeEventListener("pointerup", soltar);
      cuerpo.removeEventListener("pointercancel", soltar);
    };
    cuerpo.addEventListener("pointermove", mover);
    cuerpo.addEventListener("pointerup", soltar);
    cuerpo.addEventListener("pointercancel", soltar);
  });

  /* Teclado: flechas (un trozo), Inicio y Fin */
  en(cuerpo, "keydown", (e) => {
    const a = { ArrowLeft: cuerpo.scrollLeft - 160, ArrowRight: cuerpo.scrollLeft + 160, Home: 0, End: cuerpo.scrollWidth } as Record<string, number>;
    if (!(e.key in a) || !t.classList.contains("ancha")) return;
    e.preventDefault();
    deslizar(cuerpo, a[e.key]);
  });

  /* Ampliar: el cuadro se mueve a una capa sobre todo y vuelve a su sitio al cerrar */
  let cerrarAmpliado: (() => void) | null = null;
  const ampliar = t.querySelector<HTMLButtonElement>('[data-accion="ampliar"]');
  if (ampliar) {
    const etiqueta = ampliar.querySelector("span");
    en(ampliar, "click", () => {
      if (cerrarAmpliado) return cerrarAmpliado();
      const marca = document.createComment("cuadro");
      t.before(marca);
      const capa = document.createElement("div");
      capa.className = "md-tabla-capa";
      const velo = document.createElement("div");
      velo.className = "md-tabla-velo";
      capa.append(velo, t);
      document.body.append(capa);
      t.classList.add("ampliada");
      if (etiqueta) etiqueta.textContent = "Cerrar";
      ampliar.title = "Volver al chat (Esc)";
      cuerpo.focus({ preventScroll: true });
      const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && cerrarAmpliado?.();
      document.addEventListener("keydown", alTeclear);
      velo.addEventListener("click", () => cerrarAmpliado?.());
      cerrarAmpliado = () => {
        document.removeEventListener("keydown", alTeclear);
        t.classList.remove("ampliada");
        marca.replaceWith(t);
        capa.remove();
        if (etiqueta) etiqueta.textContent = "Ampliar";
        ampliar.title = "Ver el cuadro a pantalla completa";
        cerrarAmpliado = null;
        requestAnimationFrame(medir);
      };
      requestAnimationFrame(medir);
    });
    quitar.push(() => cerrarAmpliado?.());
  }

  return () => quitar.forEach((f) => f());
}

/** Activa todos los cuadros de un mensaje */
export function activarCuadros(raiz: HTMLElement, alAccion: AccionCuadro): () => void {
  const deshacer = Array.from(raiz.querySelectorAll<HTMLElement>(".md-tabla")).map((t) => activarUno(t, alAccion));
  return () => deshacer.forEach((f) => f());
}
