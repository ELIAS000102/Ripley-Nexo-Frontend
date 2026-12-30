/*
 * El cielo de Año Nuevo, dibujado en un <canvas>: fuegos artificiales, burbujas
 * de champán, papelitos y una cifra que se forma con chispas. Solo pide cuadros
 * mientras haya algo vivo: entre un fuego y otro no gasta nada.
 */

type Chispa = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  edad: number;
  vida: number;
  color: string;
  grosor: number;
  freno: number;
  peso: number;
  /** Cuánto deja detrás, en segundos de vuelo */
  estela: number;
  /** Titila al apagarse */
  titila: boolean;
};
type Cohete = { x: number; y: number; vy: number; meta: number; color: string; tamano: number; fase: number };
/** El fogonazo del centro al estallar */
type Destello = { x: number; y: number; r: number; edad: number; color: string };
type Burbuja = { x: number; y: number; r: number; v: number; fase: number; vaiven: number; alfa: number };
type Papel = { x: number; y: number; vx: number; vy: number; w: number; h: number; giro: number; vg: number; fase: number; color: string };
/** Una chispa de la cifra: va del estallido a su sitio, aguanta y cae */
type Punto = { dx: number; dy: number; color: string; fase: number; cae: number };
type Cifra = { x: number; y: number; edad: number; puntos: Punto[] };

export type Cielo = {
  /** Sube un cohete desde abajo y estalla en ese punto (en px del lienzo) */
  lanzar: (x: number, y: number, tamano?: number) => void;
  /** Un estallido que se ordena hasta formar el texto */
  escribir: (texto: string, x: number, y: number, ancho: number) => void;
  papelitos: (cuantos: number) => void;
  tamano: () => { ancho: number; alto: number };
  /** Parar (pestaña oculta, efectos ligeros) y seguir */
  mover: (si: boolean) => void;
  soltar: () => void;
};

/** En el tema claro, tonos hondos: los pastel no se verían sobre el gris */
const COLORES = {
  claro: ["#79057e", "#b0741a", "#c2317f", "#0f7c86", "#5a3fb4"],
  oscuro: ["#c79af0", "#ffd27a", "#ff86bd", "#6fdcd4", "#fff0cf"],
};
const BURBUJA = { claro: "164,112,24", oscuro: "255,216,146" };
const TAU = Math.PI * 2;
const azar = (a: number, b: number) => a + Math.random() * (b - a);
const uno = <T,>(xs: readonly T[]) => xs[Math.floor(Math.random() * xs.length)];

export function crearCielo(lienzo: HTMLCanvasElement, { burbujas = false, siempreOscuro = false } = {}): Cielo | null {
  const c = lienzo.getContext("2d");
  if (!c) return null;
  const html = document.documentElement;
  const tema = () => (siempreOscuro || html.dataset.tema === "oscuro" ? "oscuro" : "claro");

  let ancho = 0;
  let alto = 0;
  let cuadro = 0;
  let antes = 0;
  let activo = false;
  let chispas: Chispa[] = [];
  let cohetes: Cohete[] = [];
  let destellos: Destello[] = [];
  let papeles: Papel[] = [];
  let cifras: Cifra[] = [];
  let gas: Burbuja[] = [];

  const nuevaBurbuja = (abajo: boolean): Burbuja => {
    const r = 1 + Math.random() ** 2 * 3.4;
    return { x: Math.random() * ancho, y: abajo ? alto + 8 : Math.random() * alto, r, v: 12 + r * 9 + Math.random() * 10, fase: Math.random() * TAU, vaiven: 3 + Math.random() * 7, alfa: azar(0.35, 0.8) };
  };

  const medir = () => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    ancho = lienzo.clientWidth;
    alto = lienzo.clientHeight;
    lienzo.width = Math.round(ancho * dpr);
    lienzo.height = Math.round(alto * dpr);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (burbujas) gas = Array.from({ length: Math.min(80, Math.round((ancho * alto) / 20000)) }, (_, i) => gas[i] ?? nuevaBurbuja(false));
    pedir();
  };

  const estallar = ({ x, y, color, tamano }: Cohete) => {
    destellos.push({ x, y, r: 105 * tamano, edad: 0, color });
    const colores = COLORES[tema()];
    const segundo = uno(colores);
    const forma = uno(["esfera", "esfera", "anillo", "palmera", "doble"] as const);
    const cuantas = forma === "palmera" ? 44 : forma === "anillo" ? 54 : 110;
    for (let i = 0; i < cuantas; i++) {
      const a = (i / cuantas) * TAU + Math.random() * 0.12;
      // En la esfera hay chispas a todas las distancias; en el anillo van juntas
      const fuerza = forma === "anillo" ? azar(0.94, 1.02) : forma === "doble" ? (i % 2 ? azar(0.9, 1) : azar(0.4, 0.5)) : Math.sqrt(azar(0.08, 1));
      const v = 250 * tamano * fuerza;
      chispas.push({
        x,
        y,
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v * (forma === "anillo" ? 0.72 : 1),
        edad: 0,
        vida: forma === "palmera" ? azar(1.5, 2.2) : azar(1, 1.7),
        color: forma === "palmera" ? colores[1] : forma === "doble" && i % 2 ? segundo : color,
        grosor: forma === "palmera" ? 1.9 : azar(1.1, 1.8),
        freno: forma === "palmera" ? 1.7 : 2.3,
        peso: forma === "palmera" ? 90 : 46,
        estela: forma === "palmera" ? 0.2 : 0.11,
        titila: forma !== "palmera" && Math.random() < 0.45,
      });
    }
  };

  const pintar = (ahora: number) => {
    const dt = Math.min(0.05, (ahora - (antes || ahora)) / 1000);
    antes = ahora;
    c.clearRect(0, 0, ancho, alto);
    c.lineCap = "round";

    if (gas.length) {
      const tono = BURBUJA[tema()];
      c.lineWidth = 0.9;
      for (const b of gas) {
        b.y -= b.v * dt;
        b.fase += dt * 1.4;
        if (b.y < -10) Object.assign(b, nuevaBurbuja(true));
        const x = b.x + Math.sin(b.fase) * b.vaiven;
        c.strokeStyle = `rgba(${tono},${b.alfa})`;
        c.fillStyle = `rgba(${tono},${b.alfa * 0.22})`;
        c.beginPath();
        c.arc(x, b.y, b.r, 0, TAU);
        c.fill();
        c.stroke();
      }
    }

    const llegan: Cohete[] = [];
    cohetes = cohetes.filter((k) => {
      k.y += k.vy * dt;
      k.fase += dt * 26;
      if (k.y <= k.meta) {
        llegan.push(k);
        return false;
      }
      // La estela, con un temblor leve
      const x = k.x + Math.sin(k.fase) * 0.8;
      const g = c.createLinearGradient(x, k.y, x, k.y + 46);
      g.addColorStop(0, k.color);
      g.addColorStop(1, `${k.color}00`);
      c.strokeStyle = g;
      c.lineWidth = 1.8;
      c.beginPath();
      c.moveTo(x, k.y);
      c.lineTo(k.x, k.y + 46);
      c.stroke();
      return true;
    });
    llegan.forEach(estallar);

    destellos = destellos.filter((d) => {
      d.edad += dt;
      const queda = 1 - d.edad / 0.45;
      if (queda <= 0) return false;
      const g = c.createRadialGradient(d.x, d.y, 0, d.x, d.y, d.r);
      g.addColorStop(0, d.color);
      g.addColorStop(1, `${d.color}00`);
      c.globalAlpha = queda * queda * 0.5;
      c.fillStyle = g;
      c.fillRect(d.x - d.r, d.y - d.r, d.r * 2, d.r * 2);
      return true;
    });

    chispas = chispas.filter((k) => {
      k.edad += dt;
      if (k.edad >= k.vida) return false;
      const frena = Math.exp(-k.freno * dt);
      k.vx *= frena;
      k.vy = k.vy * frena + k.peso * dt;
      k.x += k.vx * dt;
      k.y += k.vy * dt;
      const queda = 1 - k.edad / k.vida;
      c.globalAlpha = Math.min(1, queda * 1.6) * (k.titila && queda < 0.45 && Math.random() < 0.5 ? 0.15 : 1);
      c.strokeStyle = k.color;
      c.lineWidth = k.grosor;
      c.beginPath();
      c.moveTo(k.x - k.vx * k.estela, k.y - k.vy * k.estela);
      c.lineTo(k.x, k.y);
      c.stroke();
      return true;
    });

    cifras = cifras.filter((f) => {
      f.edad += dt;
      const abre = 1 - (1 - Math.min(1, f.edad / 0.95)) ** 4;
      let quedan = false;
      for (const p of f.puntos) {
        const cae = Math.max(0, f.edad - p.cae);
        const alfa = 1 - cae / 1.5;
        if (alfa <= 0) continue;
        quedan = true;
        c.globalAlpha = alfa * (0.72 + 0.28 * Math.sin(f.edad * 9 + p.fase));
        c.fillStyle = p.color;
        c.beginPath();
        c.arc(f.x + p.dx * abre + Math.sin(p.fase) * cae * 14, f.y + p.dy * abre + cae * cae * 90, 1.7, 0, TAU);
        c.fill();
      }
      return quedan;
    });

    papeles = papeles.filter((p) => {
      p.fase += dt * 3;
      p.giro += p.vg * dt;
      p.x += (p.vx + Math.sin(p.fase) * 26) * dt;
      p.y += p.vy * dt;
      if (p.y > alto + 12) return false;
      c.globalAlpha = 0.92;
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.giro);
      // Al voltearse se estrecha: parece que da la vuelta en el aire
      c.scale(1, Math.cos(p.fase * 1.7));
      c.fillStyle = p.color;
      c.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      c.restore();
      return true;
    });

    c.globalAlpha = 1;
    cuadro = 0;
    pedir();
  };

  const hayAlgo = () => gas.length + cohetes.length + destellos.length + chispas.length + cifras.length + papeles.length > 0;
  function pedir() {
    if (!activo || cuadro) return;
    if (hayAlgo()) cuadro = requestAnimationFrame(pintar);
    else antes = 0;
  }

  medir();
  const observador = new ResizeObserver(medir);
  observador.observe(lienzo);

  return {
    lanzar(x, y, tamano = 1) {
      if (!activo) return;
      // Sale de abajo, pero nunca tarda más de un segundo y pico en llegar
      cohetes.push({ x, y: alto + 10, vy: -(alto + 10 - y) / azar(0.95, 1.25), meta: y, color: uno(COLORES[tema()]), tamano, fase: Math.random() * TAU });
      pedir();
    },
    escribir(texto, x, y, anchoTexto) {
      if (!activo) return;
      cifras.push({ x, y, edad: 0, puntos: puntosDe(texto, anchoTexto, COLORES[tema()]) });
      pedir();
    },
    papelitos(cuantos) {
      if (!activo) return;
      const colores = COLORES[tema()];
      for (let i = 0; i < cuantos; i++)
        papeles.push({ x: Math.random() * ancho, y: azar(-alto * 0.7, -10), vx: azar(-12, 12), vy: azar(70, 150), w: azar(5, 9), h: azar(8, 14), giro: Math.random() * TAU, vg: azar(-3, 3), fase: Math.random() * TAU, color: uno(colores) });
      pedir();
    },
    tamano: () => ({ ancho, alto }),
    mover(si) {
      if (activo === si) return;
      activo = si;
      if (si) return pedir();
      cancelAnimationFrame(cuadro);
      cuadro = antes = 0;
      cohetes = [];
      destellos = [];
      chispas = [];
      cifras = [];
      papeles = [];
      c.clearRect(0, 0, ancho, alto);
    },
    soltar() {
      activo = false;
      cancelAnimationFrame(cuadro);
      observador.disconnect();
    },
  };
}

/** Los puntos que dibujan un texto, medidos desde su centro */
function puntosDe(texto: string, ancho: number, colores: string[]): Punto[] {
  const hoja = document.createElement("canvas");
  const c = hoja.getContext("2d", { willReadFrequently: true });
  if (!c) return [];
  const letra = (px: number) => `600 ${px}px ${getComputedStyle(document.body).fontFamily}`;
  c.font = letra(100);
  const px = (ancho / c.measureText(texto).width) * 100;
  const w = (hoja.width = Math.ceil(ancho));
  const h = (hoja.height = Math.ceil(px));
  c.font = letra(px);
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(texto, w / 2, h / 2);
  const { data } = c.getImageData(0, 0, w, h);
  const paso = Math.max(5, ancho / 88);
  const puntos: Punto[] = [];
  for (let y = paso / 2; y < h; y += paso)
    for (let x = paso / 2; x < w; x += paso)
      if (data[(Math.floor(y) * w + Math.floor(x)) * 4 + 3] > 128)
        // De izquierda a derecha, del oro al violeta: los colores no se mezclan al azar
        puntos.push({ dx: x - w / 2 + azar(-1, 1), dy: y - h / 2 + azar(-1, 1), color: Math.random() < 0.22 ? colores[4] : x / w + azar(-0.18, 0.18) < 0.5 ? colores[1] : colores[0], fase: Math.random() * TAU, cae: azar(3.6, 4.6) });
  return puntos;
}

/**
 * Mantiene un cielo en marcha solo cuando se ve y se puede: pestaña visible,
 * efectos completos y sin «reducir movimiento». Devuelve cómo soltarlo.
 */
export function vigilarMovimiento(alCambiar: (mover: boolean) => void) {
  const html = document.documentElement;
  const quieta = matchMedia("(prefers-reduced-motion: reduce)");
  const decidir = () => alCambiar(document.visibilityState === "visible" && html.dataset.efectos !== "ligeros" && !quieta.matches);
  const observador = new MutationObserver(decidir);
  observador.observe(html, { attributes: true, attributeFilter: ["data-efectos"] });
  document.addEventListener("visibilitychange", decidir);
  quieta.addEventListener("change", decidir);
  decidir();
  return () => {
    observador.disconnect();
    document.removeEventListener("visibilitychange", decidir);
    quieta.removeEventListener("change", decidir);
  };
}
