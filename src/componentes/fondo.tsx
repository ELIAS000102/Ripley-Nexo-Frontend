import { Temporada } from "@/componentes/temporada";

/*
 * El fondo de todos los apartados: solo luz. Unos resplandores suaves (como el
 * de la esquina) que se desplazan muy despacio por la pantalla, sobre la trama
 * de puntos. Van detrás del contenido y se detienen con «reducir movimiento».
 * En temporada, además, la nieve o los fuegos (ver componentes/temporada.tsx).
 */
export function Fondo() {
  return (
    <div className="fondo" aria-hidden="true">
      <div className="luz l1" />
      <div className="luz l2" />
      <div className="luz l3" />
      <div className="luz l4" />
      <div className="puntos" />
      <Temporada />
    </div>
  );
}
