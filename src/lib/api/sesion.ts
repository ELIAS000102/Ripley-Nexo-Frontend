/**
 * La sesión del backend, guardada en el navegador para no pedir la contraseña
 * al recargar. Es un almacén externo pequeño: React lo lee con
 * useSyncExternalStore (ver hooks/use-sesion.ts).
 */

export type Pais = "PE" | "CL";

export interface Usuario {
  id: string;
  email: string;
  nombre?: string | null;
  apellido?: string | null;
  rol?: string | null;
  tienda?: string | null;
}

export interface Sesion {
  usuario: Usuario;
  accessToken: string;
  refreshToken: string;
  /** Segundos desde 1970, como lo devuelve Supabase */
  expiraEn?: number;
}

const CLAVE = "ripley-track:sesion";

let actual: Sesion | null = null;
let leida = false;
const oyentes = new Set<() => void>();

function avisar() {
  oyentes.forEach((o) => o());
}

export function leerSesion(): Sesion | null {
  if (!leida && typeof window !== "undefined") {
    leida = true;
    try {
      actual = JSON.parse(localStorage.getItem(CLAVE) ?? "null");
    } catch {
      actual = null;
    }
  }
  return actual;
}

export function guardarSesion(sesion: Sesion) {
  actual = sesion;
  leida = true;
  try {
    localStorage.setItem(CLAVE, JSON.stringify(sesion));
  } catch {
    /* modo privado: la sesión dura lo que la pestaña */
  }
  avisar();
}

export function olvidarSesion() {
  actual = null;
  leida = true;
  try {
    localStorage.removeItem(CLAVE);
  } catch {
    /* modo privado */
  }
  avisar();
}

export function suscribirSesion(oyente: () => void) {
  oyentes.add(oyente);
  // Otra pestaña entró o salió: esta se entera
  const alCambiarOtraPestana = (e: StorageEvent) => {
    if (e.key !== CLAVE) return;
    leida = false;
    oyente();
  };
  window.addEventListener("storage", alCambiarOtraPestana);
  return () => {
    oyentes.delete(oyente);
    window.removeEventListener("storage", alCambiarOtraPestana);
  };
}
