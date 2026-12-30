"use client";

import { useEffect, useRef } from "react";
import { fijarFaviconBase, vigilarFavicon } from "@/lib/avisos-monitoreo";
import { releerApariencia } from "@/lib/apariencia";
import { aplicarNavidad, useNavidad } from "@/lib/navidad";
import "@/estilos/navidad.css";

/*
 * Navidad: pone la marca en <html> (de ella cuelgan los estilos de
 * estilos/navidad.css), el favicon con gorro y la nieve del fondo.
 * Va dentro del fondo, detrás de todo: la nieve solo se ve entre los paneles,
 * nunca encima. Sin movimiento con «Efectos ligeros» o «reducir movimiento».
 */
export function Navidad() {
  const activa = useNavidad();

  // La apariencia elegida para todos: se pregunta al abrir; los cambios llegan en vivo
  useEffect(() => void releerApariencia(), []);

  // Que el favicon puesto (con gorro o con alerta) no lo pise Next al cambiar de apartado
  useEffect(() => vigilarFavicon(), []);

  useEffect(() => {
    aplicarNavidad();
    if (!activa) {
      fijarFaviconBase(null);
      return;
    }
    let vigente = true;
    void faviconConGorro().then((url) => vigente && url && fijarFaviconBase(url));
    return () => {
      vigente = false;
    };
  }, [activa]);

  return activa ? <Nieve /> : null;
}

/* ───────── El favicon: la N con su gorro, dibujada al momento ───────── */

const cargar = (src: string) =>
  new Promise<HTMLImageElement | null>((ok) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = src;
  });

async function faviconConGorro(): Promise<string | null> {
  const [n, gorro] = await Promise.all([cargar("/marca/nexo-simbolo.webp"), cargar("/marca/gorro-navidad.svg")]);
  if (!n || !gorro) return null;
  const lienzo = document.createElement("canvas");
  lienzo.width = lienzo.height = 64;
  const c = lienzo.getContext("2d");
  if (!c) return null;
  // La N un poco más chica y abajo, para que el gorro quepa entero
  c.drawImage(n, 10, 22, 52, 52 * (277 / 357));
  const w = 38;
  const h = w * (100 / 124);
  c.save();
  c.translate(5 + w * 0.3, 4 + h * 0.8);
  c.rotate((-12 * Math.PI) / 180);
  c.drawImage(gorro, -w * 0.3, -h * 0.8, w, h);
  c.restore();
  return lienzo.toDataURL("image/png");
}

/* ───────── La nieve ───────── */

type Copo = { x: number; y: number; r: number; v: number; fase: number; vaiven: number; alfa: number };

function Nieve() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const lienzo = ref.current;
    const c = lienzo?.getContext("2d");
    if (!lienzo || !c) return;
    const html = document.documentElement;
    const quieta = matchMedia("(prefers-reduced-motion: reduce)");

    let copos: Copo[] = [];
    let ancho = 0;
    let alto = 0;
    let color = "255,255,255";
    let cuadro = 0;
    let antes = 0;

    const nuevo = (arriba: boolean): Copo => {
      const r = 0.8 + Math.random() ** 2 * 2.6;
      return {
        x: Math.random() * ancho,
        y: arriba ? -10 : Math.random() * alto,
        r,
        // Los grandes caen más rápido: parecen más cerca
        v: 14 + r * 12 + Math.random() * 10,
        fase: Math.random() * Math.PI * 2,
        vaiven: 6 + Math.random() * 14,
        alfa: 0.35 + Math.random() * 0.5,
      };
    };

    const medir = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      ancho = innerWidth;
      alto = innerHeight;
      lienzo.width = ancho * dpr;
      lienzo.height = alto * dpr;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cuantos = Math.min(140, Math.round((ancho * alto) / 13000));
      copos = Array.from({ length: cuantos }, (_, i) => copos[i] ?? nuevo(false));
    };
    const leerColor = () => {
      color = getComputedStyle(html).getPropertyValue("--nieve").trim() || "255,255,255";
    };

    const pintar = (ahora: number) => {
      const dt = Math.min(0.05, (ahora - (antes || ahora)) / 1000);
      antes = ahora;
      c.clearRect(0, 0, ancho, alto);
      for (const k of copos) {
        k.y += k.v * dt;
        k.fase += dt * 0.9;
        const x = k.x + Math.sin(k.fase) * k.vaiven;
        if (k.y > alto + 10) Object.assign(k, nuevo(true));
        c.fillStyle = `rgba(${color},${k.alfa})`;
        if (k.r > 2.5) estrella(c, x, k.y, k.r * 1.5, k.fase);
        else {
          c.beginPath();
          c.arc(x, k.y, k.r, 0, Math.PI * 2);
          c.fill();
        }
      }
      cuadro = requestAnimationFrame(pintar);
    };

    // Solo se mueve si se ve: pestaña visible, efectos completos y sin «reducir movimiento»
    const decidir = () => {
      cancelAnimationFrame(cuadro);
      antes = 0;
      const mover = document.visibilityState === "visible" && html.dataset.efectos !== "ligeros" && !quieta.matches;
      lienzo.style.display = mover ? "" : "none";
      if (mover) cuadro = requestAnimationFrame(pintar);
    };

    medir();
    leerColor();
    decidir();
    const observador = new MutationObserver(() => {
      leerColor();
      decidir();
    });
    observador.observe(html, { attributes: true, attributeFilter: ["data-tema", "data-efectos"] });
    addEventListener("resize", medir);
    document.addEventListener("visibilitychange", decidir);
    quieta.addEventListener("change", decidir);
    return () => {
      cancelAnimationFrame(cuadro);
      observador.disconnect();
      removeEventListener("resize", medir);
      document.removeEventListener("visibilitychange", decidir);
      quieta.removeEventListener("change", decidir);
    };
  }, []);

  return <canvas ref={ref} className="nieve" aria-hidden="true" />;
}

/** Un copo de seis brazos, para los grandes */
function estrella(c: CanvasRenderingContext2D, x: number, y: number, r: number, giro: number) {
  c.save();
  c.translate(x, y);
  c.rotate(giro * 0.3);
  c.strokeStyle = c.fillStyle;
  c.lineWidth = Math.max(0.8, r / 4);
  c.lineCap = "round";
  c.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    c.moveTo(0, 0);
    c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    // Las ramitas de cada brazo
    const mx = Math.cos(a) * r * 0.55;
    const my = Math.sin(a) * r * 0.55;
    c.moveTo(mx, my);
    c.lineTo(mx + Math.cos(a + 0.7) * r * 0.3, my + Math.sin(a + 0.7) * r * 0.3);
    c.moveTo(mx, my);
    c.lineTo(mx + Math.cos(a - 0.7) * r * 0.3, my + Math.sin(a - 0.7) * r * 0.3);
  }
  c.stroke();
  c.restore();
}
