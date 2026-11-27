import { Icono } from "../icono";

/** Qué hace el lápiz: quieto (modo editor), escribiendo (aplicando un cambio) o hecho (el cambio quedó) */
export type EstadoLapiz = "quieto" | "escribiendo" | "hecho";

/**
 * La «S» de Silvana. En modo editor lleva un lápiz en la esquina: se mueve
 * mientras aplica un cambio y enseña un check cuando el cambio quedó.
 */
export function MarcaSilvana({ tam = "", lapiz = null, clase = "silvana-marca" }: { tam?: "" | "grande"; lapiz?: EstadoLapiz | null; clase?: string }) {
  return (
    <span className={`${clase}${tam ? ` ${tam}` : ""}${lapiz ? ` con-lapiz lapiz-${lapiz}` : ""}`} aria-hidden="true">
      S
      {lapiz && (
        <span className="sv-lapiz" title={lapiz === "escribiendo" ? "Aplicando un cambio" : lapiz === "hecho" ? "Cambio aplicado" : "Modo editor"}>
          <Icono nombre={lapiz === "hecho" ? "check" : "lapiz"} />
          <i className="sv-trazo" />
        </span>
      )}
    </span>
  );
}
