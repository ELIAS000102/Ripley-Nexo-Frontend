/*
 * Copiar o descargar un cuadro como imagen, como en el panel de prueba: el
 * cuadro (armado aparte, fuera de la pantalla) va en un SVG con foreignObject
 * junto con las reglas de estilo de la página y los colores del tema; el
 * navegador lo dibuja en un lienzo y sale un PNG. Copiar necesita https o
 * localhost.
 */

const VARIABLES_TEMA = ["--lienzo", "--superficie", "--superficie-2", "--campo", "--tinta", "--tinta-2", "--apagado", "--tenue", "--linea", "--linea-2", "--primario", "--primario-suave", "--primario-borde", "--lateral", "--bien", "--bien-suave", "--alerta", "--alerta-suave", "--mal", "--mal-suave"];

/** Un nodo armado aparte como PNG. Sin ancho fijo, toma el de su contenido */
export async function pngDe(copia: HTMLElement, { escala = 2, margen = 16 } = {}): Promise<Blob> {
  copia.classList.add("reporte-imagen");
  const anchoPedido = copia.style.width;
  copia.style.cssText = `position:absolute;left:-99999px;top:0;${anchoPedido ? `width:${anchoPedido}` : "width:max-content"}`;
  document.body.append(copia);
  const ancho = Math.ceil(copia.scrollWidth), alto = Math.ceil(copia.scrollHeight);
  copia.style.cssText = `width:${ancho}px`;
  const xhtml = new XMLSerializer().serializeToString(copia);
  copia.remove();

  const reglas = [...document.styleSheets]
    .flatMap((h) => {
      try {
        return [...h.cssRules].map((r) => r.cssText);
      } catch {
        return [];
      }
    })
    .join("\n");
  const raiz = getComputedStyle(document.documentElement);
  const variables = VARIABLES_TEMA.map((v) => `${v}:${raiz.getPropertyValue(v)}`).join(";");
  const fondo = raiz.getPropertyValue("--superficie").trim();
  // Todo viaja dentro de un XML: las comillas de la fuente y los & y < del CSS se escapan o lo rompen
  const fuente = getComputedStyle(document.body).fontFamily.replace(/"/g, "'");
  // En la imagen nada se anima: una animación de entrada se quedaría en su primer fotograma (invisible)
  const css = `${reglas}\n*{animation:none !important;transition:none !important}`.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${(ancho + margen * 2) * escala}" height="${(alto + margen * 2) * escala}">
    <foreignObject x="0" y="0" width="${ancho + margen * 2}" height="${alto + margen * 2}" transform="scale(${escala})">
      <div xmlns="http://www.w3.org/1999/xhtml" style="${variables};padding:${margen}px;background:${fondo};color:${raiz.getPropertyValue("--tinta")};font-family:${fuente};font-size:14px;font-variant-numeric:tabular-nums">
        <style>${css}</style>${xhtml}</div></foreignObject></svg>`;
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
