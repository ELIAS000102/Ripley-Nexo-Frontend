import { Suspense } from "react";
import { Panel } from "@/componentes/panel";

/*
 * El panel lee la ruta (usePathname) y la sesión del navegador, así que no se
 * puede prerenderizar: con <Suspense>, Next lo deja para el navegador también en
 * las rutas cuya dirección no se conoce al compilar (/[...seccion]). El panel no
 * pinta nada hasta leer la sesión, así que no hace falta un «cargando».
 */
export default function LayoutPanel({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={null}>
      <Panel>{children}</Panel>
    </Suspense>
  );
}
