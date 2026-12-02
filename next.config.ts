import type { NextConfig } from "next";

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
     * servidor y, si Railway lo dejó dormido, el clic se queda esperando. Con 6 h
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

export default nextConfig;
