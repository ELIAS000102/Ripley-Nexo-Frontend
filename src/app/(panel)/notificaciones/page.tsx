"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { Segmento } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { useNotificar } from "@/componentes/notas";
import { notificaciones, type Aviso } from "@/lib/api/rutas";
import { anclaAviso, anclaNovedad, etiquetaAviso, tonoAviso } from "@/lib/avisos";
import { fechaNovedad, marcarNovedadesVistas, NOVEDADES, useNovedadesSinVer, VERSION, type TipoCambio } from "@/lib/novedades";

/*
 * Notificaciones: no está en el menú, se llega desde la campana («Ver todo» o
 * pulsando un aviso). Dos pestañas:
 * - Avisos: los tuyos (hoy, los de tus rutinas), completos y por día, para
 *   leerlos y marcarlos.
 * - Novedades: lo que se ha ido mejorando en Nexo, versión a versión, igual
 *   para todos.
 * La pestaña va en `?ver=`, y el aviso o la versión a la que se llega, en
 * `?aviso=` o `?version=`: se resalta, y un aviso queda leído.
 */

type Pestana = "avisos" | "novedades";
type ListaAvisos = { sinLeer: number; avisos: Aviso[] };

export default function PaginaNotificaciones() {
  return (
    <Suspense>
      <Notificaciones />
    </Suspense>
  );
}

function Notificaciones() {
  const params = useSearchParams();
  const router = useRouter();
  const ruta = usePathname();
  const pestana: Pestana = params.get("ver") === "novedades" ? "novedades" : "avisos";
  const aviso = params.get("aviso");
  const version = params.get("version");
  const destino = aviso ? anclaAviso(aviso) : version ? anclaNovedad(version) : "";
  const consulta = useQuery({ queryKey: ["notificaciones"], queryFn: notificaciones.listar, refetchInterval: 60_000, staleTime: 30_000 });
  const sinLeer = consulta.data?.sinLeer ?? 0;
  const sinVer = useNovedadesSinVer().length;

  const cambiar = (p: Pestana) => router.replace(p === "avisos" ? ruta : `${ruta}?ver=${p}`, { scroll: false });

  return (
    <>
      <div className="cabecera">
        <div>
          <h1>Notificaciones</h1>
          <p>Tus avisos y lo nuevo en Nexo · versión {VERSION}</p>
        </div>
        <Segmento
          etiqueta="Qué ver"
          valor={pestana}
          onCambio={cambiar}
          opciones={[
            { valor: "avisos", texto: <TextoPestana texto="Avisos" n={sinLeer} /> },
            { valor: "novedades", texto: <TextoPestana texto="Novedades" n={sinVer} /> },
          ]}
        />
      </div>
      {pestana === "avisos" ? <Avisos consulta={consulta} destino={destino} /> : <Novedades destino={destino} />}
    </>
  );
}

const TextoPestana = ({ texto, n }: { texto: string; n: number }) => (
  <span className="ntf-pestana">
    {texto}
    {n > 0 && <span className="ntf-cuenta">{n > 99 ? "99+" : n}</span>}
  </span>
);

/** Lleva al aviso o la versión de la URL y lo resalta un momento */
function useIrAlDestino(destino: string, listo: boolean) {
  useEffect(() => {
    if (!destino || !listo) return;
    const el = document.getElementById(destino);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add("ntf-resaltado");
    const t = setTimeout(() => el.classList.remove("ntf-resaltado"), 2400);
    return () => clearTimeout(t);
  }, [destino, listo]);
}

/* ───────── Avisos ───────── */

const formatoDia = new Intl.DateTimeFormat("es-PE", { weekday: "long", day: "numeric", month: "long" });
const formatoHora = new Intl.DateTimeFormat("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false });
function diaDe(iso: string) {
  const d = new Date(iso);
  const hoy = new Date();
  const ayer = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - 1);
  if (d.toDateString() === hoy.toDateString()) return "Hoy";
  if (d.toDateString() === ayer.toDateString()) return "Ayer";
  const t = formatoDia.format(d);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

function Avisos({ consulta, destino }: { consulta: UseQueryResult<ListaAvisos>; destino: string }) {
  const cliente = useQueryClient();
  const notificar = useNotificar();
  const [filtro, setFiltro] = useState<"todos" | "sin-leer">("todos");
  const [marcando, setMarcando] = useState(false);
  const avisos = useMemo(() => consulta.data?.avisos ?? [], [consulta.data]);
  const sinLeer = consulta.data?.sinLeer ?? 0;

  const dias = useMemo(() => {
    const visibles = filtro === "sin-leer" ? avisos.filter((a) => !a.leida) : avisos;
    const m = new Map<string, Aviso[]>();
    for (const a of [...visibles].sort((x, y) => y.creado_en.localeCompare(x.creado_en))) {
      const d = diaDe(a.creado_en);
      m.set(d, [...(m.get(d) ?? []), a]);
    }
    return [...m];
  }, [avisos, filtro]);

  useIrAlDestino(destino, !!consulta.data);

  /** Marca uno como leído sin esperar: la lista cambia ya y luego se vuelve a leer */
  async function leer(a: Aviso) {
    if (a.leida) return;
    // Solo si sigue sin leer: dos llamadas seguidas no descuentan dos veces
    cliente.setQueryData<ListaAvisos>(["notificaciones"], (d) =>
      d?.avisos.some((x) => x.id === a.id && !x.leida) ? { sinLeer: Math.max(0, d.sinLeer - 1), avisos: d.avisos.map((x) => (x.id === a.id ? { ...x, leida: true } : x)) } : d,
    );
    await notificaciones.marcarLeida(a.id).catch(() => null);
    cliente.invalidateQueries({ queryKey: ["notificaciones"] });
  }

  // Al llegar desde la campana pulsando un aviso, queda leído
  const llegado = destino ? avisos.find((a) => anclaAviso(a.id) === destino) : undefined;
  useEffect(() => {
    if (llegado && !llegado.leida) leer(llegado);
  }, [llegado?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function leerTodos() {
    setMarcando(true);
    try {
      await notificaciones.marcarTodas();
      await consulta.refetch();
      notificar("Avisos marcados como leídos");
    } catch (e) {
      notificar("No se pudieron marcar", (e as Error).message, "mal");
    } finally {
      setMarcando(false);
    }
  }

  return (
    <section className="bloque ntf" aria-label="Avisos">
      <div className="ntf-barra">
        <Segmento
          etiqueta="Filtrar"
          valor={filtro}
          onCambio={setFiltro}
          opciones={[
            { valor: "todos", texto: "Todos" },
            { valor: "sin-leer", texto: `Sin leer${sinLeer ? ` (${sinLeer})` : ""}` },
          ]}
        />
        <span className="espacio" />
        <button type="button" className="btn secundario chico" disabled={!sinLeer || marcando} onClick={leerTodos}>
          <Icono nombre="check" />
          Marcar todo como leído
        </button>
      </div>

      {consulta.isPending && (
        <div className="ntf-cargando">
          {Array.from({ length: 3 }, (_, k) => (
            <div key={k} className="esqueleto" style={{ height: 64, borderRadius: 10 }} />
          ))}
        </div>
      )}
      {consulta.isError && (
        <div className="aviso-linea error" role="alert" style={{ margin: 18 }}>
          No se pudieron leer los avisos: {(consulta.error as Error).message}
        </div>
      )}
      {consulta.data && !dias.length && (
        <div className="ntf-vacio">
          <Icono nombre="campana" />
          <b>{filtro === "sin-leer" ? "Lo tienes todo leído" : "No tienes avisos"}</b>
          <p>Aquí llegan los avisos que son para ti. Las mejoras de Nexo están en «Novedades».</p>
        </div>
      )}

      {dias.map(([dia, lista]) => (
        <div key={dia} className="ntf-dia">
          <h3 className="ntf-dia-titulo">{dia}</h3>
          <ul className="ntf-lista">
            {lista.map((a) => (
              <li key={a.id} id={anclaAviso(a.id)} className={`ntf-aviso ${tonoAviso(a)}${a.leida ? "" : " sin-leer"}`}>
                <span className="ntf-punto" aria-hidden="true" />
                <div className="ntf-aviso-cuerpo">
                  <div className="ntf-aviso-cab">
                    <b>{a.titulo}</b>
                    <span className="ntf-tipo">{etiquetaAviso(a)}</span>
                  </div>
                  <p className="ntf-mensaje">{a.mensaje}</p>
                  <time className="ntf-hora" dateTime={a.creado_en}>
                    {formatoHora.format(new Date(a.creado_en))}
                    {a.leida ? " · leído" : ""}
                  </time>
                </div>
                {!a.leida && (
                  <button type="button" className="btn icono fantasma chico" aria-label="Marcar como leído" title="Marcar como leído" onClick={() => leer(a)}>
                    <Icono nombre="check" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/* ───────── Novedades ───────── */

const TIPO: Record<TipoCambio, string> = { nuevo: "Nuevo", mejora: "Mejora", arreglo: "Arreglo" };

function Novedades({ destino }: { destino: string }) {
  const sinVer = useNovedadesSinVer();
  // Lo que había sin ver al entrar sigue marcado mientras se mira
  const [nuevas] = useState(() => new Set(sinVer.map((n) => n.version)));
  useEffect(() => {
    marcarNovedadesVistas();
  }, []);
  useIrAlDestino(destino, true);

  return (
    <ol className="ntf-novedades" aria-label="Novedades de Nexo">
      {NOVEDADES.map((n, i) => (
        <li key={n.version} id={anclaNovedad(n.version)} className={`bloque ntf-version${i === 0 ? " actual" : ""}`}>
          <div className="ntf-version-lado">
            <span className="ntf-version-n">v{n.version}</span>
            <time dateTime={n.fecha}>{fechaNovedad(n.fecha)}</time>
            {i === 0 && <span className="etiqueta primaria">Actual</span>}
          </div>
          <div className="ntf-version-cuerpo">
            <h2>
              {n.titulo}
              {nuevas.has(n.version) && <span className="ntf-nueva">Nueva</span>}
            </h2>
            {n.resumen && <p className="ntf-resumen">{n.resumen}</p>}
            <ul className="ntf-cambios">
              {n.cambios.map((c) => (
                <li key={c.texto}>
                  <span className={`ntf-cambio-tipo ${c.tipo}`}>{TIPO[c.tipo]}</span>
                  <span>{c.texto}</span>
                </li>
              ))}
            </ul>
          </div>
        </li>
      ))}
    </ol>
  );
}
