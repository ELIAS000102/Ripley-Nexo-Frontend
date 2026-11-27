import { Icono } from "../icono";
import { Marca } from "../marca";

/** Qué hace el lápiz: quieto (modo editor), escribiendo (aplicando un cambio) o hecho (el cambio quedó) */
export type EstadoLapiz = "quieto" | "escribiendo" | "hecho";

/**
 * La marca de Nora: la N de color (avatar) o el logo completo (encabezado).
 * En modo editor lleva un lápiz en la esquina: se mueve mientras aplica un
 * cambio y enseña un check cuando el cambio quedó.
 */
export function MarcaNora({ tam = "", lapiz = null, clase = "silvana-marca", completa = false, alto = 30 }: { tam?: "" | "grande"; lapiz?: EstadoLapiz | null; clase?: string; completa?: boolean; alto?: number }) {
  return (
    <span className={`${clase}${tam ? ` ${tam}` : ""}${completa ? " con-logo" : ""}${lapiz ? ` con-lapiz lapiz-${lapiz}` : ""}`} aria-hidden="true">
      {completa ? <Marca logo="nora" alto={alto} /> : <Marca variante="simbolo" alto={alto} />}
      {lapiz && (
        <span className="sv-lapiz" title={lapiz === "escribiendo" ? "Aplicando un cambio" : lapiz === "hecho" ? "Cambio aplicado" : "Modo editor"}>
          <Icono nombre={lapiz === "hecho" ? "check" : "lapiz"} />
          <i className="sv-trazo" />
        </span>
      )}
    </span>
  );
}
