"use client";

import { useState, type DragEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Desplegable, Segmento, SelectorFecha, type Opcion } from "@/componentes/controles";
import { Icono } from "@/componentes/icono";
import { useNotificar } from "@/componentes/notas";
import { usePreguntar } from "@/componentes/preguntar";
import { tareas, type EstadoTarea, type Integrante, type PrioridadTarea, type Tablero, type Tarea } from "@/lib/api/rutas";

/*
 * Tablero de tareas del equipo de Agenda: una columna por estado (pendiente,
 * en curso, en revisión y hecha). Cada tarjeta lleva su responsable, su
 * prioridad y su fecha límite; se mueve arrastrándola a otra columna o con
 * sus flechas, y se edita o se borra desde la propia tarjeta.
 */

const ESTADOS: EstadoTarea[] = ["pendiente", "en_curso", "en_revision", "hecha"];
const TITULO_ESTADO: Record<EstadoTarea, string> = { pendiente: "Pendiente", en_curso: "En curso", en_revision: "En revisión", hecha: "Hecha" };
const PRIORIDAD: Record<PrioridadTarea, string> = { alta: "Alta", media: "Media", baja: "Baja" };

type Modo = { tipo: "ver" } | { tipo: "nueva"; estado: EstadoTarea } | { tipo: "editar"; tarea: Tarea };

const formatoFecha = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short" });
/** "2026-12-05" → "5 dic." (al mediodía, para que la zona horaria no la cambie de día) */
const fechaCorta = (iso: string) => formatoFecha.format(new Date(`${iso}T12:00:00`));
const iniciales = (nombre: string) =>
  nombre
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");

/** El tablero con la tarea ya en su nueva columna, para no esperar al servidor */
function conTareaMovida(t: Tablero, id: string, estado: EstadoTarea): Tablero {
  const tarea = t.columnas.flatMap((c) => c.tareas).find((x) => x.id === id);
  if (!tarea) return t;
  const movida = { ...tarea, estado, vencida: estado === "hecha" ? false : tarea.vencida };
  return {
    ...t,
    columnas: t.columnas.map((c) => ({
      ...c,
      tareas: c.estado === estado ? [...c.tareas.filter((x) => x.id !== id), movida] : c.tareas.filter((x) => x.id !== id),
    })),
  };
}

export default function PaginaTareas() {
  const cliente = useQueryClient();
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const [filtro, setFiltro] = useState("");
  const [modo, setModo] = useState<Modo>({ tipo: "ver" });
  const [arrastrada, setArrastrada] = useState<Tarea | null>(null);
  const [destino, setDestino] = useState<EstadoTarea | null>(null);
  const clave = ["tareas", filtro];
  const tablero = useQuery({ queryKey: clave, queryFn: () => tareas.tablero(filtro || undefined) });
  const equipo = tablero.data?.equipo ?? [];
  const resumen = tablero.data?.resumen;

  const recargar = () => cliente.invalidateQueries({ queryKey: ["tareas"] });

  const mover = async (t: Tarea, estado: EstadoTarea) => {
    if (t.estado === estado) return;
    const previo = cliente.getQueryData<Tablero>(clave);
    if (previo) cliente.setQueryData(clave, conTareaMovida(previo, t.id, estado));
    try {
      await tareas.mover(t.id, estado);
      notificar(`«${t.titulo}» pasó a ${TITULO_ESTADO[estado]}`);
    } catch (e) {
      if (previo) cliente.setQueryData(clave, previo);
      notificar("No se pudo mover la tarea", (e as Error).message, "mal");
    } finally {
      await recargar();
    }
  };

  const borrar = async (t: Tarea) => {
    const ok = await preguntar(`Borrar «${t.titulo}»`, ["La tarea sale del tablero para todo el equipo.", "No se puede deshacer."], { si: "Borrar", peligro: true });
    if (!ok) return;
    try {
      await tareas.borrar(t.id);
      notificar("Tarea borrada", t.titulo);
      if (modo.tipo === "editar" && modo.tarea.id === t.id) setModo({ tipo: "ver" });
      await recargar();
    } catch (e) {
      notificar("No se pudo borrar la tarea", (e as Error).message, "mal");
    }
  };

  const soltar = (e: DragEvent, estado: EstadoTarea) => {
    e.preventDefault();
    setDestino(null);
    if (arrastrada) void mover(arrastrada, estado);
    setArrastrada(null);
  };

  const opcionesFiltro: Opcion[] = [{ valor: "", texto: "Todo el equipo" }, ...equipo.map((i) => ({ valor: i.id, texto: i.nombre })), { valor: "sin", texto: "Sin responsable" }];

  return (
    <>
      <div className="cabecera">
        <div>
          <h1>Tablero de tareas</h1>
          <p>Lo que tiene que hacer el equipo de Agenda: quién se encarga, para cuándo y en qué estado está.</p>
        </div>
        <div className="tb-acciones">
          <div className="tb-filtro">
            <Desplegable opciones={opcionesFiltro} valor={filtro} onCambio={setFiltro} etiqueta="Responsable" ancho={220} />
          </div>
          <button type="button" className="btn primario" onClick={() => setModo({ tipo: "nueva", estado: "pendiente" })}>
            <Icono nombre="mas" />
            Nueva tarea
          </button>
        </div>
      </div>

      {resumen && (
        <div className="tb-resumen" aria-live="polite">
          <span className="tb-cifra">
            <b>{resumen.total}</b> {resumen.total === 1 ? "tarea" : "tareas"}
          </span>
          <span className="tb-cifra">
            <b>{resumen.porEstado.en_curso + resumen.porEstado.en_revision}</b> en marcha
          </span>
          <span className="tb-cifra bien">
            <b>{resumen.porEstado.hecha}</b> {resumen.porEstado.hecha === 1 ? "hecha" : "hechas"}
          </span>
          {resumen.vencidas > 0 && (
            <span className="tb-cifra mal">
              <b>{resumen.vencidas}</b> {resumen.vencidas === 1 ? "vencida" : "vencidas"}
            </span>
          )}
        </div>
      )}

      {modo.tipo !== "ver" && (
        <FormTarea
          key={modo.tipo === "editar" ? modo.tarea.id : `nueva-${modo.estado}`}
          tarea={modo.tipo === "editar" ? modo.tarea : null}
          estado={modo.tipo === "nueva" ? modo.estado : modo.tarea.estado}
          equipo={equipo}
          onCancelar={() => setModo({ tipo: "ver" })}
          onGuardado={async (t, nueva) => {
            notificar(nueva ? "Tarea creada" : "Tarea guardada", t.titulo);
            setModo({ tipo: "ver" });
            await recargar();
          }}
        />
      )}

      {tablero.error ? (
        <div className="bloque tb-error">{(tablero.error as Error).message}</div>
      ) : (
        <div className="tb-tablero">
          {ESTADOS.map((estado, k) => {
            const columna = tablero.data?.columnas.find((c) => c.estado === estado);
            return (
              <section
                key={estado}
                className={`tb-columna ${estado}${destino === estado ? " destino" : ""}`}
                aria-label={TITULO_ESTADO[estado]}
                onDragOver={(e) => {
                  if (!arrastrada) return;
                  e.preventDefault();
                  setDestino(estado);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node)) setDestino(null);
                }}
                onDrop={(e) => soltar(e, estado)}
              >
                <header className="tb-columna-cab">
                  <span className="tb-punto" aria-hidden="true" />
                  <h2>{TITULO_ESTADO[estado]}</h2>
                  <span className="tb-cuenta">{columna?.tareas.length ?? 0}</span>
                  <button type="button" className="btn icono fantasma chico" title={`Nueva tarea en ${TITULO_ESTADO[estado]}`} onClick={() => setModo({ tipo: "nueva", estado })}>
                    <Icono nombre="mas" />
                  </button>
                </header>
                <div className="tb-columna-cuerpo">
                  {tablero.isPending &&
                    [0, 1].map((n) => (
                      <div key={n} className="tb-tarjeta">
                        <div className="esqueleto" style={{ width: "40%" }} />
                        <div className="esqueleto" style={{ width: "85%" }} />
                      </div>
                    ))}
                  {columna?.tareas.map((t) => (
                    <TarjetaTarea
                      key={t.id}
                      tarea={t}
                      anterior={ESTADOS[k - 1]}
                      siguiente={ESTADOS[k + 1]}
                      arrastrando={arrastrada?.id === t.id}
                      onArrastrar={setArrastrada}
                      onMover={mover}
                      onEditar={() => setModo({ tipo: "editar", tarea: t })}
                      onBorrar={() => borrar(t)}
                    />
                  ))}
                  {columna && !columna.tareas.length && <p className="tb-vacia">{estado === "pendiente" ? "Nada pendiente. Crea una tarea con «Nueva tarea»." : "Arrastra aquí una tarea."}</p>}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}

function TarjetaTarea({
  tarea: t,
  anterior,
  siguiente,
  arrastrando,
  onArrastrar,
  onMover,
  onEditar,
  onBorrar,
}: {
  tarea: Tarea;
  anterior?: EstadoTarea;
  siguiente?: EstadoTarea;
  arrastrando: boolean;
  onArrastrar: (t: Tarea | null) => void;
  onMover: (t: Tarea, estado: EstadoTarea) => void;
  onEditar: () => void;
  onBorrar: () => void;
}) {
  return (
    <article
      className={`tb-tarjeta${t.vencida ? " vencida" : ""}${arrastrando ? " arrastrando" : ""}`}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", t.id);
        onArrastrar(t);
      }}
      onDragEnd={() => onArrastrar(null)}
    >
      <div className="tb-tarjeta-cab">
        <span className={`tb-prioridad ${t.prioridad}`}>{PRIORIDAD[t.prioridad]}</span>
        <span className="tb-tarjeta-acciones">
          <button type="button" className="btn icono fantasma chico" title="Editar" onClick={onEditar}>
            <Icono nombre="lapiz" />
          </button>
          <button type="button" className="btn icono fantasma chico peligro-suave" title="Borrar" onClick={onBorrar}>
            <Icono nombre="quitar" />
          </button>
        </span>
      </div>
      <h3>{t.titulo}</h3>
      {t.descripcion && <p className="tb-descripcion">{t.descripcion}</p>}
      <footer className="tb-tarjeta-pie">
        <span className={`tb-responsable${t.responsable ? "" : " sin"}`} title={t.responsable?.nombre ?? "Sin responsable"}>
          <span className="tb-avatar" aria-hidden="true">
            {t.responsable ? iniciales(t.responsable.nombre) : "?"}
          </span>
          {t.responsable?.nombre ?? "Sin responsable"}
        </span>
        {t.fechaLimite && (
          <span className={`tb-fecha${t.vencida ? " vencida" : ""}`} title={t.vencida ? "Vencida" : "Fecha límite"}>
            <Icono nombre="calendario" />
            {fechaCorta(t.fechaLimite)}
          </span>
        )}
      </footer>
      <div className="tb-mover">
        <button type="button" className="btn fantasma chico" disabled={!anterior} title={anterior ? `Mover a ${TITULO_ESTADO[anterior]}` : undefined} onClick={() => anterior && onMover(t, anterior)}>
          <Icono nombre="izquierda" />
        </button>
        <button type="button" className="btn fantasma chico" disabled={!siguiente} title={siguiente ? `Mover a ${TITULO_ESTADO[siguiente]}` : undefined} onClick={() => siguiente && onMover(t, siguiente)}>
          {siguiente ? TITULO_ESTADO[siguiente] : "Hecha"}
          <Icono nombre="derecha" />
        </button>
      </div>
    </article>
  );
}

function FormTarea({
  tarea,
  estado,
  equipo,
  onCancelar,
  onGuardado,
}: {
  tarea: Tarea | null;
  estado: EstadoTarea;
  equipo: Integrante[];
  onCancelar: () => void;
  onGuardado: (t: Tarea, nueva: boolean) => void;
}) {
  const [titulo, setTitulo] = useState(tarea?.titulo ?? "");
  const [descripcion, setDescripcion] = useState(tarea?.descripcion ?? "");
  const [prioridad, setPrioridad] = useState<PrioridadTarea>(tarea?.prioridad ?? "media");
  const [responsable, setResponsable] = useState(tarea?.responsable?.id ?? "");
  const [fecha, setFecha] = useState(tarea?.fechaLimite ?? "");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const guardar = async () => {
    const t = titulo.trim();
    if (t.length < 3) return setError("El título necesita al menos 3 caracteres.");
    setError(null);
    setGuardando(true);
    try {
      const cuerpo = { titulo: t, descripcion: descripcion.trim() || null, prioridad, responsableId: responsable || null, fechaLimite: fecha || null };
      onGuardado(tarea ? await tareas.editar(tarea.id, cuerpo) : await tareas.crear({ ...cuerpo, estado }), !tarea);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="bloque tb-form">
      <header>
        <span className="tb-form-que">{tarea ? "Editar tarea" : `Nueva tarea · ${TITULO_ESTADO[estado]}`}</span>
        <h2>{titulo.trim() || "Sin título"}</h2>
      </header>
      <div className="tb-form-campos">
        <div className="campo tb-ancho">
          <label htmlFor="tb-titulo">Título</label>
          <div className="control">
            <input id="tb-titulo" maxLength={120} placeholder="Cargar la malla de Cyber, revisar el reporte ST…" value={titulo} onChange={(e) => setTitulo(e.target.value)} onKeyDown={(e) => e.key === "Enter" && guardar()} autoFocus />
          </div>
        </div>
        <div className="campo">
          <label htmlFor="tb-responsable">Responsable</label>
          <Desplegable id="tb-responsable" opciones={[{ valor: "", texto: "Sin responsable" }, ...equipo.map((i) => ({ valor: i.id, texto: i.nombre }))]} valor={responsable} onCambio={setResponsable} />
        </div>
        <div className="campo">
          <label>Prioridad</label>
          <Segmento
            etiqueta="Prioridad"
            ancho
            valor={prioridad}
            onCambio={setPrioridad}
            opciones={(["baja", "media", "alta"] as const).map((p) => ({ valor: p, texto: PRIORIDAD[p] }))}
          />
        </div>
        <div className="campo">
          <label htmlFor="tb-fecha">
            Fecha límite <span className="tenue">(opcional)</span>
          </label>
          <div className="tb-fecha-control">
            <SelectorFecha id="tb-fecha" valor={fecha} onCambio={setFecha} />
            {fecha && (
              <button type="button" className="btn icono fantasma" title="Quitar la fecha" onClick={() => setFecha("")}>
                <Icono nombre="cerrar" />
              </button>
            )}
          </div>
        </div>
        <div className="campo tb-ancho">
          <label htmlFor="tb-desc">
            Descripción <span className="tenue">(opcional)</span>
          </label>
          <textarea id="tb-desc" className="tb-textarea" maxLength={2000} rows={3} placeholder="Qué hay que hacer y cómo saber que está hecho…" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
        </div>
      </div>
      {error && <p className="tb-error-form">{error}</p>}
      <footer className="tb-form-pie">
        <button type="button" className="btn fantasma" onClick={onCancelar} disabled={guardando}>
          Cancelar
        </button>
        <button type="button" className="btn primario" onClick={guardar} disabled={guardando}>
          {guardando ? <span className="giro-chico" /> : <Icono nombre="check" />}
          {tarea ? "Guardar cambios" : "Crear tarea"}
        </button>
      </footer>
    </div>
  );
}
