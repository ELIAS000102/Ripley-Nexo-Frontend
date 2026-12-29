/*
 * La numeración de las regiones de Chile, por su nombre en el mapa (mapa-chile).
 * Es solo para mostrarla: las claves del mapa y de las rutas siguen siendo el
 * nombre. La Metropolitana se conoce por su sigla, RM. Lo que no es una región
 * de Chile (los departamentos del Perú) sale tal cual.
 */
const NUMERO: Record<string, string> = {
  "Arica y Parinacota": "XV",
  "Tarapacá": "I",
  "Antofagasta": "II",
  "Atacama": "III",
  "Coquimbo": "IV",
  "Valparaíso": "V",
  "Metropolitana": "RM",
  "O'Higgins": "VI",
  "Maule": "VII",
  "Ñuble": "XVI",
  "Biobío": "VIII",
  "La Araucanía": "IX",
  "Los Ríos": "XIV",
  "Los Lagos": "X",
  "Aysén": "XI",
  "Magallanes": "XII",
};

export const numeroRegion = (nombre: string): string | null => NUMERO[nombre] ?? null;

/** Para un rótulo o un título: «V · Valparaíso» */
export function rotuloRegion(nombre: string) {
  const n = numeroRegion(nombre);
  return n ? `${n} · ${nombre}` : nombre;
}

/** Dentro de una frase: «OPL que llegan a Valparaíso (V)» */
export function regionEnFrase(nombre: string) {
  const n = numeroRegion(nombre);
  return n ? `${nombre} (${n})` : nombre;
}

/** Completa: «V Región de Valparaíso»; «Región Metropolitana (RM)» */
export function regionCompleta(nombre: string) {
  if (nombre === "Metropolitana") return "Región Metropolitana (RM)";
  const n = numeroRegion(nombre);
  return `${n ? `${n} ` : ""}Región de ${nombre}`;
}
