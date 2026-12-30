import type { Metadata } from "next";
import { IBM_Plex_Mono, IBM_Plex_Sans, IBM_Plex_Sans_Condensed } from "next/font/google";
import Script from "next/script";
import { Proveedores } from "./proveedores";
import { Fondo } from "@/componentes/fondo";
import { SCRIPT_TEMA } from "@/hooks/use-tema";
import "@/estilos/estilos.css";
import "@/estilos/calendario.css";
import "@/estilos/lista.css";
import "@/estilos/capacidad.css";
import "@/estilos/reporte.css";
import "@/estilos/g12.css";
import "@/estilos/g12-pestanas.css";
import "@/estilos/secciones.css";
import "@/estilos/simulacion.css";
import "@/estilos/atajos.css";
import "@/estilos/leadtime.css";
import "@/estilos/st.css";
import "@/estilos/tareas.css";
import "@/estilos/responsivo.css";
import "@/estilos/menu.css";
import "@/estilos/relojes.css";

/*
 * Una sola familia, IBM Plex, en tres cortes según lo que se lee:
 * Sans para la interfaz y el texto, Sans Condensed para las tablas y cifras
 * (caben más columnas sin desplazar) y Mono para códigos, ids y tokens.
 */
const plex = IBM_Plex_Sans({ variable: "--fuente-plex", subsets: ["latin"], weight: ["400", "500", "600"] });
// Las dos de apoyo no se precargan: se bajan solo en las páginas que las usan (tablas, códigos)
const plexCondensada = IBM_Plex_Sans_Condensed({ variable: "--fuente-plex-cond", subsets: ["latin"], weight: ["400", "500", "600"], preload: false });
const plexMono = IBM_Plex_Mono({ variable: "--fuente-plex-mono", subsets: ["latin"], weight: ["400", "500"], preload: false });

export const metadata: Metadata = {
  title: { default: "Nexo", template: "%s | Nexo" },
  description: "Capacidad de agendas y reportes logísticos de Ripley Perú y Chile.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${plex.variable} ${plexCondensada.variable} ${plexMono.variable}`} suppressHydrationWarning>
      <body>
        {/* El tema se fija antes de pintar: sin destello del claro al oscuro */}
        <Script id="tema" strategy="beforeInteractive">
          {SCRIPT_TEMA}
        </Script>
        <Fondo />
        <Proveedores>{children}</Proveedores>
      </body>
    </html>
  );
}
