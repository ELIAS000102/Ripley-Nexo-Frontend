import type { Pais } from "@/lib/api/sesion";
import { NOMBRE_PAIS } from "@/hooks/use-pais";

/**
 * La bandera de un país, chica y sin adornos: para saber de un vistazo en qué
 * país está cada apartado (en la barra y en el menú) sin que grite.
 */
export function Bandera({ pais, ancho = 16 }: { pais: Pais; ancho?: number }) {
  return (
    <svg className="bandera" width={ancho} height={(ancho * 2) / 3} viewBox="0 0 30 20" role="img" aria-label={NOMBRE_PAIS[pais]}>
      {pais === "PE" ? (
        <>
          <rect width="30" height="20" fill="#fff" />
          <rect width="10" height="20" fill="#D91023" />
          <rect x="20" width="10" height="20" fill="#D91023" />
        </>
      ) : (
        <>
          <rect width="30" height="20" fill="#D52B1E" />
          <rect width="30" height="10" fill="#fff" />
          <rect width="10" height="10" fill="#0039A6" />
          <path d="M5 2.2l.9 2.6h2.7l-2.2 1.6.8 2.6L5 7.4 2.8 9l.8-2.6-2.2-1.6h2.7z" fill="#fff" />
        </>
      )}
    </svg>
  );
}
