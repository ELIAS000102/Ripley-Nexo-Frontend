import { useEffect, useRef, useState } from "react";
import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { ApiError } from "@/lib/api/cliente";

/*
 * Guardar una configuración sin chocar con uno mismo (2026-12-30). Los editores
 * de configuración mandan al guardar la versión que abrieron (`actualizadoEn`)
 * y el backend responde 409 si se guardó otra después. Para que esa versión sea
 * siempre la última propia:
 * - lo guardado pasa enseguida a la copia de react-query (`trasGuardar`): al
 *   volver a abrir la pestaña no sale lo de antes, con su versión vieja;
 * - una lectura nueva entra en el editor solo si no hay cambios sin guardar y
 *   no es más vieja que lo que ya tiene (`entraEnEditor`).
 */

interface ConVersion {
  actualizadoEn: string | null;
}

/** Al volver a la ventana se relee: si alguien guardó mientras tanto, se ve antes de empezar a editar */
export const LECTURA_EDITOR = { staleTime: 0, refetchOnWindowFocus: true } as const;

/** Si la lectura que llegó reemplaza a la que tiene el editor */
export function entraEnEditor(leida: ConVersion, actual: ConVersion, sucia: boolean) {
  if (sucia || leida === actual) return false;
  const t = (x: ConVersion) => (x.actualizadoEn ? new Date(x.actualizadoEn).getTime() : 0);
  return t(leida) >= t(actual);
}

/** Lo que se acaba de guardar, a la copia de react-query; una lectura que salió antes ya no la pisa */
export async function trasGuardar<L extends ConVersion>(cliente: QueryClient, clave: QueryKey, guardada: L) {
  await cliente.cancelQueries({ queryKey: clave });
  cliente.setQueryData<L>(clave, guardada);
  // Y se relee sin esperar: el backend la limpia al guardar (espacios, ajustes vencidos)
  void cliente.invalidateQueries({ queryKey: clave });
}

/** El 409 de versión, con los textos de la pregunta; null si el error es otro */
export function choqueDeVersion(e: unknown, que = "la configuración") {
  if (!(e instanceof ApiError) || e.status !== 409) return null;
  const datos = e.datos as { motivo?: string; propio?: boolean } | null;
  if (datos?.motivo !== "version") return null;
  return datos.propio
    ? { titulo: `Ya guardaste ${que} desde otra ventana`, motivos: [e.message, "Si guardas esta, los cambios de la otra ventana se pierden."] }
    : { titulo: `Otra persona guardó ${que}`, motivos: [e.message, "Si guardas la tuya, sus cambios se pierden."] };
}

/** Avisa antes de salir de la página (o recargarla) con cambios sin guardar */
export function useAvisarAlSalir(hayCambios: boolean) {
  useEffect(() => {
    if (!hayCambios) return;
    const avisar = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", avisar);
    return () => removeEventListener("beforeunload", avisar);
  }, [hayCambios]);
}

/**
 * Si la barra de guardar se ve: cuando la de arriba sale de la pantalla, la
 * página enseña otra abajo. `lista` = la barra ya está pintada.
 */
export function useBarraVisible(lista = true) {
  const barra = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const el = barra.current;
    if (!lista || !el) return;
    const o = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    o.observe(el);
    return () => o.disconnect();
  }, [lista]);
  return [barra, visible] as const;
}
