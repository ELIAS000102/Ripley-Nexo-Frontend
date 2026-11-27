"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { escala } from "@/lib/escala";

/*
 * Paneles flotantes: los desplegables, el calendario, los menús y los editores
 * se abren junto a lo que se pulsó, encima de todo. Se cierran al pulsar fuera
 * o con Esc (el de más arriba primero: un desplegable dentro de un panel no
 * cierra el panel) y se recolocan al desplazar, al cambiar el tamaño de la
 * ventana y cuando su contenido cambia de alto.
 */

interface EnPila {
  panel: HTMLElement;
  ancla: HTMLElement;
  cerrar: () => void;
}
const pila: EnPila[] = [];
let escuchando = false;

function escuchar() {
  if (escuchando || typeof document === "undefined") return;
  escuchando = true;
  document.addEventListener(
    "pointerdown",
    (e) => {
      for (let k = pila.length - 1; k >= 0; k--) {
        const f = pila[k];
        if (f.panel.contains(e.target as Node) || f.ancla.contains(e.target as Node)) break;
        f.cerrar();
      }
    },
    true,
  );
  document.addEventListener(
    "keydown",
    (e) => {
      if (e.key !== "Escape" || !pila.length) return;
      e.stopImmediatePropagation();
      const f = pila[pila.length - 1];
      f.cerrar();
      f.ancla.focus?.();
    },
    true,
  );
}

/** Cierra todos los paneles abiertos (al cambiar de página, por ejemplo) */
export function cerrarTodos() {
  [...pila].reverse().forEach((f) => f.cerrar());
}

/** Un panel abierto o cerrado, con la referencia a lo que lo abre */
export function useFlotante<T extends HTMLElement = HTMLButtonElement>() {
  const [abierto, setAbierto] = useState(false);
  const ancla = useRef<T>(null);
  const abrir = useCallback(() => setAbierto(true), []);
  const cerrar = useCallback(() => setAbierto(false), []);
  const alternar = useCallback(() => setAbierto((a) => !a), []);
  return { abierto, abrir, cerrar, alternar, ancla };
}

export interface PropsFlotante {
  abierto: boolean;
  onCerrar: () => void;
  ancla: RefObject<HTMLElement | null>;
  children: ReactNode;
  clase?: string;
  alinear?: "inicio" | "fin" | "centro";
  ancho?: number;
  /** Prefiere abrirse hacia arriba (la barra de abajo) */
  lado?: "arriba";
  id?: string;
}

export function Flotante({ abierto, onCerrar, ancla, children, clase = "", alinear = "inicio", ancho, lado, id }: PropsFlotante) {
  const [montado, setMontado] = useState(abierto);
  const [visible, setVisible] = useState(false);
  const [direccion, setDireccion] = useState<"abajo" | "arriba">("abajo");
  const panel = useRef<HTMLDivElement>(null);
  const cerrarRef = useRef(onCerrar);
  useLayoutEffect(() => {
    cerrarRef.current = onCerrar;
  });
  // Dentro de la barra de abajo (fija) el panel también es fijo: no se va con el desplazamiento
  const fijo = useRef(false);
  const [esFijo, setEsFijo] = useState(false);

  // Se monta al abrir y se desmonta tras la animación de salida
  useEffect(() => {
    if (abierto) {
      setMontado(true);
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }
    setVisible(false);
    const t = setTimeout(() => setMontado(false), 160);
    return () => clearTimeout(t);
  }, [abierto]);

  const colocar = useCallback(() => {
    const p = panel.current, a = ancla.current;
    if (!p || !a) return;
    // Todo en píxeles de pantalla y, al escribirlo en el estilo, se pasa a los del panel (su escala)
    const z = escala();
    const r = a.getBoundingClientRect();
    const alto = p.offsetHeight * z, anchoP = p.offsetWidth * z;
    const dx = fijo.current ? 0 : scrollX, dy = fijo.current ? 0 : scrollY;
    const cabeAbajo = r.bottom + 6 + alto <= innerHeight, cabeArriba = r.top - 6 - alto >= 0;
    const abajo = lado === "arriba" ? !cabeArriba && cabeAbajo : cabeAbajo || !cabeArriba;
    const top = abajo ? r.bottom + 6 : r.top - 6 - alto;
    let left = alinear === "fin" ? r.right - anchoP : alinear === "centro" ? r.left + r.width / 2 - anchoP / 2 : r.left;
    left = Math.max(8, Math.min(left, innerWidth - anchoP - 8));
    p.style.top = `${(top + dy) / z}px`;
    p.style.left = `${(left + dx) / z}px`;
    setDireccion(abajo ? "abajo" : "arriba");
  }, [ancla, alinear, lado]);

  useLayoutEffect(() => {
    if (!montado || !panel.current || !ancla.current) return;
    fijo.current = !!ancla.current.closest(".barra-grupo, .flotante-fijo");
    panel.current.style.position = fijo.current ? "fixed" : "absolute";
    setEsFijo(fijo.current);
    colocar();
  }, [montado, colocar, ancla]);

  // En la pila mientras está abierto; aria-expanded en el ancla
  useEffect(() => {
    if (!abierto || !montado || !panel.current || !ancla.current) return;
    escuchar();
    const entrada: EnPila = { panel: panel.current, ancla: ancla.current, cerrar: () => cerrarRef.current() };
    pila.push(entrada);
    const a = ancla.current;
    a.setAttribute("aria-expanded", "true");
    const alMover = () => colocar();
    addEventListener("resize", alMover);
    addEventListener("scroll", alMover, true);
    const observador = new ResizeObserver(alMover);
    observador.observe(panel.current);
    return () => {
      const k = pila.indexOf(entrada);
      if (k >= 0) pila.splice(k, 1);
      a.setAttribute("aria-expanded", "false");
      removeEventListener("resize", alMover);
      removeEventListener("scroll", alMover, true);
      observador.disconnect();
    };
  }, [abierto, montado, ancla, colocar]);

  if (!montado || typeof document === "undefined") return null;
  return createPortal(
    <div
      ref={panel}
      id={id}
      className={`flotante-panel ${clase}${visible && abierto ? " abierto" : ""}${!abierto ? " saliendo" : ""}${esFijo ? " flotante-fijo" : ""}`}
      style={{ width: ancho, top: 0, left: 0, position: esFijo ? "fixed" : "absolute" }}
      data-lado={direccion}
    >
      {children}
    </div>,
    document.body,
  );
}

/** Flechas arriba y abajo, Inicio y Fin entre las opciones de un panel */
export function navegarConFlechas(e: React.KeyboardEvent<HTMLElement>, selector: string) {
  const ops = [...e.currentTarget.querySelectorAll<HTMLButtonElement>(selector)].filter((o) => !o.disabled);
  const k = ops.indexOf(document.activeElement as HTMLButtonElement);
  const ir = (o?: HTMLElement) => {
    e.preventDefault();
    o?.focus();
  };
  if (e.key === "ArrowDown") ir(ops[Math.min(k + 1, ops.length - 1)]);
  if (e.key === "ArrowUp") ir(ops[Math.max(k - 1, 0)]);
  if (e.key === "Home") ir(ops[0]);
  if (e.key === "End") ir(ops.at(-1));
}

/** Pone el foco en el primer elemento que encaje, al abrir un panel */
export function useFocoInicial(abierto: boolean, contenedor: RefObject<HTMLElement | null>, selector: string) {
  useEffect(() => {
    if (!abierto) return;
    const t = setTimeout(() => contenedor.current?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }), 30);
    return () => clearTimeout(t);
  }, [abierto, contenedor, selector]);
}
