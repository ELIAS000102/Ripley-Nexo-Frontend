"use client";

import { createContext, memo, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNotificar } from "@/componentes/notas";
import { aplicar, BarraPendientes, claveRuta, DiaRuta, EstadoRuta, limpiar, MillaRuta, porTamano, volumenAlReves, VolumenRuta, type Parcial } from "@/componentes/rutas-edicion";
import { useAvisarAlSalir } from "@/hooks/use-editor";
import { ApiError } from "@/lib/api/cliente";
import { mapaRutas, rutasDespacho, type CambioRuta, type RutaDistrito, type RutaFoto, type TamanoBulto } from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";
import { bonito, semana } from "@/lib/mapa-rutas";

/*
 * Editar rutas desde el cuadro del mapa, igual en «Por ruta» y en «Por OPL». Los
 * cambios sin guardar son de la página, no del cuadro: se puede ir de un distrito
 * a otro, o de un modo al otro, y guardarlos todos juntos. Se guarda por zona y
 * cada una vuelve releída de Ripley, que es lo que pasa a enseñar el mapa. Si
 * alguien cambió lo mismo mientras tanto, esa zona no se guarda: se ve cómo está
 * ahora, con los cambios propios encima, y se decide.
 */

/** Una ruta con cambios: cómo la veía quien la editó y lo que cambió */
interface Editada {
  f: RutaDistrito;
  c: Parcial;
  /** «1130 en Miraflores» */
  de: string;
}
interface Edicion {
  cambios: Record<string, Editada>;
  tamanos: TamanoBulto[];
  guardando: boolean;
  cambiar: (f: RutaDistrito, parte: Parcial, de: string) => void;
}
const Contexto = createContext<Edicion | null>(null);

/** La foto guarda nombres; para editar hacen falta los ids del catálogo */
function aDistrito(r: RutaFoto, tamanos: TamanoBulto[]): RutaDistrito {
  const tam = (nombre: string | null) => {
    if (!nombre) return null;
    const t = tamanos.find((x) => x.nombre === nombre);
    return { id: t?.id ?? "", nombre, code: t?.code ?? "" };
  };
  return {
    mainZone: r.mainZone,
    mainRoute: r.mainRoute,
    distrito: { id: r.distrito, nombre: r.nombre },
    formato: r.formato ? { id: /^h/i.test(r.formato) ? 2 : 1, nombre: r.formato } : null,
    ultimaMilla: r.ultimaMilla,
    frecuencia: r.frecuencia,
    volumenMin: tam(r.volumenMin),
    volumenMax: tam(r.volumenMax),
    activa: r.activa,
  };
}

/** `todas` con una zona como la acaba de dar Ripley, en cada OPL que la tiene; la misma lista si no está */
export function conZona(todas: RutaFoto[], mainZone: string, rutas: RutaDistrito[]): RutaFoto[] {
  const suyas = todas.filter((r) => r.mainZone === mainZone);
  if (!suyas.length) return todas;
  const servicios = new Map(suyas.map((r) => [r.mainRoute, r.servicios]));
  const nuevas = [...new Set(suyas.map((r) => r.opl))].flatMap((opl) =>
    rutas.map((r) => ({
      opl,
      mainZone,
      mainRoute: r.mainRoute,
      distrito: r.distrito.id,
      nombre: r.distrito.nombre,
      activa: r.activa,
      frecuencia: r.frecuencia,
      ultimaMilla: r.ultimaMilla,
      formato: r.formato?.nombre ?? null,
      volumenMin: r.volumenMin?.nombre ?? null,
      volumenMax: r.volumenMax?.nombre ?? null,
      servicios: servicios.get(r.mainRoute) ?? [],
    })),
  );
  const donde = todas.findIndex((r) => r.mainZone === mainZone);
  const demas = todas.filter((r) => r.mainZone !== mainZone);
  return [...demas.slice(0, donde), ...nuevas, ...demas.slice(donde)];
}

/** Lo que se tocó, como estaba: el backend no guarda si en Ripley ya es otra cosa */
const antesDe = (f: RutaDistrito, c: Parcial): CambioRuta["antes"] => ({
  ...(c.activa !== undefined ? { activa: f.activa } : {}),
  ...(c.frecuencia ? { frecuencia: f.frecuencia } : {}),
  ...(c.ultimaMilla !== undefined ? { ultimaMilla: f.ultimaMilla } : {}),
  ...(c.formato ? { formato: f.formato?.nombre ?? null } : {}),
  ...(c.volumenMin ? { volumenMin: f.volumenMin?.nombre ?? null } : {}),
  ...(c.volumenMax ? { volumenMax: f.volumenMax?.nombre ?? null } : {}),
});

/** Envuelve las vistas de rutas. `onZona`: una zona releída de Ripley, para ponerla en lo que se ve */
export function EdicionMapaRutas({ pais, visible, onZona, children }: { pais: Pais; visible: boolean; onZona: (mainZone: string, rutas: RutaDistrito[]) => void; children: ReactNode }) {
  const notificar = useNotificar();
  const [cambios, setCambios] = useState<Record<string, Editada>>({});
  const [guardando, setGuardando] = useState(false);
  const catalogos = useQuery({ queryKey: ["rutas-catalogos", pais], queryFn: () => rutasDespacho.catalogos(pais), staleTime: 10 * 60_000, enabled: visible });
  const tamanos = useMemo(() => porTamano(catalogos.data?.tamanos ?? []), [catalogos.data]);

  const cambiar = useCallback((f: RutaDistrito, parte: Parcial, de: string) => {
    setCambios((cs) => {
      const k = claveRuta(f);
      const c = limpiar(f, { ...cs[k]?.c, ...parte });
      const resto = { ...cs };
      delete resto[k];
      return c ? { ...resto, [k]: { f, c, de } } : resto;
    });
  }, []);

  const lista = Object.values(cambios);
  useAvisarAlSalir(lista.length > 0);
  const malas = lista.filter(({ f, c }) => volumenAlReves(aplicar(f, c, tamanos), tamanos));
  const cuantos = lista.length === 1 ? "1 ruta" : `${lista.length} rutas`;

  const guardar = async () => {
    const porZona = new Map<string, Editada[]>();
    for (const x of lista) porZona.set(x.f.mainZone, [...(porZona.get(x.f.mainZone) ?? []), x]);
    setGuardando(true);
    let bien = 0;
    try {
      // Ripley guarda la zona entera: una llamada por zona, una tras otra
      for (const [mainZone, suyas] of porZona) {
        const quien = suyas.length === 1 ? suyas[0].de : `${suyas.length} rutas de ${suyas[0].de.split(" en ")[0]}`;
        try {
          const r = await mapaRutas.guardarRutas(
            pais,
            mainZone,
            suyas.map(({ f, c }) => ({ distrito: f.distrito.id, mainRoute: f.mainRoute, ...c, antes: antesDe(f, c) })),
          );
          bien += suyas.length;
          onZona(mainZone, r.rutas);
          setCambios((cs) => Object.fromEntries(Object.entries(cs).filter(([, x]) => x.f.mainZone !== mainZone)));
        } catch (e) {
          const ahora = e instanceof ApiError && e.status === 409 ? (e.datos as { rutas?: RutaDistrito[] } | null)?.rutas : undefined;
          if (ahora) {
            onZona(mainZone, ahora);
            setCambios((cs) =>
              Object.fromEntries(
                Object.entries(cs).flatMap(([k, x]) => {
                  if (x.f.mainZone !== mainZone) return [[k, x]];
                  const f = ahora.find((r) => claveRuta(r) === k);
                  const c = f && limpiar(f, x.c);
                  return f && c ? [[k, { ...x, f, c }]] : [];
                }),
              ),
            );
          }
          notificar(`No se guardó ${quien}`, (e as Error).message, ahora ? "alerta" : "mal");
        }
      }
      if (bien) notificar(bien === 1 ? "Ruta guardada en Ripley" : `${bien} rutas guardadas en Ripley`);
    } finally {
      setGuardando(false);
    }
  };

  const valor = useMemo(() => ({ cambios, tamanos, guardando, cambiar }), [cambios, tamanos, guardando, cambiar]);
  const quienes = [...new Set(lista.map((x) => x.de))];
  const detalle = malas.length ? `revisa el volumen de ${malas[0].de}` : quienes.length <= 2 ? quienes.join(" y ") : `${quienes[0]} y ${quienes.length - 1} más`;
  return (
    <Contexto.Provider value={valor}>
      {children}
      <BarraPendientes hay={visible && lista.length > 0} cuantos={cuantos} detalle={detalle} guardando={guardando} bloqueada={malas.length > 0} onDescartar={() => setCambios({})} onGuardar={guardar} />
    </Contexto.Provider>
  );
}

/** Si hay cambios sin guardar (el cuadro deja sitio a la barra de abajo) */
export const useHayCambios = () => Object.keys(useContext(Contexto)?.cambios ?? {}).length > 0;

/** Una ruta del cuadro: de quién es y su estado; debajo, sus días, su última milla y su volumen, que se cambian ahí mismo */
export function RutaDelCuadro({ r, opl, titulo, pie, menu, activa }: { r: RutaFoto; opl: string; titulo: ReactNode; pie?: ReactNode; menu?: ReactNode; activa?: boolean }) {
  const ed = useContext(Contexto);
  const x = ed?.cambios[`${r.mainZone}|${r.mainRoute}|${r.distrito}`];
  if (!ed) return null;
  return (
    <div className={`mr-r${(x?.c.activa ?? r.activa) ? "" : " inactiva"}${x ? " sucia" : ""}${activa ? " activo" : ""}`} aria-current={activa || undefined}>
      <Campos r={r} c={x?.c} tamanos={ed.tamanos} guardando={ed.guardando} cambiar={ed.cambiar} de={`${opl} en ${bonito(r.nombre)}`}>
        {titulo}
        {menu}
      </Campos>
      {pie}
    </div>
  );
}

function Campos({ r, c, tamanos, guardando, cambiar, de, children }: { r: RutaFoto; c: Parcial | undefined; tamanos: TamanoBulto[]; guardando: boolean; cambiar: Edicion["cambiar"]; de: string; children: [titulo: ReactNode, menu: ReactNode] }) {
  const f = useMemo(() => aDistrito(r, tamanos), [r, tamanos]);
  const onCambio = (parte: Parcial) => cambiar(f, parte, de);
  return (
    <>
      <div className="mr-r-cab">
        {children[0]}
        <EstadoRuta v={aplicar(f, c, tamanos)} c={c} onCambio={onCambio} deshabilitado={guardando} de={de} textos={["Activa", "Inactiva"]} />
        {children[1]}
      </div>
      <Controles f={f} c={c} tamanos={tamanos} guardando={guardando} cambiar={cambiar} de={de} />
    </>
  );
}

/** Aparte y con memoria: un OPL puede tener cientos de distritos, y solo cambia la ruta que se toca */
const Controles = memo(function Controles({ f, c, tamanos, guardando, cambiar, de }: { f: RutaDistrito; c: Parcial | undefined; tamanos: TamanoBulto[]; guardando: boolean; cambiar: Edicion["cambiar"]; de: string }) {
  const v = aplicar(f, c, tamanos);
  const comun = { v, c, de, deshabilitado: guardando, onCambio: (parte: Parcial) => cambiar(f, parte, de) };
  return (
    <div className="mr-r-campos">
      <div className="mr-r-dias" role="group" aria-label={`Días de ${de}`}>
        {semana(v.frecuencia).map((x) => (
          <DiaRuta key={x.d} f={f} dia={x.d} {...comun}>
            {x.letra}
          </DiaRuta>
        ))}
      </div>
      <div className="mr-r-milla">
        <span title="Última milla">UM</span>
        <MillaRuta {...comun} />
      </div>
      <VolumenRuta {...comun} tamanos={tamanos} />
    </div>
  );
});
