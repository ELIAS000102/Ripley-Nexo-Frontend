"use client";

import { Suspense, useEffect } from "react";
import { AnioNuevo, Celebraciones } from "@/componentes/anio-nuevo";
import { Nieve } from "@/componentes/navidad";
import { aplicarAnioNuevo, useAnioNuevo } from "@/lib/anio-nuevo";
import { releerApariencia } from "@/lib/apariencia";
import { fijarFaviconBase, vigilarFavicon } from "@/lib/avisos-monitoreo";
import { aplicarNavidad, useNavidad } from "@/lib/navidad";

/*
 * La apariencia de temporada: pone su marca en <html> (de ella cuelgan sus
 * estilos), el favicon con su gorro y lo que se mueve en el fondo.
 */
export function Temporada() {
  const navidad = useNavidad();
  const anioNuevo = useAnioNuevo();
  const gorro = navidad ? "/marca/gorro-navidad.svg" : anioNuevo ? "/marca/gorro-fiesta.svg" : null;

  // La apariencia elegida para todos: se pregunta al abrir; los cambios llegan en vivo
  useEffect(() => void releerApariencia(), []);

  // Que el favicon puesto (con gorro o con alerta) no lo pise Next al cambiar de apartado
  useEffect(() => vigilarFavicon(), []);

  useEffect(() => {
    aplicarNavidad();
    aplicarAnioNuevo();
  }, [navidad, anioNuevo]);

  useEffect(() => {
    if (!gorro) return fijarFaviconBase(null);
    let vigente = true;
    void faviconConGorro(gorro).then((url) => vigente && url && fijarFaviconBase(url));
    return () => {
      vigente = false;
    };
  }, [gorro]);

  return (
    <>
      {navidad && <Nieve />}
      {anioNuevo && <AnioNuevo />}
      {/* Lee la ruta: sin Suspense, las páginas no se podrían preparar al compilar */}
      <Suspense>
        <Celebraciones />
      </Suspense>
    </>
  );
}

/* ───────── El favicon: la N con su gorro, dibujada al momento ───────── */

const cargar = (src: string) =>
  new Promise<HTMLImageElement | null>((ok) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => ok(null);
    img.src = src;
  });

async function faviconConGorro(cual: string): Promise<string | null> {
  const [n, gorro] = await Promise.all([cargar("/marca/nexo-simbolo.webp"), cargar(cual)]);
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
