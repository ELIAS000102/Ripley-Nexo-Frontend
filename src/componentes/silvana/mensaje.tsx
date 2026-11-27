"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icono } from "../icono";
import { useNotificar } from "../notas";
import { markdownAHtml } from "@/lib/markdown";
import { copiarPng, motivoNoCopiar, pngDe } from "@/lib/imagen";
import { activarCuadros, type AccionCuadro } from "@/lib/cuadros";
import { esCambioAplicado, type MetaAgente, type Pendiente } from "@/lib/silvana";
import { MarcaNora } from "./marca";

/** Un mensaje del chat, ya listo para pintar */
export interface MensajeUI {
  clave: string;
  id?: string;
  rol: "usuario" | "agente";
  texto: string;
  meta: MetaAgente | null;
  datos: Record<string, any> | null;
  cuando: Date;
  error?: boolean;
  /** Se puede volver a pedir (falló o el modelo no contestó bien) */
  reintentar?: { pregunta: string; mensajeId: string | null; responde: { id: string; frase: string } | null } | null;
  /** La pregunta que hace este mensaje, con sus opciones */
  pendiente?: Pendiente | null;
  /** Recién generado en esta pantalla: entra con animación (los del historial no) */
  nuevo?: boolean;
}

const NOMBRE_PAIS: Record<string, string> = { PE: "Perú", CL: "Chile" };
const ESTADO_PASO: Record<string, string> = { ok: "Hecho", vacio: "Sin datos", error: "Con error", omitido: "Omitido", propuesto: "Propuesto", en_curso: "En curso", pendiente: "Pendiente" };

/** El cuerpo de una respuesta de la v3: la frase, lo que arma el backend en Markdown, las notas y su pregunta */
function htmlV3(d: Record<string, any>) {
  const partes: string[] = [];
  const pregunta = d.tipo === "pregunta" && (d.dudas ?? [])[0]?.pregunta === d.frase;
  if (!pregunta && d.frase) partes.push(markdownAHtml(String(d.frase)));
  // El Markdown de la v3 empieza por la frase: se quita para no repetirla
  const resto = String(d.markdown ?? "").split(/\n\s*\n/).slice(1).join("\n\n").trim();
  if (resto) partes.push(markdownAHtml(resto));
  const notas = (d.notas ?? []).filter((n: unknown) => String(n).trim());
  if (notas.length) partes.push(markdownAHtml(notas.join("\n")));
  if (d.tipo === "pregunta") for (const q of (d.dudas ?? []).filter((x: any) => x.pregunta)) partes.push(markdownAHtml(String(q.pregunta).replace(/^\s*•\s+/gm, "- ")));
  return partes.join("");
}

export function Mensaje({
  m,
  usuario,
  onReintentar,
  onResponder,
  onContestar,
  bloqueado,
}: {
  m: MensajeUI;
  usuario: string;
  onReintentar?: () => void;
  onResponder?: () => void;
  onContestar?: (datos: Record<string, unknown>, loQueSeVe: string) => void;
  bloqueado?: boolean;
}) {
  const notificar = useNotificar();
  const md = useRef<HTMLDivElement>(null);
  const [copiado, setCopiado] = useState(false);
  const hora = m.cuando.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false });
  const html = m.rol === "agente" ? (m.datos && (m.datos.markdown || m.datos.frase) ? htmlV3(m.datos) : markdownAHtml(m.texto)) : "";

  // Al generarse, cada bloque entra a su turno y las filas de los cuadros detrás
  useLayoutEffect(() => {
    const c = md.current;
    if (!c || !m.nuevo) return;
    let i = 0;
    for (const b of Array.from(c.children) as HTMLElement[]) {
      b.style.setProperty("--i", String(i));
      b.querySelectorAll<HTMLElement>("tbody tr").forEach((f, k) => f.style.setProperty("--f", String(Math.min(k, 24))));
      i += b.classList.contains("md-tabla") ? 3 : 1;
    }
    c.parentElement?.style.setProperty("--fin", String(i));
  }, [html, m.nuevo]);

  const marcar = (b: HTMLElement) => {
    b.classList.add("hecho");
    setTimeout(() => b.classList.remove("hecho"), 1800);
  };

  // Los cuadros: barra para moverse a lo ancho, arrastre, teclado, ampliar y copiar
  const alAccion = useRef<AccionCuadro>(() => undefined);
  alAccion.current = (accion, cuadro, boton) => {
    if (accion === "tsv") {
      // Las celdas partidas en trozos vuelven a su texto con « · »
      const texto = (c: HTMLTableCellElement) => {
        const trozos = c.querySelectorAll(".md-trozo");
        return (trozos.length ? Array.from(trozos, (t) => t.textContent ?? "").join(" · ") : (c.textContent ?? "")).replace(/\s+/g, " ").trim();
      };
      const tsv = Array.from(cuadro.querySelector("table")!.rows)
        .map((f) => Array.from(f.cells).map(texto).join("\t"))
        .join("\n");
      navigator.clipboard
        .writeText(tsv)
        .then(() => {
          marcar(boton);
          notificar("Cuadro copiado", "Pégalo en Excel: cada valor va en su celda.");
        })
        .catch(() => notificar("No se pudo copiar", "El navegador no dejó usar el portapapeles.", "mal"));
      return;
    }
    const copia = cuadro.cloneNode(true) as HTMLElement;
    copia.querySelector(".md-tabla-acciones")?.remove();
    copia.querySelector(".md-tabla-desliz")?.remove();
    copia.classList.remove("ancha", "sigue", "empezado", "ampliada", "arrastrando", "fichas");
    copia.classList.add("md-tabla-imagen");
    copiarPng(() => pngDe(copia))
      .then(() => {
        marcar(boton);
        notificar("Copiado como imagen", "Pégalo en WhatsApp, Teams o un correo.");
      })
      .catch((e) => notificar("No se pudo copiar la imagen", motivoNoCopiar(e), "mal"));
  };
  useEffect(() => {
    const c = md.current;
    if (!c) return;
    return activarCuadros(c, (accion, cuadro, boton) => alAccion.current(accion, cuadro, boton));
  }, [html]);

  if (m.rol === "usuario")
    return (
      <div className={`msg usuario${m.nuevo ? " nuevo" : ""}`}>
        <div className="msg-cab">
          <span>{hora}</span>
          <b>{usuario}</b>
        </div>
        <div className="msg-globo">
          {m.meta?.cita && (
            <div className="msg-cita">
              <Icono nombre="revertir" />
              <span>{m.meta.cita}</span>
            </div>
          )}
          <div className="msg-texto">{m.texto}</div>
        </div>
      </div>
    );

  const copiarTexto = () => {
    const t = md.current?.innerText ?? m.texto;
    navigator.clipboard.writeText(t).then(() => {
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1800);
    });
  };
  const segundos = m.meta?.tarda ?? m.meta?.ms;
  const aplicado = !m.error && esCambioAplicado(m.datos, m.texto);

  return (
    <div className={`msg agente${m.error ? " error" : ""}${m.nuevo ? " nuevo" : ""}${aplicado ? " aplicado" : ""}`}>
      <MarcaNora clase="msg-avatar" alto={17} />
      <div className="msg-contenido">
        <div className="msg-cab">
          <b>Nora</b>
          <span>{hora}</span>
          {aplicado && (
            <span className="msg-chip cambio">
              <Icono nombre="lapiz" />
              Cambio aplicado
            </span>
          )}
          {m.meta?.pais && <span className="msg-dato">{NOMBRE_PAIS[m.meta.pais] ?? m.meta.pais}</span>}
          {segundos ? <span className="msg-dato">{(segundos / 1000).toFixed(1)} s</span> : null}
        </div>
        <div className="msg-globo">
          <div className="msg-md" ref={md} dangerouslySetInnerHTML={{ __html: html }} />
          {m.meta && <Extras meta={m.meta} />}
          {m.pendiente && onContestar && <Opciones p={m.pendiente} onContestar={onContestar} bloqueado={bloqueado} />}
        </div>
        <div className="msg-pie">
          {!m.error && (
            <button className="msg-accion" onClick={copiarTexto}>
              <Icono nombre={copiado ? "check" : "copiar"} />
              {copiado ? "Copiado" : "Copiar"}
            </button>
          )}
          {onResponder && m.meta?.mensaje_id && (
            <button className="msg-accion" onClick={onResponder}>
              <Icono nombre="revertir" />
              Responder
            </button>
          )}
          {onReintentar && m.reintentar && (
            <button className="msg-accion fuerte" onClick={onReintentar}>
              <Icono nombre="recargar" />
              Reintentar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Debajo de la respuesta: los avisos y los pasos que siguió, plegados */
function Extras({ meta }: { meta: MetaAgente }) {
  const pasos = meta.pasos ?? [];
  return (
    <>
      {meta.avisos?.length > 0 && (
        <div className="msg-avisos">
          {meta.avisos.map((a, k) => (
            <p key={k}>
              <Icono nombre="info" />
              {a}
            </p>
          ))}
        </div>
      )}
      {pasos.length > 0 && (
        <details className="msg-pasos">
          <summary>
            <Icono nombre="derecha" />
            Cómo lo resolví · {pasos.length} {pasos.length === 1 ? "paso" : "pasos"}
            {meta.modelo ? <span className="msg-modelo">{meta.modelo}</span> : null}
          </summary>
          <ol>
            {pasos.map((p) => (
              <li key={p.n} className={`paso-${p.estado}`}>
                <span className="paso-n">{p.n}</span>
                <div>
                  <b>{p.descripcion}</b>
                  {p.resumen && <small>{p.resumen}</small>}
                  {p.error && <small className="paso-error">{p.error}</small>}
                </div>
                <span className="paso-estado">{ESTADO_PASO[p.estado] ?? p.estado}</span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </>
  );
}

/*
 * Las opciones de una pregunta, como botones bajo su mensaje:
 * - «confirmar»: las de «¿Procedo con el cambio?»;
 * - «pregunta»: las de cada duda; contestadas todas, se manda;
 * - «eleccion»: se marcan una o varias y se manda «solo por esta vez» o «para consultas futuras».
 * Lo que se escriba en el chat también la contesta.
 */
function Opciones({ p, onContestar, bloqueado }: { p: Pendiente; onContestar: (datos: Record<string, unknown>, loQueSeVe: string) => void; bloqueado?: boolean }) {
  const [elegidas, setElegidas] = useState<Record<string, string | string[]>>({});
  const [vistas, setVistas] = useState<Record<string, string>>({});
  const [recordar, setRecordar] = useState(false);

  if (p.tipo === "confirmar")
    return (
      <div className="msg-opciones">
        {(p.confirmacion?.opciones ?? []).map((o) => (
          <button key={o.id} className="btn secundario chico" disabled={bloqueado} onClick={() => onContestar({ confirmar: o.id }, o.texto)}>
            {o.texto}
          </button>
        ))}
      </div>
    );

  if (p.tipo === "pregunta")
    return (
      <div className="msg-opciones">
        {p.dudas.map((d) => (
          <div key={d.id} className="msg-duda">
            {(d.opciones ?? []).map((o) => (
              <button
                key={o.id}
                className={`btn secundario chico${elegidas[d.id] === o.id ? " elegida" : ""}`}
                disabled={bloqueado}
                onClick={() => {
                  const e = { ...elegidas, [d.id]: o.id };
                  const v = { ...vistas, [d.id]: o.texto };
                  setElegidas(e);
                  setVistas(v);
                  if (p.dudas.every((x) => e[x.id] !== undefined)) onContestar({ respuestas: e, ...(recordar ? { recordar } : {}) }, Object.values(v).join(" · ") + (recordar ? " — recordar para la próxima vez" : ""));
                }}
              >
                {o.texto}
              </button>
            ))}
          </div>
        ))}
        <button className="btn fantasma chico" disabled={bloqueado} onClick={() => onContestar({ cancelar: true }, "Cancelar")}>
          Cancelar
        </button>
        {p.recordar && (
          <label className="msg-recordar">
            <button className="casilla" role="checkbox" aria-checked={recordar} onClick={() => setRecordar(!recordar)} />
            Recordar mi elección para la próxima vez
          </label>
        )}
      </div>
    );

  // Elección: varias a la vez
  const marcadas = (id: string) => (elegidas[id] as string[] | undefined) ?? [];
  return (
    <div className="msg-opciones">
      {p.dudas.map((d) => (
        <div key={d.id} className="msg-duda">
          {(d.opciones ?? []).map((o) => {
            const on = marcadas(d.id).includes(o.id);
            return (
              <button
                key={o.id}
                className={`btn secundario chico${on ? " elegida" : ""}`}
                disabled={bloqueado}
                onClick={() => {
                  const lista = on ? marcadas(d.id).filter((x) => x !== o.id) : [...marcadas(d.id), o.id];
                  setElegidas({ ...elegidas, [d.id]: lista });
                  setVistas({ ...vistas, [o.id]: o.texto });
                }}
              >
                {on && <Icono nombre="check" />}
                {o.texto}
              </button>
            );
          })}
        </div>
      ))}
      {(["solo", "siempre"] as const).map((cual) => (
        <button
          key={cual}
          className="btn primario chico"
          disabled={bloqueado || !Object.values(elegidas).some((x) => (x as string[]).length)}
          onClick={() => {
            const vistasTexto = Object.values(elegidas).flat().map((id) => vistas[id as string]).filter(Boolean);
            onContestar({ elecciones: elegidas, recordar: cual === "siempre" }, `${vistasTexto.join(" · ")} — ${cual === "siempre" ? "para consultas futuras" : "solo por esta vez"}`);
          }}
        >
          {cual === "siempre" ? "Para consultas futuras" : "Solo por esta vez"}
        </button>
      ))}
      <button className="btn fantasma chico" disabled={bloqueado} onClick={() => onContestar({ cancelar: true }, "Cancelar")}>
        Cancelar
      </button>
    </div>
  );
}
