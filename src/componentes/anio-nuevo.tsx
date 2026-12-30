"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { Bandera } from "@/componentes/bandera";
import { NOMBRE_PAIS } from "@/hooks/use-pais";
import { useAhora } from "@/hooks/use-ahora";
import type { Usuario } from "@/lib/api/sesion";
import { useSesion } from "@/hooks/use-sesion";
import { avisarSaludo, faltaSaludar, marcarSaludado, saludoPara } from "@/lib/saludo-anio";
import { anioCelebrado, anioNuevoApagado, celebrar, medianoche, PAISES_FIESTA, suscribirCelebracion, useAnioNuevo, type Celebracion } from "@/lib/anio-nuevo";
import { crearCielo, vigilarMovimiento, type Cielo } from "@/lib/fuegos";
import "@/estilos/anio-nuevo.css";

/*
 * Año Nuevo: los fuegos y las burbujas del fondo (detrás de todo, solo se ven
 * entre los paneles), la cuenta atrás de Chile y de Perú, y la celebración.
 * Sin movimiento con «Efectos ligeros» o «reducir movimiento». Los adornos son
 * estilos (estilos/anio-nuevo.css).
 */
export function AnioNuevo() {
  const entrada = usePathname() === "/entrar";
  return <LienzoFuegos key={String(entrada)} clase="cielo" burbujas cada={[3200, 6800]} zonas={entrada ? ZONAS_FORMULARIO : ZONAS_FONDO} tamano={[0.55, 0.95]} />;
}

/** Lo que se espera al abrir, para que el panel ya esté pintado debajo */
const ESPERA_MS = 1200;

/**
 * Las celebraciones, siempre montadas: la medianoche de cada país para quien
 * está en Nexo, y el saludo personal, una sola vez, para quien vuelve después.
 * Ninguna sale a quien apagó el Año Nuevo en sus Ajustes.
 */
export function Celebraciones() {
  const [fiesta, setFiesta] = useState<(Celebracion & { id: number }) | null>(null);
  const enPanel = usePathname() !== "/entrar";
  const { sesion } = useSesion();
  const persona = useRef<Usuario | null>(null);
  useEffect(() => {
    persona.current = (enPanel && sesion?.usuario) || null;
  });

  useEffect(() => suscribirCelebracion((c) => setFiesta({ ...c, id: Date.now() })), []);

  // La medianoche de cada país, si Nexo está a la vista en ese momento
  useEffect(() => {
    const anio = anioCelebrado();
    const relojes = PAISES_FIESTA.map(({ pais, zona }) => {
      const llega = medianoche(anio, zona);
      const falta = llega - Date.now();
      // setTimeout no cuenta más de 24 días
      if (falta <= 0 || falta > 20 * 86_400_000) return undefined;
      return setTimeout(() => {
        // Si es la medianoche de la persona, desde ahora lo tiene en sus notificaciones
        avisarSaludo();
        // Con el equipo suspendido, el aviso llega tarde: el saludo personal sale al volver
        if (document.hidden || Date.now() - llega > 60_000 || anioNuevoApagado()) return;
        const texto = pais === "CL" ? "Chile ya está en el nuevo año; en Perú faltan dos horas." : "Ya es año nuevo en Perú y en Chile.";
        const u = persona.current;
        if (u && faltaSaludar(u.id)) {
          marcarSaludado(u.id);
          celebrar({ ...saludoPara(u), texto, guardada: true });
        } else celebrar({ anio, titulo: `¡Feliz ${anio}, ${NOMBRE_PAIS[pais]}!`, texto });
        // Un respiro: el reloj de la página puede adelantarse unos milisegundos
      }, falta + 250);
    });
    return () => relojes.forEach(clearTimeout);
  }, []);

  // El saludo de quien no estaba: al abrir el panel, o al volver a una pestaña que quedó abierta
  const id = enPanel ? sesion?.usuario.id : undefined;
  useEffect(() => {
    if (!id) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const revisar = () => {
      clearTimeout(t);
      avisarSaludo();
      if (document.hidden || anioNuevoApagado() || !faltaSaludar(id)) return;
      t = setTimeout(() => {
        // Otra pestaña pudo adelantarse
        if (document.hidden || !persona.current || !faltaSaludar(id)) return;
        marcarSaludado(id);
        celebrar({ ...saludoPara(persona.current), guardada: true });
      }, ESPERA_MS);
    };
    revisar();
    document.addEventListener("visibilitychange", revisar);
    addEventListener("focus", revisar);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", revisar);
      removeEventListener("focus", revisar);
    };
  }, [id]);

  return fiesta && createPortal(<Fiesta key={fiesta.id} {...fiesta} alAcabar={() => setFiesta(null)} />, document.body);
}

/** El cielo del panel de la entrada, detrás del mapa */
export function CieloEntrada() {
  return useAnioNuevo() ? <LienzoFuegos clase="cielo" burbujas={false} cada={[1500, 3400]} zonas={ZONAS_ENTRADA} tamano={[0.6, 1]} /> : null;
}

/** Dónde estallan los fuegos, en fracciones del lienzo */
type Zona = { x: [number, number]; y: [number, number] };
/** Entre la barra y el primer panel, que es donde queda fondo a la vista, y alguno más abajo. A la izquierda no: ahí van los títulos y las pestañas */
const ZONAS_FONDO: Zona[] = [
  { x: [0.7, 0.95], y: [0.09, 0.2] },
  { x: [0.42, 0.96], y: [0.3, 0.6] },
];
/** En la entrada, alrededor del formulario */
const ZONAS_FORMULARIO: Zona[] = [
  { x: [0.56, 0.95], y: [0.06, 0.12] },
  { x: [0.94, 0.98], y: [0.2, 0.6] },
  { x: [0.56, 0.95], y: [0.7, 0.85] },
];
/** El mar y los lados del mapa: el país los taparía */
const ZONAS_ENTRADA: Zona[] = [
  { x: [0.08, 0.2], y: [0.4, 0.58] },
  { x: [0.36, 0.48], y: [0.06, 0.13] },
  { x: [0.8, 0.95], y: [0.05, 0.13] },
  { x: [0.8, 0.94], y: [0.32, 0.46] },
];

const entre = ([a, b]: readonly [number, number]) => a + Math.random() * (b - a);

function LienzoFuegos({ clase, burbujas, cada, zonas, tamano }: { clase: string; burbujas: boolean; cada: [number, number]; zonas: Zona[]; tamano: [number, number] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // Lo de cada sitio es fijo: se lee al montar
  const [opciones] = useState({ burbujas, cada, zonas, tamano });

  useEffect(() => {
    const cielo = ref.current && crearCielo(ref.current, { burbujas: opciones.burbujas });
    if (!cielo) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const lanzar = () => {
      const { ancho, alto } = cielo.tamano();
      const zona = opciones.zonas[Math.floor(Math.random() * opciones.zonas.length)];
      cielo.lanzar(entre(zona.x) * ancho, entre(zona.y) * alto, entre(opciones.tamano));
      t = setTimeout(lanzar, entre(opciones.cada));
    };
    const soltar = vigilarMovimiento((mover) => {
      clearTimeout(t);
      cielo.mover(mover);
      if (mover) t = setTimeout(lanzar, 700);
    });
    return () => {
      clearTimeout(t);
      soltar();
      cielo.soltar();
    };
  }, [opciones]);

  return <canvas ref={ref} className={clase} aria-hidden="true" />;
}

/* ───────── La celebración ───────── */

const DURA_MS = 10_500;

/** Los fuegos encima de todo. No estorba: deja pasar los clics, y con un clic o una tecla se va */
function Fiesta({ anio, titulo, texto, guardada, alAcabar }: Celebracion & { alAcabar: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [saliendo, setSaliendo] = useState(false);
  const acabar = useRef(alAcabar);
  useEffect(() => {
    acabar.current = alAcabar;
  });

  useEffect(() => {
    let cielo: Cielo | null = null;
    let relojes: ReturnType<typeof setTimeout>[] = [];
    const en = (ms: number, hacer: () => void) => relojes.push(setTimeout(hacer, ms));

    const soltarMovimiento = vigilarMovimiento((mover) => {
      if (!mover || cielo || !ref.current) return cielo?.mover(mover);
      cielo = crearCielo(ref.current, { siempreOscuro: true });
      if (!cielo) return;
      cielo.mover(true);
      const { ancho, alto } = cielo.tamano();
      const fuego = (x: number, y: number, t: number) => cielo?.lanzar(x * ancho, y * alto, t);
      // Dos cohetes abren, el año se escribe en el cielo y al final va todo junto
      en(100, () => fuego(0.24, 0.3, 1.2));
      en(350, () => fuego(0.76, 0.26, 1.2));
      en(1500, () => cielo?.escribir(String(anio), ancho / 2, alto * 0.36, Math.min(620, ancho * 0.72)));
      en(1700, () => cielo?.papelitos(Math.min(130, Math.round(ancho / 9))));
      for (let i = 0; i < 9; i++) en(2600 + i * 420, () => fuego(i % 2 ? entre([0.72, 0.95]) : entre([0.05, 0.28]), entre([0.14, 0.5]), entre([0.8, 1.35])));
      for (let i = 0; i < 9; i++) en(6300 + i * 160, () => fuego(entre([0.1, 0.9]), entre([0.12, 0.45]), entre([0.9, 1.6])));
    });

    const salir = () => {
      setSaliendo(true);
      en(600, () => acabar.current());
    };
    en(DURA_MS, salir);
    // El clic o la tecla que la abrió ya pasó; el siguiente la cierra
    const alTocar = () => {
      relojes.forEach(clearTimeout);
      relojes = [];
      salir();
    };
    const escuchar = setTimeout(() => {
      addEventListener("pointerdown", alTocar, { once: true });
      addEventListener("keydown", alTocar, { once: true });
    }, 400);

    return () => {
      clearTimeout(escuchar);
      relojes.forEach(clearTimeout);
      removeEventListener("pointerdown", alTocar);
      removeEventListener("keydown", alTocar);
      soltarMovimiento();
      cielo?.soltar();
    };
  }, [anio]);

  return (
    <div className={`fiesta${saliendo ? " saliendo" : ""}`} role="status">
      <canvas ref={ref} aria-hidden="true" />
      <div className="fiesta-texto">
        <b>{titulo}</b>
        <span>{texto}</span>
        {guardada && <small>Queda guardado en tus notificaciones.</small>}
      </div>
    </div>
  );
}

/* ───────── La cuenta atrás ───────── */

const dos = (n: number) => String(n).padStart(2, "0");

/** «1 d 05:12:33», o corta, «1 d 05 h»; el último día, siempre con segundos */
function faltan(ms: number, corta: boolean): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const dias = Math.floor(s / 86400);
  const horas = Math.floor((s % 86400) / 3600);
  if (dias && corta) return `${dias} d ${dos(horas)} h`;
  return `${dias ? `${dias} d ` : ""}${dos(horas)}:${dos(Math.floor((s % 3600) / 60))}:${dos(s % 60)}`;
}

/** Cuánto falta en cada país. `sitio`: el panel de la entrada, su formulario (celular) o el menú */
export function CuentaAnio({ sitio }: { sitio: "entrada" | "formulario" | "menu" }) {
  return useAnioNuevo() ? <Cuenta sitio={sitio} /> : null;
}

function Cuenta({ sitio }: { sitio: "entrada" | "formulario" | "menu" }) {
  const ahora = useAhora();
  const [anio] = useState(anioCelebrado);
  const [paises] = useState(() => PAISES_FIESTA.map((p) => ({ ...p, llega: medianoche(anio, p.zona) })));

  return (
    <div className={`cuenta-anio en-${sitio}`} role="group" aria-label={`Lo que falta para el ${anio}`}>
      <Cifras anio={anio} />
      <dl>
        {paises.map(({ pais, llega }) => (
          <div key={pais}>
            <dt>
              <Bandera pais={pais} ancho={sitio === "entrada" ? 16 : 13} />
              {NOMBRE_PAIS[pais]}
            </dt>
            <dd>{llega > ahora ? faltan(llega - ahora, sitio === "menu") : `Ya es ${anio}`}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** El año en grande: las cifras que cambian ruedan del que se va al que llega */
function Cifras({ anio }: { anio: number }) {
  const antes = String(anio - 1);
  return (
    <span className="cifras-anio" role="img" aria-label={String(anio)}>
      {[...String(anio)].map((n, i) =>
        n === antes[i] ? (
          <span key={i}>{n}</span>
        ) : (
          <span key={i} className="rueda">
            <i>
              <b>{antes[i]}</b>
              <b>{n}</b>
            </i>
          </span>
        ),
      )}
    </span>
  );
}
