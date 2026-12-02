/*
 * Efectos visuales: «completos» (las luces que se desplazan por el fondo y el
 * desenfoque de la barra de arriba) o «ligeros» (fondo quieto y sin desenfoque).
 *
 * Con buena aceleración gráfica los efectos no cuestan nada, pero en un equipo
 * sin ella (gráficos integrados antiguos, aceleración por hardware apagada,
 * escritorio remoto) el navegador repinta la pantalla entera en cada cuadro y
 * todo el panel se vuelve lento: cambiar de apartado, desplazarse, escribir.
 *
 * En «automático» se decide una vez por equipo y se recuerda, así el script de
 * <head> lo aplica antes del primer pintado (ver SCRIPT_TEMA en hooks/use-tema).
 */

export const CLAVE_EFECTOS = "ripley-track:efectos";
export const CLAVE_EFECTOS_AUTO = "ripley-track:efectos-auto";
export type Efectos = "ligeros" | "completos";
export type PreferenciaEfectos = Efectos | "auto";

/** ¿El navegador dibuja sin tarjeta gráfica? Lo dice el nombre del renderizador de WebGL */
function graficosPorSoftware(): boolean {
  try {
    const lienzo = document.createElement("canvas");
    const gl = lienzo.getContext("webgl") as WebGLRenderingContext | null;
    if (!gl) return true;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const renderizador = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : "";
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderizador);
  } catch {
    return false;
  }
}

/** Lo que conviene a este equipo: pocos núcleos o poca memoria o sin aceleración gráfica → ligeros */
export function detectarEfectos(): Efectos {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return "ligeros";
  const nav = navigator as Navigator & { deviceMemory?: number };
  if ((nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4) return "ligeros";
  return graficosPorSoftware() ? "ligeros" : "completos";
}

/**
 * En «automático», decide (solo la primera vez en este equipo) y lo aplica.
 * Se llama cuando el navegador está libre, para no retrasar la carga.
 */
export function ajustarEfectosAutomaticos() {
  try {
    if (localStorage.getItem(CLAVE_EFECTOS)) return;
    let auto = localStorage.getItem(CLAVE_EFECTOS_AUTO);
    if (auto !== "ligeros" && auto !== "completos") {
      auto = detectarEfectos();
      localStorage.setItem(CLAVE_EFECTOS_AUTO, auto);
    }
    document.documentElement.dataset.efectos = auto;
  } catch {
    /* sin almacenamiento: se queda lo que puso el script de <head> */
  }
}
