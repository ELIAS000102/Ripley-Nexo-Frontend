import type { NextConfig } from "next";

// El panel es de cliente: habla con el backend desde el navegador, con el token de cada persona
const nextConfig: NextConfig = {
  experimental: {
    /*
     * Las páginas del panel son estáticas (todo lo vivo lo pide el navegador al
     * backend). Por defecto, una página ya precargada se guarda 5 minutos en el
     * navegador; pasado ese tiempo, cambiar de apartado vuelve a pedírsela al
     * servidor y, si Railway lo dejó dormido, el clic se queda esperando. Con 6 h
     * se cambia de apartado desde memoria aunque el servidor esté dormido.
     */
    staleTimes: { static: 6 * 60 * 60 },
  },
  poweredByHeader: false,
};

export default nextConfig;
