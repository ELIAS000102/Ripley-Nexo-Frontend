"use client";

import { useEffect, useState } from "react";
import { NOMBRE_PAIS } from "@/hooks/use-pais";
import { mayuscula } from "@/lib/formato";

/*
 * La hora de cada país, siempre a la vista. Sale de la zona horaria, así que los
 * cambios de horario de Chile se aplican solos.
 */

const PAISES = [
  { pais: "PE", zona: "America/Lima" },
  { pais: "CL", zona: "America/Santiago" },
] as const;

const partes = Object.fromEntries(
  PAISES.map(({ zona }) => [
    zona,
    new Intl.DateTimeFormat("en-US", { timeZone: zona, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }),
  ]),
);

/** Los segundos que marca el reloj de esa zona, contados como si fueran UTC */
function segundosEn(zona: string, ahora: number) {
  const p = Object.fromEntries(partes[zona].formatToParts(ahora).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) / 1000;
}

export function Relojes({ clase = "" }: { clase?: string }) {
  const [ahora, setAhora] = useState(() => Date.now());

  // Un latido por segundo, justo al cambiar; con la pestaña oculta se para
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

  return (
    <div className={`relojes ${clase}`} role="group" aria-label="Hora en Perú y en Chile">
      {PAISES.map(({ pais, zona }) => (
        <Reloj key={pais} nombre={NOMBRE_PAIS[pais]} segundos={segundosEn(zona, ahora)} />
      ))}
    </div>
  );
}

function Reloj({ nombre, segundos }: { nombre: string; segundos: number }) {
  // Las vueltas se cuentan desde que aparece: así ninguna manecilla retrocede al pasar por las 12
  const [inicio] = useState(segundos);
  const giro = (vuelta: number) => ({ transform: `rotate(${((segundos - Math.floor(inicio / vuelta) * vuelta) / vuelta) * 360}deg)` });
  const local = new Date(segundos * 1000);
  const hora = local.toISOString().slice(11, 16);
  const fecha = mayuscula(local.toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }));

  return (
    <div className="reloj" title={`${nombre}: ${fecha}, ${hora}`}>
      <span className="reloj-esfera" aria-hidden="true">
        <i className="hora" style={giro(43200)} />
        <i className="minuto" style={giro(3600)} />
        <i className="segundo" style={giro(60)} />
      </span>
      <span className="reloj-texto">
        <small>{nombre}</small>
        <b>{hora}</b>
      </span>
    </div>
  );
}
