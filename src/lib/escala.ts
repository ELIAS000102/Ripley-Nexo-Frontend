/**
 * La escala del panel (el «zoom» de la raíz según el ancho de pantalla, ver
 * estilos.css). getBoundingClientRect, clientX e innerWidth vienen en píxeles
 * de pantalla; lo que se escribe en estilo (top, left) y scrollLeft van en
 * píxeles del panel: se pasa de unos a otros dividiendo por esta escala.
 */
export function escala(): number {
  if (typeof document === "undefined") return 1;
  const z = parseFloat(getComputedStyle(document.documentElement).zoom);
  return Number.isFinite(z) && z > 0 ? z : 1;
}
