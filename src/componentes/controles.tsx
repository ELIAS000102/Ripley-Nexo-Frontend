"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Flotante, navegarConFlechas, useFlotante } from "./flotante";
import { Icono } from "./icono";
import { useAlCambiar } from "@/hooks/use-al-cambiar";
import { aIso, deIso, DIAS_CORTOS, fechaLarga, limpiar, mayuscula, MESES } from "@/lib/formato";

/*
 * Controles propios: el desplegable, el calendario y el buscador tienen el
 * estilo de la página en los dos temas en vez del de cada navegador, y se
 * manejan con el teclado.
 */

export interface Opcion {
  valor: string;
  texto: string;
  /** Código que va delante, en una pastilla (RC, 20026…) */
  cod?: string;
  /** Lo que va detrás (una etiqueta «Vencida») */
  extra?: ReactNode;
}

function ContenidoOpcion({ op }: { op: Opcion }) {
  return (
    <>
      {op.cod && <span className="op-cod">{op.cod}</span>}
      <span className="op-txt">{op.texto}</span>
      {op.extra}
    </>
  );
}

/* ───────── Desplegable ───────── */
export function Desplegable({
  id,
  opciones,
  valor,
  onCambio,
  mini = false,
  vacio = "Elige una opción",
  deshabilitado = false,
  ancho,
  actual,
  onAbrir,
  cargando = false,
  error,
  etiqueta,
}: {
  id?: string;
  opciones: Opcion[];
  valor: string | null;
  onCambio: (valor: string) => void;
  /** Sin la caja del control: el de «Filas» de la paginación */
  mini?: boolean;
  vacio?: string;
  deshabilitado?: boolean;
  ancho?: number;
  /** Lo que se enseña mientras las opciones no han llegado (lo ya guardado) */
  actual?: Opcion | null;
  /** Para cargar las opciones solo al abrirlo */
  onAbrir?: () => void;
  cargando?: boolean;
  error?: string | null;
  etiqueta?: string;
}) {
  const f = useFlotante();
  const caja = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const elegida = opciones.find((o) => o.valor === valor) ?? actual ?? undefined;

  useEffect(() => {
    if (!f.abierto) return;
    const t = setTimeout(() => (lista.current?.querySelector<HTMLElement>('[aria-selected="true"]') ?? lista.current?.querySelector<HTMLElement>(".opcion"))?.focus({ preventScroll: true }), 30);
    return () => clearTimeout(t);
  }, [f.abierto]);

  const boton = (
    <button
      ref={f.ancla}
      id={id}
      type="button"
      className={mini ? "desplegable mini" : "desplegable"}
      aria-haspopup="listbox"
      aria-expanded="false"
      aria-label={etiqueta}
      disabled={deshabilitado}
      onClick={() => {
        if (!f.abierto) onAbrir?.();
        f.alternar();
      }}
    >
      <span className="d-valor">{elegida ? <ContenidoOpcion op={elegida} /> : <span className="op-txt tenue">{vacio}</span>}</span>
      <Icono nombre="abajo" />
    </button>
  );

  return (
    <>
      {mini ? boton : <div className="control con-desplegable" ref={caja} style={deshabilitado ? { opacity: 0.6, cursor: "default" } : undefined}>{boton}</div>}
      <Flotante abierto={f.abierto} onCerrar={f.cerrar} ancla={f.ancla} clase="panel-opciones" ancho={ancho ?? Math.max((caja.current ?? f.ancla.current)?.offsetWidth ?? 0, 140)}>
        <div role="listbox" className="opciones" ref={lista} onKeyDown={(e) => navegarConFlechas(e, ".opcion")}>
          {error ? (
            <div className="opciones-vacio" style={{ color: "var(--mal)" }}>
              {error}
            </div>
          ) : cargando && !opciones.length ? (
            <div className="opciones-vacio">Cargando…</div>
          ) : opciones.length ? (
            opciones.map((o) => (
              <button
                key={o.valor}
                type="button"
                role="option"
                className="opcion"
                aria-selected={o.valor === valor}
                onClick={() => {
                  onCambio(o.valor);
                  f.cerrar();
                  f.ancla.current?.focus();
                }}
              >
                <ContenidoOpcion op={o} />
                <span className="op-check">{o.valor === valor && <Icono nombre="check" />}</span>
              </button>
            ))
          ) : (
            <div className="opciones-vacio">No hay opciones.</div>
          )}
        </div>
      </Flotante>
    </>
  );
}

/* ───────── Calendario para elegir una fecha ───────── */
export function SelectorFecha({ id, valor, onCambio }: { id?: string; valor: string; onCambio: (iso: string) => void }) {
  const f = useFlotante();
  const [vista, setVista] = useState(() => (valor ? deIso(valor) : new Date()));
  const [direccion, setDireccion] = useState(0);
  const panel = useRef<HTMLDivElement>(null);
  const elegida = valor ? deIso(valor) : null;

  useEffect(() => {
    if (!f.abierto) return;
    setVista(valor ? deIso(valor) : new Date());
    setDireccion(0);
    const t = setTimeout(() => (panel.current?.querySelector<HTMLElement>('.cp-dia[aria-pressed="true"]') ?? panel.current?.querySelector<HTMLElement>(".cp-dia.hoy"))?.focus({ preventScroll: true }), 30);
    return () => clearTimeout(t);
  }, [f.abierto, valor]);

  const hoyD = new Date();
  hoyD.setHours(0, 0, 0, 0);
  const primero = new Date(vista.getFullYear(), vista.getMonth(), 1);
  const inicio = new Date(primero);
  inicio.setDate(1 - ((primero.getDay() + 6) % 7));
  const dias = Array.from({ length: 42 }, (_, k) => {
    const d = new Date(inicio);
    d.setDate(inicio.getDate() + k);
    return d;
  });

  const mover = (meses: number) => {
    setVista((v) => new Date(v.getFullYear(), v.getMonth() + meses, 1));
    setDireccion(meses);
  };
  const elegir = (iso: string) => {
    onCambio(iso);
    setTimeout(() => {
      f.cerrar();
      f.ancla.current?.focus();
    }, 140);
  };

  return (
    <>
      <div className="control con-desplegable">
        <button ref={f.ancla} id={id} type="button" className="desplegable fecha" aria-haspopup="dialog" aria-expanded="false" onClick={f.alternar}>
          <Icono nombre="calendario" />
          <span className="d-valor">
            <span className="op-txt">{elegida ? fechaLarga(elegida) : "Elige una fecha"}</span>
          </span>
          <Icono nombre="abajo" />
        </button>
      </div>
      <Flotante abierto={f.abierto} onCerrar={f.cerrar} ancla={f.ancla} clase="panel-calendario" ancho={296} alinear="fin">
        <div
          ref={panel}
          onKeyDown={(e) => {
            const paso = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 } as Record<string, number>)[e.key];
            const activo = document.activeElement as HTMLElement | null;
            if (!paso || !activo?.classList.contains("cp-dia")) return;
            e.preventDefault();
            const d = deIso(activo.dataset.f!);
            d.setDate(d.getDate() + paso);
            if (d.getMonth() !== vista.getMonth()) {
              setVista(new Date(d.getFullYear(), d.getMonth(), 1));
              setDireccion(paso > 0 ? 1 : -1);
            }
            setTimeout(() => panel.current?.querySelector<HTMLElement>(`.cp-dia[data-f="${aIso(d)}"]`)?.focus(), 0);
          }}
        >
          <div className="cp-cab">
            <button type="button" className="btn icono fantasma chico" onClick={() => mover(-1)} aria-label="Mes anterior">
              <Icono nombre="izquierda" />
            </button>
            <b>
              {mayuscula(MESES[vista.getMonth()])} de {vista.getFullYear()}
            </b>
            <button type="button" className="btn icono fantasma chico" onClick={() => mover(1)} aria-label="Mes siguiente">
              <Icono nombre="derecha" />
            </button>
          </div>
          <div className="cp-semana">
            {DIAS_CORTOS.map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
          <div key={`${vista.getFullYear()}-${vista.getMonth()}`} className={`cp-rejilla ${direccion > 0 ? "desde-der" : direccion < 0 ? "desde-izq" : ""}`}>
            {dias.map((d) => {
              const iso = aIso(d);
              return (
                <button
                  key={iso}
                  type="button"
                  className={`cp-dia ${d.getMonth() !== vista.getMonth() ? "fuera" : ""} ${+d === +hoyD ? "hoy" : ""}`}
                  data-f={iso}
                  aria-pressed={!!elegida && +d === +elegida}
                  aria-label={d.toLocaleDateString("es-PE", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                  onClick={() => elegir(iso)}
                >
                  {d.getDate()}
                </button>
              );
            })}
          </div>
          <div className="cp-pie">
            <button type="button" className="btn fantasma chico" onClick={() => elegir(aIso(new Date()))}>
              Hoy
            </button>
            <span className="tenue" style={{ fontSize: 12 }}>
              {elegida ? fechaLarga(elegida) : ""}
            </span>
          </div>
        </div>
      </Flotante>
    </>
  );
}

/* ───────── Selector de hora ───────── */

const HORAS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTOS = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));

/**
 * Una hora (HH:MM, 24 horas) en una cuadrícula de horas y otra de minutos de
 * 5 en 5, con el estilo del calendario. `ahora` marca con un aro la hora de
 * ahora; `quitar` deja vaciarla.
 */
export function SelectorHora({
  id,
  valor,
  onCambio,
  vacio = "Elige una hora",
  ahora,
  quitar,
}: {
  id?: string;
  valor: string | null;
  onCambio: (hora: string | null) => void;
  vacio?: string;
  /** La hora de ahora (HH:MM), para marcarla */
  ahora?: string;
  /** El texto del botón que la vacía; sin él no se puede vaciar */
  quitar?: string;
}) {
  const f = useFlotante();
  const panel = useRef<HTMLDivElement>(null);
  const [h, m] = valor && /^\d{2}:\d{2}$/.test(valor) ? valor.split(":") : [null, null];
  const horaAhora = ahora?.slice(0, 2);

  useEffect(() => {
    if (!f.abierto) return;
    const t = setTimeout(
      () =>
        (
          panel.current?.querySelector<HTMLElement>('.sh-hora[aria-pressed="true"]') ??
          panel.current?.querySelector<HTMLElement>(".sh-hora.hoy") ??
          panel.current?.querySelector<HTMLElement>(".sh-hora")
        )?.focus({ preventScroll: true }),
      30,
    );
    return () => clearTimeout(t);
  }, [f.abierto]);

  const cerrar = () =>
    setTimeout(() => {
      f.cerrar();
      f.ancla.current?.focus();
    }, 140);
  // Elegir la hora deja los minutos que tenía (o :00); elegir los minutos cierra
  const elegirHora = (hh: string) => onCambio(`${hh}:${m ?? "00"}`);
  const elegirMinuto = (mm: string) => {
    onCambio(`${h ?? horaAhora ?? "00"}:${mm}`);
    cerrar();
  };

  return (
    <>
      <div className="control con-desplegable">
        <button ref={f.ancla} id={id} type="button" className="desplegable fecha" aria-haspopup="dialog" aria-expanded="false" onClick={f.alternar}>
          <Icono nombre="reloj" />
          <span className="d-valor">
            <span className={`op-txt${valor ? " sh-valor" : " sh-vacio"}`}>{valor || vacio}</span>
          </span>
          <Icono nombre="abajo" />
        </button>
      </div>
      <Flotante abierto={f.abierto} onCerrar={f.cerrar} ancla={f.ancla} clase="panel-calendario panel-hora" ancho={288} alinear="inicio">
        <div
          ref={panel}
          onKeyDown={(e) => {
            const paso = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: -6, ArrowDown: 6 } as Record<string, number>)[e.key];
            const activo = document.activeElement as HTMLElement | null;
            const rejilla = activo?.closest(".sh-rejilla");
            if (!paso || !rejilla) return;
            e.preventDefault();
            const botones = [...rejilla.querySelectorAll<HTMLElement>("button")];
            const i = botones.indexOf(activo!);
            botones[Math.min(botones.length - 1, Math.max(0, i + paso))]?.focus();
          }}
        >
          <div className="cp-cab sh-cab">
            <b>{h ? `${h}:${m}` : "--:--"}</b>
            <span className="tenue">24 horas</span>
          </div>
          <small className="sh-titulo">Hora</small>
          <div className="sh-rejilla">
            {HORAS.map((hh) => (
              <button
                key={hh}
                type="button"
                className={`cp-dia sh-hora${hh === horaAhora ? " hoy" : ""}`}
                aria-pressed={hh === h}
                aria-label={`${hh} horas`}
                onClick={() => elegirHora(hh)}
              >
                {hh}
              </button>
            ))}
          </div>
          <small className="sh-titulo">Minutos</small>
          <div className="sh-rejilla">
            {MINUTOS.map((mm) => (
              <button
                key={mm}
                type="button"
                className="cp-dia sh-minuto"
                aria-pressed={mm === m}
                aria-label={`${mm} minutos`}
                onClick={() => elegirMinuto(mm)}
              >
                :{mm}
              </button>
            ))}
          </div>
          {(quitar || ahora) && (
            <div className="cp-pie">
              {quitar ? (
                <button
                  type="button"
                  className="btn fantasma chico"
                  disabled={!valor}
                  onClick={() => {
                    onCambio(null);
                    cerrar();
                  }}
                >
                  {quitar}
                </button>
              ) : (
                <span />
              )}
              {ahora && (
                <span className="tenue" style={{ fontSize: 12 }}>
                  Ahora: {ahora}
                </span>
              )}
            </div>
          )}
        </div>
      </Flotante>
    </>
  );
}

/* ───────── Buscador con sugerencias ───────── */
export interface Sugerencia {
  valor: string;
  cod?: string;
  texto: string;
}

/**
 * Escribe y elige. Con `opciones` filtra una lista que ya se tiene; con
 * `buscar` pregunta al backend mientras se escribe (con una pausa corta).
 */
export function Buscador({
  id,
  elegido,
  onElegir,
  opciones,
  buscar,
  placeholder,
  minimo = 0,
  seguir = false,
}: {
  id?: string;
  /** Lo elegido, para escribirlo en la caja */
  elegido: Sugerencia | null;
  onElegir: (s: Sugerencia) => void;
  opciones?: Sugerencia[];
  buscar?: (q: string) => Promise<Sugerencia[]>;
  placeholder?: string;
  /** Letras que hacen falta antes de preguntar al backend */
  minimo?: number;
  /** Para agregar uno tras otro: al elegir, la caja queda vacía y con el cursor; Intro elige el del código escrito, o el único que sale */
  seguir?: boolean;
}) {
  const f = useFlotante<HTMLDivElement>();
  const input = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const etiqueta = (s: Sugerencia | null) => (s ? `${s.cod ? `${s.cod} ` : ""}${s.texto}`.trim() : "");
  const [texto, setTexto] = useState(etiqueta(elegido));
  const [remotas, setRemotas] = useState<Sugerencia[] | null>(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Lo elegido desde fuera (al cambiar de país, por ejemplo) se escribe en la caja
  useAlCambiar([elegido?.valor], () => setTexto(etiqueta(elegido)));

  const q = texto.trim();
  const esElegido = !!elegido && q === etiqueta(elegido);

  useEffect(() => {
    if (!buscar || !f.abierto) return;
    const consulta = esElegido ? (elegido?.cod ?? q) : q;
    if (consulta.length < minimo) {
      setRemotas(null);
      return;
    }
    let vigente = true;
    setCargando(true);
    const t = setTimeout(() => {
      buscar(consulta)
        .then((r) => vigente && (setRemotas(r), setError(null)))
        .catch((e: Error) => vigente && setError(e.message))
        .finally(() => vigente && setCargando(false));
    }, 250);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [q, f.abierto, buscar, minimo, esElegido]); // eslint-disable-line react-hooks/exhaustive-deps

  const encontrados = buscar
    ? (remotas ?? [])
    : esElegido
      ? (opciones ?? [])
      : (opciones ?? []).filter((o) => limpiar(etiqueta(o)).includes(limpiar(q))).slice(0, 80);

  const elegir = (s: Sugerencia) => {
    setTexto(seguir ? "" : etiqueta(s));
    onElegir(s);
    if (seguir) {
      setRemotas(null);
      input.current?.focus();
    }
    f.cerrar();
  };

  let cuerpo: ReactNode;
  if (buscar && q.length < minimo && !esElegido) cuerpo = <div className="opciones-vacio">Escribe al menos {minimo} letras o el código.</div>;
  else if (cargando && !encontrados.length) cuerpo = <div className="opciones-vacio">Buscando…</div>;
  else if (error) cuerpo = <div className="opciones-vacio" style={{ color: "var(--mal)" }}>{error}</div>;
  else if (!encontrados.length) cuerpo = <div className="opciones-vacio">Ninguno coincide. Prueba con el código o parte del nombre.</div>;
  else
    cuerpo = (
      <div role="listbox" className="opciones" ref={lista} onKeyDown={(e) => navegarConFlechas(e, ".opcion")}>
        {encontrados.map((s) => (
          <button
            key={s.valor}
            type="button"
            role="option"
            className="opcion"
            aria-selected={s.valor === elegido?.valor}
            onMouseDown={(e) => {
              e.preventDefault();
              elegir(s);
            }}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), elegir(s))}
          >
            {s.cod && <span className="op-cod">{s.cod}</span>}
            <span className="op-txt">{s.texto}</span>
            <span className="op-check">{s.valor === elegido?.valor && <Icono nombre="check" />}</span>
          </button>
        ))}
      </div>
    );

  return (
    <>
      <div className="control" ref={f.ancla}>
        <Icono nombre="buscar" />
        <input
          ref={input}
          id={id}
          value={texto}
          placeholder={placeholder}
          autoComplete="off"
          role="combobox"
          aria-expanded={f.abierto}
          onFocus={f.abrir}
          onChange={(e) => {
            setTexto(e.target.value);
            f.abrir();
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && f.abierto) {
              e.preventDefault();
              lista.current?.querySelector<HTMLElement>(".opcion")?.focus();
            }
            if (e.key === "Enter" && seguir && f.abierto) {
              e.preventDefault();
              const s = cargando ? undefined : (encontrados.find((x) => x.cod === q) ?? (encontrados.length === 1 ? encontrados[0] : undefined));
              if (s) elegir(s);
            }
          }}
          onBlur={() => {
            // Si se escribió algo y no se eligió, vuelve a lo elegido
            setTimeout(() => {
              if (!f.ancla.current?.contains(document.activeElement) && !lista.current?.contains(document.activeElement)) setTexto(etiqueta(elegido));
            }, 150);
          }}
        />
        {cargando && <span className="giro-chico tenue" />}
      </div>
      <Flotante abierto={f.abierto} onCerrar={f.cerrar} ancla={f.ancla} clase="panel-opciones" ancho={f.ancla.current?.offsetWidth}>
        {cuerpo}
      </Flotante>
    </>
  );
}

/* ───────── Desplegable de varios: se marcan y desmarcan sin cerrarse ───────── */
export function DesplegableVarios({
  id,
  opciones,
  valores,
  onCambio,
  vacio = "Elige una o varias",
  deshabilitado = false,
  cargando = false,
  etiqueta,
  ancho = 180,
  algunaSiempre = false,
}: {
  id?: string;
  opciones: Opcion[];
  valores: string[];
  onCambio: (valores: string[]) => void;
  vacio?: string;
  deshabilitado?: boolean;
  cargando?: boolean;
  etiqueta?: string;
  /** El ancho mínimo de la lista, para nombres largos */
  ancho?: number;
  /** No puede quedar vacío: no ofrece quitarlas todas */
  algunaSiempre?: boolean;
}) {
  const f = useFlotante();
  const caja = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const elegidas = opciones.filter((o) => valores.includes(o.valor));
  const todas = opciones.length > 0 && elegidas.length === opciones.length;

  useEffect(() => {
    if (!f.abierto) return;
    const t = setTimeout(() => lista.current?.querySelector<HTMLElement>(".opcion")?.focus({ preventScroll: true }), 30);
    return () => clearTimeout(t);
  }, [f.abierto]);

  const alternar = (v: string) => onCambio(valores.includes(v) ? valores.filter((x) => x !== v) : [...valores, v]);

  return (
    <>
      <div className="control con-desplegable" ref={caja} style={deshabilitado ? { opacity: 0.6, cursor: "default" } : undefined}>
        <button ref={f.ancla} id={id} type="button" className="desplegable" aria-haspopup="listbox" aria-expanded="false" aria-label={etiqueta} disabled={deshabilitado} onClick={f.alternar}>
          <span className="d-valor">
            {elegidas.length === 1 ? (
              <ContenidoOpcion op={elegidas[0]} />
            ) : elegidas.length > 1 ? (
              <span className="op-txt">{todas ? `Todas (${elegidas.length})` : `${elegidas.length} elegidas`}</span>
            ) : (
              <span className="op-txt tenue">{cargando ? "Cargando…" : vacio}</span>
            )}
          </span>
          <Icono nombre="abajo" />
        </button>
      </div>
      <Flotante abierto={f.abierto} onCerrar={f.cerrar} ancla={f.ancla} clase="panel-opciones" ancho={Math.max(caja.current?.offsetWidth ?? 0, ancho)}>
        <div role="listbox" aria-multiselectable="true" className="opciones" ref={lista} onKeyDown={(e) => navegarConFlechas(e, ".opcion")}>
          {opciones.length > 1 && !(algunaSiempre && todas) && (
            <button type="button" role="option" className="opcion" aria-selected={todas} onClick={() => onCambio(todas ? [] : opciones.map((o) => o.valor))}>
              <span className="op-txt">{todas ? "Quitar todas" : "Elegir todas"}</span>
              <span className="op-check">{todas && <Icono nombre="check" />}</span>
            </button>
          )}
          {opciones.length ? (
            opciones.map((o) => (
              <button key={o.valor} type="button" role="option" className="opcion" aria-selected={valores.includes(o.valor)} onClick={() => alternar(o.valor)}>
                <ContenidoOpcion op={o} />
                <span className="op-check">{valores.includes(o.valor) && <Icono nombre="check" />}</span>
              </button>
            ))
          ) : (
            <div className="opciones-vacio">{cargando ? "Cargando…" : "No hay opciones."}</div>
          )}
        </div>
      </Flotante>
    </>
  );
}

/* ───────── Segmentado: la pastilla se desliza a lo elegido ───────── */
export function Segmento<T extends string>({
  opciones,
  valor,
  onCambio,
  id,
  ancho = false,
  etiqueta,
}: {
  opciones: { valor: T; texto: ReactNode }[];
  valor: T;
  onCambio: (v: T) => void;
  id?: string;
  /** Ocupa todo el ancho, con los botones repartidos */
  ancho?: boolean;
  etiqueta?: string;
}) {
  const caja = useRef<HTMLDivElement>(null);
  const pastilla = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const mover = () => {
      const b = caja.current?.querySelector<HTMLElement>('button[aria-pressed="true"]');
      if (b && pastilla.current) {
        pastilla.current.style.width = `${b.offsetWidth}px`;
        pastilla.current.style.transform = `translateX(${b.offsetLeft}px)`;
      }
    };
    mover();
    const o = new ResizeObserver(mover);
    if (caja.current) o.observe(caja.current);
    return () => o.disconnect();
  }, [valor, opciones.length]);

  return (
    <div className="segmento" id={id} ref={caja} role="group" aria-label={etiqueta} style={ancho ? { display: "flex", width: "100%" } : undefined}>
      <span className="pastilla" ref={pastilla} />
      {opciones.map((o) => (
        <button key={o.valor} type="button" aria-pressed={o.valor === valor} style={ancho ? { flex: 1 } : undefined} onClick={() => onCambio(o.valor)}>
          {o.texto}
        </button>
      ))}
    </div>
  );
}

export function Interruptor({ activo, onCambio, etiqueta, id, deshabilitado }: { activo: boolean; onCambio: (v: boolean) => void; etiqueta: string; id?: string; deshabilitado?: boolean }) {
  return <button type="button" id={id} className="interruptor" role="switch" aria-checked={activo} aria-label={etiqueta} disabled={deshabilitado} onClick={() => onCambio(!activo)} />;
}

/** Un número que cuenta hasta su valor nuevo */
export function Contador({ valor, formato }: { valor: number; formato: (n: number) => string }) {
  const [mostrado, setMostrado] = useState(valor);
  const previo = useRef(valor);
  useEffect(() => {
    const desde = previo.current;
    previo.current = valor;
    if (desde === valor) return;
    const t0 = performance.now();
    let raf = 0;
    const paso = (t: number) => {
      const p = Math.min((t - t0) / 500, 1);
      const e = 1 - Math.pow(1 - p, 3);
      setMostrado(Math.round(desde + (valor - desde) * e));
      if (p < 1) raf = requestAnimationFrame(paso);
    };
    raf = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(raf);
  }, [valor]);
  return <>{formato(mostrado)}</>;
}
