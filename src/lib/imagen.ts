/*
 * Copiar o descargar un cuadro como imagen: el cuadro (armado aparte, fuera de
 * la pantalla) va en un SVG con foreignObject junto con las reglas de estilo
 * de la página; el navegador lo dibuja en un lienzo y sale un PNG. Copiar
 * necesita https o localhost.
 *
 * Un SVG dibujado como imagen no carga nada de fuera ni sabe el ancho de la
 * ventana. Para que la imagen salga igual que la pantalla (y cuadre con los
 * anchos medidos aquí) lleva dentro:
 *  - las fuentes IBM Plex en base64: sin ellas el texto sale en otra fuente,
 *    más ancha, y se corta o se desalinea;
 *  - solo los @media que valen en esta ventana, ya resueltos: dentro del SVG
 *    se evaluarían con el ancho de la imagen y cambiarían tamaños y columnas;
 *  - todas las variables de la página ya calculadas (tema, fuentes, colores);
 *  - las reglas «html[data-tema…]» apuntando a la caja de la imagen.
 */

/** Las fuentes ya convertidas (url → data:), para no bajarlas en cada imagen */
const fuentes = new Map<string, Promise<string>>();

function enBase64(url: string) {
  if (!fuentes.has(url)) {
    const p = fetch(url)
      .then((r) => (r.ok ? r.blob() : Promise.reject(new Error(`${r.status}`))))
      .then((b) => new Promise<string>((ok, mal) => Object.assign(new FileReader(), { onload: (e: ProgressEvent<FileReader>) => ok(String(e.target!.result)), onerror: mal }).readAsDataURL(b)));
    p.catch(() => fuentes.delete(url));
    fuentes.set(url, p);
  }
  return fuentes.get(url)!;
}

/** Las caras de los alfabetos que no usamos (cirílico, griego…) no se incrustan: la de latín cubre las tildes y la ñ */
const esLatin = (r: CSSFontFaceRule) => {
  const rango = r.style.getPropertyValue("unicode-range");
  return !rango || /U\+0+-0*FF(?![0-9A-F])/i.test(rango); // Chrome lo escribe «U+0-FF»
};

async function caraIncrustada(r: CSSFontFaceRule, base: string) {
  const urls = [...r.cssText.matchAll(/url\(["']?([^"')]+)["']?\)/g)].map((m) => m[1]).filter((u) => !u.startsWith("data:"));
  let texto = r.cssText;
  for (const u of urls) {
    try {
      texto = texto.split(u).join(await enBase64(new URL(u, base).href));
    } catch {
      return ""; // Sin esa fuente se usa la siguiente de la lista
    }
  }
  return texto;
}

/** Las reglas tal como valen en esta ventana: los @media y @supports, ya resueltos */
async function reglasVigentes(reglas: CSSRuleList, base: string): Promise<string[]> {
  const salida: string[] = [];
  for (const r of reglas) {
    if (r instanceof CSSMediaRule) {
      if (matchMedia(r.conditionText).matches) salida.push(...(await reglasVigentes(r.cssRules, base)));
    } else if (r instanceof CSSSupportsRule) {
      if (CSS.supports(r.conditionText)) salida.push(...(await reglasVigentes(r.cssRules, base)));
    } else if (r instanceof CSSFontFaceRule) {
      if (esLatin(r)) salida.push(await caraIncrustada(r, base));
    } else {
      salida.push(r.cssText);
    }
  }
  return salida;
}

async function cssDeLaPagina() {
  const partes = await Promise.all(
    [...document.styleSheets].map((h) => {
      try {
        return reglasVigentes(h.cssRules, h.href ?? location.href);
      } catch {
        return Promise.resolve([]);
      }
    }),
  );
  return (
    partes
      .flat()
      .join("\n")
      // En la imagen no hay <html>: el tema lo lleva la caja .imagen-raiz
      .replace(/html(?=\[data-tema|:not\(\[data-tema)/g, ".imagen-raiz")
  );
}

/** Dentro de un atributo del XML: ni comillas dobles ni & ni < */
const paraAtributo = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "'");

/** La caja de fuera, igual al medir aquí que al dibujar en el SVG: mismas variables, fuente y tema (el 1.5 es el del body: leído de getComputedStyle saldría en px y no se heredaría bien) */
function estiloRaiz() {
  const raiz = getComputedStyle(document.documentElement);
  const variables = [...raiz]
    .filter((p) => p.startsWith("--"))
    .map((p) => `${p}:${raiz.getPropertyValue(p).trim()}`)
    .join(";");
  const cuerpo = getComputedStyle(document.body);
  return `${variables};background:${raiz.getPropertyValue("--superficie").trim()};color:${raiz.getPropertyValue("--tinta").trim()};font-family:${cuerpo.fontFamily};font-size:${cuerpo.fontSize};line-height:1.5;font-variant-numeric:tabular-nums;text-rendering:geometricPrecision;-webkit-font-smoothing:antialiased`;
}

/** Píxeles de la imagen por cada píxel de pantalla: a 4 el texto se lee nítido aunque la imagen se amplíe o se vea en una pantalla grande */
const ESCALA = 4;
/** Tope de píxeles de la imagen (unos 40 M): con más, el PNG pesa decenas de MB y tarda en copiarse; los cuadros muy grandes bajan la escala */
const PIXELES_MAX = 4e7;

/** Un nodo armado aparte como PNG. Sin ancho fijo, toma el de su contenido */
export async function pngDe(copia: HTMLElement, { escala: pedida = ESCALA, margen = 16 } = {}): Promise<Blob> {
  const css = cssDeLaPagina();
  const tema = document.documentElement.dataset.tema ?? "";
  const estilo = estiloRaiz();

  // Se mide dentro de la misma caja que tendrá en la imagen
  copia.classList.add("reporte-imagen");
  const anchoPedido = copia.style.width;
  copia.style.cssText = anchoPedido ? `width:${anchoPedido}` : "width:max-content";
  const medida = document.createElement("div");
  medida.className = "imagen-raiz";
  medida.dataset.tema = tema;
  medida.style.cssText = `${estilo};position:absolute;left:-99999px;top:0;width:max-content`;
  medida.append(copia);
  document.body.append(medida);
  await document.fonts.ready;
  const ancho = Math.ceil(copia.scrollWidth), alto = Math.ceil(copia.scrollHeight);
  copia.style.cssText = `width:${ancho}px`;
  const xhtml = new XMLSerializer().serializeToString(copia);
  medida.remove();

  // El navegador no dibuja lienzos de más de 16 384 px por lado; y si pasa del tope de píxeles, se baja la escala
  const w = ancho + margen * 2, h = alto + margen * 2;
  const escala = Math.max(1, Math.min(pedida, 16000 / w, 16000 / h, Math.sqrt(PIXELES_MAX / (w * h))));

  // En la imagen nada se anima: una animación de entrada se quedaría en su primer fotograma (invisible)
  const reglas = `${await css}\n*{animation:none !important;transition:none !important}`.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${(ancho + margen * 2) * escala}" height="${(alto + margen * 2) * escala}">
    <foreignObject x="0" y="0" width="${ancho + margen * 2}" height="${alto + margen * 2}" transform="scale(${escala})">
      <div xmlns="http://www.w3.org/1999/xhtml" class="imagen-raiz" data-tema="${paraAtributo(tema)}" style="${paraAtributo(estilo)};padding:${margen}px">
        <style>${reglas}</style>${xhtml}</div></foreignObject></svg>`;
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await img.decode();
  const lienzo = document.createElement("canvas");
  lienzo.width = img.width;
  lienzo.height = img.height;
  lienzo.getContext("2d")!.drawImage(img, 0, 0);
  return new Promise((ok, mal) => lienzo.toBlob((b) => (b ? ok(b) : mal(new Error("No se pudo generar la imagen"))), "image/png"));
}

/** La escritura se pide en el mismo clic, con la imagen como promesa: así el navegador lo permite */
export async function copiarPng(generar: () => Promise<Blob>) {
  await navigator.clipboard.write([new ClipboardItem({ "image/png": generar() })]);
}

export async function descargarPng(generar: () => Promise<Blob>, nombre: string) {
  const png = await generar();
  const url = URL.createObjectURL(png);
  Object.assign(document.createElement("a"), { href: url, download: nombre }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Por qué no se pudo copiar, en palabras */
export function motivoNoCopiar(e: unknown) {
  const m = (e as Error)?.message ?? "";
  if (/focus/i.test(m)) return "Saliste de la pestaña mientras se generaba.";
  if (!window.isSecureContext) return "El navegador solo deja copiar imágenes con el panel en https.";
  return "El navegador no dejó copiarla.";
}
