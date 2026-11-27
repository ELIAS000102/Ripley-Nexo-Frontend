/*
 * Markdown del agente a HTML, sin riesgo de inyección: se escapa TODO el texto
 * antes de tocar nada y las únicas etiquetas que existen después son las que
 * genera este código. Cubre lo que usa Nora: párrafos, negritas, cursivas,
 * código, títulos, listas, citas, bloques de código y tablas.
 */

import { ICONOS } from "@/componentes/icono";

const escapar =(t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** Negritas, cursivas, código y enlaces https, sobre texto ya escapado */
function enLinea(t: string) {
  return t
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/__([^_]+)__/g, "<strong>$1</strong>")
    .replace(/(^|[\s(])\*([^*\s][^*]*?)\*(?=[\s).,;:!?]|$)/g, "$1<em>$2</em>")
    .replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}

const ICONO_AMPLIAR = '<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/>';

/** Los botones de cada cuadro; el mensaje los atiende por delegación (data-accion) */
const svg = (d: string) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const BOTONES_TABLA =
  `<button type="button" class="md-tabla-btn" data-accion="tsv" title="Copiar para pegar en Excel">${svg(ICONOS.tabla)}<span>Copiar</span></button>` +
  `<button type="button" class="md-tabla-btn" data-accion="png" title="Copiar como imagen">${svg(ICONOS.copiar)}<span>Imagen</span></button>` +
  `<button type="button" class="md-tabla-btn" data-accion="ampliar" title="Ver el cuadro a pantalla completa">${svg(ICONO_AMPLIAR)}<span>Ampliar</span></button>`;

/** Un estado al comienzo de una celda («cerrado · asignado 100») se pinta como etiqueta */
const ESTADOS: Record<string, string> = {
  abierto: "bien", abierta: "bien", activo: "bien", activa: "bien", habilitado: "bien", habilitada: "bien", "sí": "bien",
  cerrado: "mal", cerrada: "mal", inactivo: "mal", inactiva: "mal", cortado: "mal", cortada: "mal", deshabilitado: "mal", deshabilitada: "mal",
  no: "tenue",
};
const PALABRA_ESTADO = "abiert[oa]|cerrad[oa]|activ[oa]|inactiv[oa]|cortad[oa]|habilitad[oa]|deshabilitad[oa]";
function conEstado(c: string) {
  // «Sí»/«No» solo si son toda la celda: «No aplica» se queda como texto
  const etiqueta = (m: string) => `<span class="md-estado ${ESTADOS[m.toLowerCase()] ?? ""}">${m}</span>`;
  // Al comienzo («cerrado · asignado 100») o al final («1000 / 342 / 658 CERRADA»)
  // «no se pudo: Ya estaba inactiva.» → aviso y su motivo
  const fallo = /^no se pudo:?\s*(.*)$/i.exec(c);
  if (fallo) return `<span class="md-fallo">${svg(ICONOS.info)}No se pudo</span>${fallo[1] ? `<span class="md-fallo-motivo">${fallo[1]}</span>` : ""}`;
  return c
    .replace(new RegExp(`^(?:(${PALABRA_ESTADO})(?=\\s|$)|(sí|no)$)`, "i"), etiqueta)
    .replace(new RegExp(`(?<=\\s)(${PALABRA_ESTADO.toUpperCase()})$`), etiqueta);
}

/*
 * Una celda de texto. Las largas se dejan partir en varias líneas para que la
 * tabla se ajuste al ancho. En Antes y Quedó (con «otro», la celda de enfrente
 * de la misma fila) se parte por sus « · » en trozos enteros y se marca lo que
 * no está en la otra: en Quedó lo nuevo, en Antes lo que se fue. El « · » va
 * pegado al final de su trozo: una línea nunca empieza por él.
 */
const LARGA = 46;
function celdaTexto(c: string, otro: string | null, lado: "nuevo" | "viejo") {
  const trozos = c.split(/\s+·\s+/).map(compactarDias);
  const larga = c.length > LARGA;
  if (otro !== null && trozos.length < 2) {
    const cambio = compactarDias(c.trim()) !== compactarDias(otro.trim());
    const clase = [larga ? "larga" : "", cambio ? (lado === "nuevo" ? "md-nuevo" : "md-previo") : ""].filter(Boolean).join(" ");
    const flecha = cambio && lado === "nuevo" ? `<span class="md-flecha" aria-label="cambió a">${svg(ICONOS.derecha)}</span>` : "";
    return `<td${clase ? ` class="${clase}"` : ""}>${flecha}${conEstado(enLinea(trozos.join(" · ")))}</td>`;
  }
  if (otro === null || trozos.length < 2) return `<td${larga ? ' class="larga"' : ""}>${conEstado(enLinea(trozos.join(" · ")))}</td>`;
  const delOtro = new Set(otro.split(/\s+·\s+/).map(compactarDias));
  const html = trozos
    .map((t, k) => {
      const cambio = delOtro.has(t) ? "" : lado === "nuevo" ? " md-cambio" : " md-quitado";
      const sep = k < trozos.length - 1 ? '<span class="md-sep" aria-hidden="true">·</span>' : "";
      return `<span class="md-pieza${t.length > 34 ? " suelta" : ""}"><span class="md-trozo${cambio}">${conEstado(enLinea(t))}</span>${sep}</span>`;
    })
    .join("");
  return `<td class="${larga ? "larga" : "partida"}"><span class="md-trozos">${html}</span></td>`;
}

/** «Vista previa: cortar el CD 20026» → etiqueta «Vista previa» y el resto como título */
function tituloCuadro(t: string) {
  if (!t) return "Resultado";
  const m = /^(vista previa|cambios aplicados|aplicado|resumen)\s*:\s*(.+)$/i.exec(t);
  return m ? `<span class="md-tabla-tipo">${m[1]}</span>${m[2]}` : t;
}

/** «Lu 23:59, Ma 23:59, …, Do 23:59» con la misma hora los siete días → «Lu–Do 23:59» */
function compactarDias(t: string) {
  return t.replace(/\b(Lu|Lun)\s+(\d{1,2}:\d{2})(?:,\s*(?:Ma|Mar|Mi|Mié|Ju|Jue|Vi|Vie|Sa|Sáb|Do|Dom)\s+\2){6}\b/g, "Lu–Do $2");
}

/** La barra para moverse a lo ancho (solo se ve si el cuadro no cabe): flechas, pista y su asa */
const DESLIZADOR =
  `<div class="md-tabla-desliz">` +
  `<button type="button" class="md-tabla-flecha" data-desliz="-1" aria-label="Columnas anteriores">${svg(ICONOS.izquierda)}</button>` +
  `<div class="md-tabla-pista"><i class="md-tabla-asa"></i></div>` +
  `<button type="button" class="md-tabla-flecha" data-desliz="1" aria-label="Columnas siguientes">${svg(ICONOS.derecha)}</button>` +
  `<span class="md-tabla-pista-ayuda">Arrastra el cuadro o usa las flechas</span>` +
  `</div>`;

const esFilaTabla =(l: string) => /^\s*\|.*\|\s*$/.test(l);
const esSeparador = (l: string) => /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(l);
const celdas = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function markdownAHtml(md: string): string {
  const lineas = escapar(String(md ?? "").replace(/\r\n/g, "\n")).split("\n");
  const html: string[] = [];
  let i = 0;
  while (i < lineas.length) {
    const l = lineas[i];
    if (!l.trim()) {
      i++;
      continue;
    }
    // Bloque de código
    if (/^\s*```/.test(l)) {
      const cuerpo: string[] = [];
      i++;
      while (i < lineas.length && !/^\s*```/.test(lineas[i])) cuerpo.push(lineas[i++]);
      i++;
      html.push(`<pre><code>${cuerpo.join("\n")}</code></pre>`);
      continue;
    }
    // Tabla: cabecera, separador y filas
    if (esFilaTabla(l) && i + 1 < lineas.length && esSeparador(lineas[i + 1])) {
      const cab = celdas(l);
      i += 2;
      const filas: string[][] = [];
      while (i < lineas.length && esFilaTabla(lineas[i])) filas.push(celdas(lineas[i++]));
      const num = (c: string) => /^[-+]?[\d.,]+\s*%?$/.test(c.replace(/<[^>]+>/g, ""));
      // Un párrafo solo en negrita justo antes («**Vista previa: …**») es el título del cuadro
      const previo = /^<p><strong>((?:(?!<\/?strong>).)*)<\/strong>:?<\/p>$/.exec(html.at(-1) ?? "");
      if (previo) html.pop();
      const titulo = previo?.[1] ?? "";
      // Cada celda lleva el nombre de su columna: en el celular la fila se ve como ficha («Columna: valor»)
      const etiquetas = cab.map((c) => enLinea(c).replace(/<[^>]+>/g, "").replace(/"/g, "&quot;"));
      // «Antes» y «Quedó»: en cada fila se resalta lo que cambió
      const iAntes = cab.findIndex((c) => /^antes$/i.test(c));
      const iQuedo = cab.findIndex((c) => /^(qued[oó]|despu[eé]s|ahora)$/i.test(c));
      const comparar = iAntes >= 0 && iQuedo >= 0;
      const celda = (f: string[], k: number) => {
        const c = f[k] ?? "";
        if (num(c)) return `<td class="nu">${conEstado(enLinea(c))}</td>`;
        const otro = comparar && (k === iAntes || k === iQuedo) ? (f[k === iAntes ? iQuedo : iAntes] ?? "") : null;
        return celdaTexto(c, otro, k === iQuedo ? "nuevo" : "viejo");
      };
      html.push(
        `<div class="md-tabla${cab.length >= 3 ? " fichas" : ""}"><div class="md-tabla-cab"><span class="md-tabla-icono">${svg(ICONOS.tabla)}</span><span class="md-tabla-titulo">${tituloCuadro(titulo)}</span><span class="md-tabla-cuenta">${filas.length} ${filas.length === 1 ? "fila" : "filas"}</span><span class="md-tabla-acciones">${BOTONES_TABLA}</span></div><div class="md-tabla-cuerpo" tabindex="0" aria-label="Cuadro: usa las flechas para moverte a lo ancho"><table><thead><tr>${cab.map((c, k) => `<th${filas.length && filas.every((f) => !f[k] || num(f[k])) ? ' class="nu"' : ""}>${enLinea(c)}</th>`).join("")}</tr></thead><tbody>${filas
          .map((f) => `<tr>${cab.map((_, k) => celda(f, k).replace(/^<td/, `<td data-col="${etiquetas[k]}"`)).join("")}</tr>`)
          .join("")}</tbody></table></div>${DESLIZADOR}</div>`,
      );
      continue;
    }
    // Título
    const t = /^\s*(#{1,4})\s+(.*)$/.exec(l);
    if (t) {
      const n = Math.min(4, t[1].length + 2);
      html.push(`<h${n}>${enLinea(t[2])}</h${n}>`);
      i++;
      continue;
    }
    // Cita
    if (/^\s*&gt;\s?/.test(l)) {
      const cuerpo: string[] = [];
      while (i < lineas.length && /^\s*&gt;\s?/.test(lineas[i])) cuerpo.push(lineas[i++].replace(/^\s*&gt;\s?/, ""));
      html.push(`<blockquote>${enLinea(cuerpo.join("<br>"))}</blockquote>`);
      continue;
    }
    // Listas
    if (/^\s*([-*•]|\d+[.)])\s+/.test(l)) {
      const ordenada = /^\s*\d+[.)]\s+/.test(l);
      const items: string[] = [];
      while (i < lineas.length && /^\s*([-*•]|\d+[.)])\s+/.test(lineas[i])) items.push(lineas[i++].replace(/^\s*([-*•]|\d+[.)])\s+/, ""));
      const tag = ordenada ? "ol" : "ul";
      html.push(`<${tag}>${items.map((x) => `<li>${enLinea(x)}</li>`).join("")}</${tag}>`);
      continue;
    }
    // Párrafo: hasta una línea vacía o el comienzo de otro bloque
    const parrafo: string[] = [];
    while (i < lineas.length && lineas[i].trim() && !/^\s*(```|#{1,4}\s|&gt;|[-*•]\s|\d+[.)]\s)/.test(lineas[i]) && !(esFilaTabla(lineas[i]) && esSeparador(lineas[i + 1] ?? ""))) parrafo.push(lineas[i++]);
    if (parrafo.length) html.push(`<p>${enLinea(parrafo.join("<br>"))}</p>`);
    else i++;
  }
  return html.join("");
}
