import { crearTemporada } from "@/lib/temporada";

/*
 * Los detalles navideños: el gorro en la N (logo, Nora y favicon), la nieve
 * del fondo, las cargas y las barras de avance de bastón de caramelo, la
 * guirnalda de la barra de arriba y el acebo junto al título de cada apartado.
 * Todo cuelga de `html[data-navidad="si"]` (estilos/navidad.css).
 */
const navidad = crearTemporada({ apariencia: "navidad", clave: "ripley-track:navidad", atributo: "data-navidad" });

export const aplicarNavidad = navidad.aplicar;
export const elegirNavidad = navidad.elegir;
export const useNavidad = navidad.useActiva;
