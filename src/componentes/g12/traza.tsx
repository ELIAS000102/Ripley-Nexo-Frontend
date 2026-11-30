"use client";

import { Icono } from "../icono";
import type { TrazaG12 } from "@/lib/api/rutas";
import { fechaG12 } from "./plantilla";

/* ───────── De la venta a la entrega ─────────
 * Una opción del simulador (la que da la fecha de una fila del G12, o una de
 * Herramientas → Simulación): una barra con en qué se
 * van los días, cada regla del cálculo agrupada por nodo (sucursal de stock,
 * operador logístico) en una línea de tiempo, y el recorrido físico del pedido.
 */
const NODO_SIM: Record<string, string> = { warehouse: "Sucursal de stock", courier: "Operador logístico" };
const horaIso = (iso: string | null | undefined) => /T(\d{2}:\d{2})/.exec(String(iso ?? ""))?.[1] ?? "";
/** Un día del recorrido ("16/11/2026" o ISO) al formato del G12; vacío o "—", null */
function diaRuta(v: string | null | undefined) {
  const t = String(v ?? "").trim();
  if (!t || t === "—" || t === "-") return null;
  const dmy = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(t);
  if (dmy) return fechaG12(`${dmy[3]}-${dmy[2].padStart(2, "0")}-${dmy[1].padStart(2, "0")}`);
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? fechaG12(t) : t;
}

export function TrazaEntrega({ t, abierta }: { t: TrazaG12; abierta: boolean }) {
  const suman = t.pasos.filter((p) => p.activo && p.diasAgregados > 0);
  const total = t.diasTotales || suman.reduce((n, p) => n + p.diasAgregados, 0);
  const grupos: { nodo: string; pasos: typeof t.pasos }[] = [];
  for (const p of t.pasos) {
    if (grupos.at(-1)?.nodo !== p.tipo) grupos.push({ nodo: p.tipo, pasos: [] });
    grupos.at(-1)!.pasos.push(p);
  }
  const entrega = [t.tamano && `tamaño ${t.tamano}`, t.bultos !== null && t.bultos !== undefined && `${t.bultos} bulto${t.bultos === 1 ? "" : "s"}`].filter(Boolean).join(" · ");
  return (
    <details className="g12-traza" open={abierta}>
      <summary>
        <Icono nombre="derecha" />
        De la venta a la entrega
        <span className="g12-traza-total">
          {total} {total === 1 ? "día" : "días"}
        </span>
      </summary>
      <div className="g12-t-cuerpo">
        <div className="g12-t-extremos">
          <div className="g12-t-hito">
            <span>Venta simulada</span>
            <b>{fechaG12(t.fechaVenta)}</b>
            <small>{[horaIso(t.fechaVenta), t.horaCorte && `corte ${t.horaCorte}`].filter(Boolean).join(" · ") || " "}</small>
          </div>
          <div className="g12-t-flecha" aria-hidden="true">
            <span>
              {total} {total === 1 ? "día" : "días"}
            </span>
          </div>
          <div className="g12-t-hito destino">
            <span>Entrega</span>
            <b>{fechaG12(t.fechaEntrega)}</b>
            <small>{entrega || " "}</small>
          </div>
        </div>

        {total ? (
          <div className="g12-t-barra" role="img" aria-label={suman.map((p) => `${p.funcion}: ${p.diasAgregados} día(s)`).join(", ")}>
            {suman.map((p, i) => (
              <span key={i} className={`t${i % 4}`} style={{ flex: p.diasAgregados }} title={`${p.funcion}: +${p.diasAgregados} día(s), hasta el ${fechaG12(p.fechaParcial)}`}>
                <b>+{p.diasAgregados}</b>
                {p.funcion}
              </span>
            ))}
          </div>
        ) : (
          <p className="g12-nota">Ninguna regla suma días: se entrega el mismo día de la venta.</p>
        )}

        <div className="g12-t-sub">
          Reglas del cálculo <small>{t.pasos.length} reglas · resaltadas, las que suman días</small>
        </div>
        <div className="g12-t-reglas">
          {grupos.map((g, gi) => (
            <div key={gi} className="g12-t-grupo">
              <div className="g12-t-nodo">{NODO_SIM[g.nodo] ?? g.nodo}</div>
              <ol>
                {g.pasos.map((p, i) => {
                  const suma = p.activo && p.diasAgregados > 0;
                  return (
                    <li key={i} className={suma ? "suma" : p.activo ? "" : "inactiva"}>
                      <span className="g12-t-punto" aria-hidden="true" />
                      <span className="g12-t-funcion">
                        <span>{p.funcion}</span>
                        {!p.activo && <span className="etiqueta neutra">inactiva</span>}
                      </span>
                      <span className="g12-t-dias">{suma ? `+${p.diasAgregados} ${p.diasAgregados === 1 ? "día" : "días"}` : "—"}</span>
                      <span className="g12-t-fecha">{fechaG12(p.fechaParcial)}</span>
                    </li>
                  );
                })}
              </ol>
            </div>
          ))}
          {!t.pasos.length && <p className="tenue">Ripley no mandó las reglas.</p>}
        </div>

        {(t.recorrido?.length ?? 0) > 0 && (
          <>
            <div className="g12-t-sub">Recorrido del pedido</div>
            <ol className="g12-t-ruta">
              {t.recorrido!.map((f, i) => (
                <li key={i} className="g12-r-tramo">
                  <div className="g12-r-cab">
                    <span className="g12-r-n">{f.secuencia ?? i + 1}</span>
                    <div className="g12-r-donde">
                      <div className="g12-r-nombres">
                        <b>{f.origenNombre ?? f.origen ?? "—"}</b>
                        <Icono nombre="derecha" />
                        <b>{f.destinoNombre ?? f.destino ?? "—"}</b>
                      </div>
                      <small>
                        {[f.origen, f.destino].filter(Boolean).join(" → ")}
                        {f.planificacionPicking ? ` · picking planificado ${diaRuta(f.planificacionPicking) ?? f.planificacionPicking}` : ""}
                        {f.transferenciaOpl ? ` · al OPL ${f.transferenciaOpl}` : ""}
                      </small>
                    </div>
                  </div>
                  <div className="g12-r-hitos">
                    {(
                      [
                        ["Picking", f.picking],
                        ["Transferencia", f.transferencia],
                        ["Recepción", f.recepcion],
                        ["Despacho", f.despacho],
                      ] as const
                    ).map(([nombre, valor]) => {
                      const v = diaRuta(valor);
                      return (
                        <div key={nombre} className={`g12-r-hito${v ? "" : " vacio"}`}>
                          <span>{nombre}</span>
                          <b>{v ?? "—"}</b>
                        </div>
                      );
                    })}
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </details>
  );
}
