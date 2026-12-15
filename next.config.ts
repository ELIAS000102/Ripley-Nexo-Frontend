import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

// El panel es de cliente: habla con el backend desde el navegador, con el token de cada persona
const nextConfig: NextConfig = {
  /*
   * Al cambiar de apartado, el anterior no se desmonta: se oculta (React
   * <Activity>) y, al volver, sigue como se dejó (lo escrito, los filtros, la
   * página de la tabla). Next guarda así los últimos apartados visitados; el
   * chat de Nora, además, lo mantiene siempre vivo el layout del panel.
   */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    /*
     * Las páginas del panel son estáticas (todo lo vivo lo pide el navegador al
     * backend). Por defecto, una página ya precargada se guarda 5 minutos en el
     * navegador; pasado ese tiempo, cambiar de apartado vuelve a pedírsela al
     * servidor y, si el servidor lo dejó dormido, el clic se queda esperando. Con 6 h
     * se cambia de apartado desde memoria aunque el servidor esté dormido.
     */
    staleTimes: { static: 6 * 60 * 60 },
    /*
     * En desarrollo, Next comprueba que cada página se abra al instante
     * prerenderizándola; las del panel no se pintan hasta leer la sesión del
     * navegador, así que la comprobación no tiene qué mirar y llena la consola
     * de avisos. Solo se comprueban las que lo pidan con `export const instant`.
     */
    instantInsights: { validationLevel: "manual-warning" },
  },
  poweredByHeader: false,
};

/*
 * La dirección del backend queda fija al compilar. Sin ella, el panel publicado
 * apuntaría a localhost; con http, el navegador bloquearía las llamadas desde un
 * sitio https (Amplify). Mejor que la compilación falle y lo diga.
 */
function comprobarApiUrl() {
  const url = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (!url) {
    throw new Error("Falta NEXT_PUBLIC_API_URL: la dirección del backend (en Amplify, en las variables de entorno de la app).");
  }
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/.test(url);
  if (!url.startsWith("https://") && !local) {
    throw new Error(`NEXT_PUBLIC_API_URL debe empezar por https:// (ahora: ${url}).`);
  }
}

export default function configuracion(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD) comprobarApiUrl();
  return nextConfig;
}
