"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { buscarEnMenu } from "@/lib/menu";

/** Lo que aún no está hecho en este panel: sigue en el panel de prueba */
export default function SeccionPendiente() {
  const ruta = usePathname();
  const donde = buscarEnMenu(ruta);
  return (
    <>
      <div className="cabecera">
        <div>
          <h1>{donde?.item.titulo ?? "Sección"}</h1>
        </div>
      </div>
      <div className="bloque vacio">
        <h2>{donde ? "Esta sección queda para después" : "Esta página no existe"}</h2>
        <p>{donde ? "Primero se construyeron las capacidades y los reportes. Mientras tanto sigue disponible en el panel de prueba." : "Elige una sección en el menú de la izquierda."}</p>
        <Link className="btn secundario" href="/picking" style={{ marginTop: 18 }}>
          Ir a picking
        </Link>
      </div>
    </>
  );
}
