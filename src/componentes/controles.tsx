"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Flotante, navegarConFlechas, useFlotante } from "./flotante";
import { Icono } from "./icono";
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
  useEffect(() => setTexto(etiqueta(elegido)), [elegido?.valor]); // eslint-disable-line react-hooks/exhaustive-deps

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
    setTexto(etiqueta(s));
    onElegir(s);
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
