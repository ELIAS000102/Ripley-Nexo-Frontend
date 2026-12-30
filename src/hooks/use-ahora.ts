import { useEffect, useState } from "react";

/** La hora, con un latido por segundo justo al cambiar. Con la pestaña oculta se para */
export function useAhora() {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const latir = () => {
      clearTimeout(t);
      if (document.hidden) return;
      setAhora(Date.now());
      t = setTimeout(latir, 1000 - (Date.now() % 1000));
    };
    latir();
    document.addEventListener("visibilitychange", latir);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", latir);
    };
  }, []);
  return ahora;
}
