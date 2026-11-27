"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Icono } from "@/componentes/icono";
import { Interruptor } from "@/componentes/controles";
import { useNotificar } from "@/componentes/notas";
import { usePreguntar } from "@/componentes/preguntar";
import { Mensaje, type MensajeUI } from "@/componentes/silvana/mensaje";
import { ProgresoSilvana, type Espera } from "@/componentes/silvana/progreso";
import { MarcaSilvana, type EstadoLapiz } from "@/componentes/silvana/marca";
import { useSesion } from "@/hooks/use-sesion";
import { agente, chats as apiChats, type Chat, type MensajeChat, type ModoAgente } from "@/lib/api/rutas";
import { conMeta, ErrorAgente, esCambioAplicado, llamarV2, llamarV3, motivoPorTexto, nuevaPeticion, pareceCambio, separarMeta, type Pendiente, type Progreso, type Respuesta, type Vuelo } from "@/lib/silvana";

/*
 * El chat con Silvana. Cada conversación se guarda en el backend (y su id es la
 * sesión de la memoria de n8n). El modo editor es un permiso que concede el
 * backend y se apaga solo a la media hora; aquí solo se pinta lo que dice.
 * Se puede preguntar en un chat mientras otro espera su respuesta.
 */

const CLAVE_V3 = "ripley-track:usar-v3";
const CELULAR = "(max-width: 760px)";
/** El permiso de editor dura media hora (lo decide el backend) */
const MINUTOS_EDITOR = 30;
const MOTIVOS_SILENCIOSOS = new Set(["vacia", "saturado", "tiempo", "red"]);
const FRASES_REINTENTO = ["Dándole otra vuelta…", "Ordenando las ideas…", "Ya casi lo tengo…"];
const SUGERENCIAS = ["¿Cuánta capacidad de picking le queda a la 1130 esta semana?", "Dame los OPL de la SE en Lima", "Resume el reporte de centros de distribución de hoy", "¿Qué agendas de despacho están cerradas mañana?"];

/**
 * Lleva la conversación al final. El desplazamiento suave es propio (con
 * requestAnimationFrame): el «smooth» del navegador no avanza en todos los
 * entornos. Persigue el final aunque el contenido siga creciendo.
 */
function bajar(c: HTMLElement, suave: boolean) {
  if (!suave || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    c.scrollTop = c.scrollHeight;
    return;
  }
  const desde = c.scrollTop;
  const t0 = performance.now();
  const DURA = 420;
  const paso = (t: number) => {
    const k = Math.min(1, (t - t0) / DURA);
    const suavizado = 1 - Math.pow(1 - k, 3);
    c.scrollTop = desde + (c.scrollHeight - c.clientHeight - desde) * suavizado;
    if (k < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
}

/** Hoy, Ayer, Esta semana o Anteriores: para agrupar la lista de chats */
function grupoDe(fecha: string) {
  const d = new Date(fecha);
  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const dias = Math.floor((hoy.getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86_400_000);
  return dias <= 0 ? "Hoy" : dias === 1 ? "Ayer" : dias < 7 ? "Esta semana" : "Anteriores";
}
const horaCorta = (fecha: string) => {
  const d = new Date(fecha);
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit", hour12: false }) : d.toLocaleDateString("es-PE", { day: "2-digit", month: "short" });
};
const esNotificaciones = (c?: Chat | null) => c?.tipo === "notificaciones";
let siguiente = 1;
const claveNueva = () => `m${siguiente++}`;

function aUI(m: MensajeChat): MensajeUI {
  const { texto, meta } = separarMeta(m.texto);
  return { clave: m.id ?? claveNueva(), id: m.id, rol: m.rol === "usuario" ? "usuario" : "agente", texto, meta, datos: (m.datos as Record<string, any>) ?? null, cuando: m.creado_en ? new Date(m.creado_en) : new Date() };
}

export default function PaginaSilvana() {
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const { sesion } = useSesion();
  const nombreUsuario = sesion?.usuario.nombre || sesion?.usuario.email.split("@")[0] || "Tú";

  const [config, setConfig] = useState<{ webhook: string; v3: boolean } | null>(null);
  const [errorConfig, setErrorConfig] = useState<string | null>(null);
  const [modo, setModo] = useState<ModoAgente>({ modo: "consultor" });
  const [cambiandoModo, setCambiandoModo] = useState(false);
  const [usarV3, setUsarV3] = useState(false);
  const [lista, setLista] = useState<Chat[] | null>(null);
  const [activo, setActivo] = useState<string | null>(null);
  const [mensajes, setMensajes] = useState<Record<string, MensajeUI[] | undefined>>({});
  const [esperando, setEsperando] = useState<Record<string, Espera | undefined>>({});
  const [pendientes, setPendientes] = useState<Record<string, Pendiente | undefined>>({});
  const [respondiendo, setRespondiendo] = useState<Record<string, { id: string; frase: string } | undefined>>({});
  const [novedad, setNovedad] = useState<Set<string>>(new Set());
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState("");
  // En el celular la lista de chats tapa la conversación: arranca cerrada y se cierra al elegir uno
  const [plegada, setPlegada] = useState(() => typeof window !== "undefined" && matchMedia(CELULAR).matches);
  const [minutos, setMinutos] = useState<number | null>(null);
  const [cambioHecho, setCambioHecho] = useState(false);
  const vuelos = useRef(new Map<string, Vuelo>());
  const activoRef = useRef<string | null>(null);
  const conversacion = useRef<HTMLDivElement>(null);
  const caja = useRef<HTMLTextAreaElement>(null);
  activoRef.current = activo;

  const conV3 = !!config?.v3 && usarV3;
  const chatActivo = lista?.find((c) => c.id === activo) ?? null;
  const soloLectura = esNotificaciones(chatActivo);
  const msgs = (activo && mensajes[activo]) || [];
  const espera = activo ? esperando[activo] : undefined;

  /* ── Cargar: configuración, modo y chats ── */
  useEffect(() => {
    try {
      setUsarV3(localStorage.getItem(CLAVE_V3) === "1");
    } catch {
      /* sin almacenamiento */
    }
    agente
      .configuracion()
      .then((c) => {
        setConfig({ webhook: c.webhookUrl ?? "", v3: !!c.v3 });
        if (!c.webhookUrl && !c.v3) setErrorConfig("El agente no está configurado en el backend. Avisa a quien lo administre.");
      })
      .catch((e: Error) => setErrorConfig(`No se pudo leer la configuración del agente: ${e.message}`));
    agente.modo().then(setModo).catch(() => setModo({ modo: "consultor" }));
    apiChats
      .listar()
      .then((l) => {
        setLista(l);
        const primero = l.find((c) => !esNotificaciones(c)) ?? l[0];
        if (primero) abrir(primero.id);
      })
      .catch((e: Error) => {
        setLista([]);
        notificar("No se pudieron cargar las conversaciones", e.message, "mal");
      });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // El permiso de editor caduca en el backend: aquí se cuenta y se refleja
  useEffect(() => {
    if (modo.modo !== "editor" || !modo.expiraEn) {
      setMinutos(null);
      return;
    }
    const contar = () => {
      const m = Math.ceil((new Date(modo.expiraEn!).getTime() - Date.now()) / 60000);
      if (m <= 0) {
        setModo({ modo: "consultor" });
        notificar("El modo editor caducó", "Silvana vuelve a solo consultar.", "alerta");
      } else setMinutos(m);
    };
    contar();
    const t = setInterval(contar, 30_000);
    return () => clearInterval(t);
  }, [modo, notificar]);

  // Abajo del todo al llegar algo nuevo: de golpe al abrir un chat (o al cargarse), suave dentro de él
  const ultimoContexto = useRef("");
  const hayEspera = !!espera;
  const contexto = `${activo}:${activo && mensajes[activo] ? "listo" : "cargando"}`;
  useLayoutEffect(() => {
    const c = conversacion.current;
    if (!c) return;
    const mismo = ultimoContexto.current === contexto;
    ultimoContexto.current = contexto;
    bajar(c, mismo);
  }, [msgs.length, hayEspera, contexto]);

  // Mientras la tarjeta de progreso crece (etapas, pasos), se la sigue si ya se estaba abajo
  const crecer = espera ? `${espera.etapa ?? ""}${espera.pasos?.length ?? 0}${espera.reintento ?? 0}` : "";
  useEffect(() => {
    const c = conversacion.current;
    if (!c || !crecer) return;
    if (c.scrollHeight - c.scrollTop - c.clientHeight < 260) bajar(c, true);
  }, [crecer]);

  // «Notificaciones» se lee: se vuelve a mirar cada 15 s mientras está abierto
  useEffect(() => {
    if (!soloLectura || !activo) return;
    const t = setInterval(() => cargarMensajes(activo), 15_000);
    return () => clearInterval(t);
  }, [soloLectura, activo]); // eslint-disable-line react-hooks/exhaustive-deps

  const ponerMensajes = useCallback((chatId: string, fn: (l: MensajeUI[]) => MensajeUI[]) => setMensajes((m) => ({ ...m, [chatId]: fn(m[chatId] ?? []) })), []);
  /** Un mensaje recién hecho entra con animación; pasado el momento deja de ser «nuevo» (al volver al chat no se repite) */
  const agregar = useCallback(
    (chatId: string, fn: (l: MensajeUI[]) => MensajeUI[], m: MensajeUI) => {
      ponerMensajes(chatId, (l) => [...fn(l), { ...m, nuevo: true }]);
      setTimeout(() => ponerMensajes(chatId, (l) => l.map((x) => (x.clave === m.clave ? { ...x, nuevo: false } : x))), 4000);
    },
    [ponerMensajes],
  );

  async function cargarMensajes(id: string) {
    const lista2 = await apiChats.mensajes(id);
    const ui = lista2.map(aUI);
    // Una respuesta que falló (token, modo consultor, modelo saturado) vuelve con su «Reintentar»
    const ultima = ui.at(-1);
    const pregunta = ui.at(-2);
    if (ultima?.rol === "agente" && pregunta?.rol === "usuario" && motivoPorTexto(ultima.texto))
      ultima.reintentar = { pregunta: pregunta.texto, mensajeId: ultima.id ?? null, responde: pregunta.meta?.responde_a ? { id: pregunta.meta.responde_a, frase: pregunta.meta.cita ?? "" } : null };
    setMensajes((m) => ({ ...m, [id]: ui }));
  }

  async function abrir(id: string) {
    if (matchMedia(CELULAR).matches) setPlegada(true);
    setActivo(id);
    setNovedad((n) => {
      const x = new Set(n);
      x.delete(id);
      return x;
    });
    if (mensajes[id] && esperando[id]) return;
    setMensajes((m) => ({ ...m, [id]: m[id] }));
    try {
      await cargarMensajes(id);
    } catch (e) {
      notificar("No se pudo abrir la conversación", (e as Error).message, "mal");
    }
  }

  async function nuevo() {
    try {
      const c = await apiChats.crear();
      setLista((l) => [c, ...(l ?? [])]);
      setMensajes((m) => ({ ...m, [c.id]: [] }));
      setActivo(c.id);
      setTimeout(() => caja.current?.focus(), 50);
      return c.id;
    } catch (e) {
      notificar("No se pudo crear la conversación", (e as Error).message, "mal");
      return null;
    }
  }

  async function eliminar(c: Chat) {
    if (!(await preguntar("Eliminar la conversación", [`«${c.titulo}»`, "No se puede deshacer."], { si: "Eliminar", peligro: true }))) return;
    try {
      await apiChats.borrar(c.id);
      const resto = (lista ?? []).filter((x) => x.id !== c.id);
      setLista(resto);
      if (activo === c.id) {
        setActivo(null);
        const otro = resto.find((x) => !esNotificaciones(x));
        if (otro) abrir(otro.id);
      }
    } catch (e) {
      notificar("No se pudo eliminar", (e as Error).message, "mal");
    }
  }

  /** Guarda un turno. Un fallo aquí no corta la conversación: la respuesta ya se vio */
  async function guardar(chatId: string, rol: "usuario" | "agente", t: string, datos: Record<string, unknown> | null = null) {
    try {
      const g = await apiChats.guardarMensaje(chatId, { rol, texto: t, ...(datos ? { datos } : {}) });
      setLista((l) =>
        (l ?? [])
          .map((c) => (c.id === chatId ? { ...c, actualizado_en: new Date().toISOString(), titulo: rol === "usuario" && c.titulo === "Nueva conversación" ? separarMeta(t).texto.trim().slice(0, 60) : c.titulo } : c))
          .sort((a, b) => b.actualizado_en.localeCompare(a.actualizado_en)),
      );
      return g;
    } catch {
      return null;
    }
  }

  /** Pregunta y espera, con reintentos silenciosos si el modelo no contestó bien. Pinta el resultado */
  async function conversar(chatId: string, t: string, anterior: { clave: string; mensajeId: string | null } | null, aPregunta: (Pendiente & { datos: Record<string, unknown> }) | null, responde: { id: string; frase: string } | null) {
    const confirma = aPregunta?.tipo === "confirmar" && !/no|cancel/i.test(String(aPregunta.datos.confirmar ?? ""));
    setEsperando((e) => ({ ...e, [chatId]: { texto: confirma ? "Aplicando el cambio…" : aPregunta ? "Retomando con tu respuesta…" : "Leyendo tu mensaje…", desde: Date.now(), cambio: confirma } }));
    setPendientes((p) => ({ ...p, [chatId]: undefined }));
    const inicio = Date.now();
    let resultado: Respuesta | null = null;
    let fallo: ErrorAgente | null = null;
    let vuelo!: Vuelo;
    const v3 = conV3 && (!aPregunta || !!aPregunta.turnoV3);

    for (let intento = 0; ; intento++) {
      vuelo = { corte: new AbortController(), peticion: aPregunta?.peticion ?? nuevaPeticion(), detenida: false };
      vuelos.current.set(chatId, vuelo);
      try {
        const op = { webhook: config?.webhook ?? "", chatId, texto: t, vuelo, modo: modo.modo, aPregunta, responde, onProgreso: (x: Progreso) => setEsperando((e) => ({ ...e, [chatId]: { ...(e[chatId] ?? { desde: inicio }), ...x } })) };
        resultado = v3 ? await llamarV3(op) : await llamarV2(op);
        fallo = null;
      } catch (e) {
        resultado = null;
        fallo = e instanceof ErrorAgente ? e : new ErrorAgente((e as Error).message, "fallo");
      }
      if (vuelo.detenida) break;
      const motivo = resultado ? resultado.motivo : fallo!.motivo;
      const seguro = resultado ? resultado.seguro : !(modo.modo === "editor" && pareceCambio(t));
      if (motivo && MOTIVOS_SILENCIOSOS.has(motivo) && seguro && !aPregunta && intento < 3) {
        setEsperando((e) => ({ ...e, [chatId]: { desde: e[chatId]?.desde ?? inicio, texto: FRASES_REINTENTO[intento], reintento: intento + 1 } }));
        await new Promise((ok) => setTimeout(ok, 1200 * (intento + 1)));
        if (vuelo.detenida) break;
        continue;
      }
      break;
    }
    vuelos.current.delete(chatId);
    setEsperando((e) => ({ ...e, [chatId]: undefined }));
    if (chatId !== activoRef.current) setNovedad((n) => new Set(n).add(chatId));

    if (vuelo.detenida) {
      agregar(chatId, (l) => l.filter((m) => m.clave !== anterior?.clave), { clave: claveNueva(), rol: "agente", texto: "Detuviste la respuesta.", meta: null, datos: null, cuando: new Date(), error: true, reintentar: { pregunta: t, mensajeId: null, responde } });
      return;
    }
    if (resultado) {
      const meta = resultado.meta ? { ...resultado.meta, tarda: Date.now() - inicio } : null;
      if (esCambioAplicado(resultado.datos, resultado.texto)) {
        setCambioHecho(true);
        setTimeout(() => setCambioHecho(false), 3200);
      }
      const guardado = conMeta(resultado.texto, meta);
      let id: string | undefined = anterior?.mensajeId ?? undefined;
      if (anterior?.mensajeId) apiChats.reemplazarMensaje(chatId, anterior.mensajeId, { texto: guardado, ...(resultado.datos ? { datos: resultado.datos } : {}) }).catch(() => null);
      else id = (await guardar(chatId, "agente", guardado, resultado.datos))?.id;
      const nuevoMsg: MensajeUI = {
        clave: id ?? claveNueva(),
        id,
        rol: "agente",
        texto: resultado.texto,
        meta,
        datos: resultado.datos,
        cuando: new Date(),
        reintentar: resultado.motivo ? { pregunta: t, mensajeId: id ?? null, responde } : null,
        pendiente: resultado.pendiente,
      };
      agregar(chatId, (l) => l.filter((m) => m.clave !== anterior?.clave), nuevoMsg);
      if (resultado.pendiente) setPendientes((p) => ({ ...p, [chatId]: resultado!.pendiente! }));
      return;
    }
    // Un fallo del panel o de la red: se enseña, sin guardarlo, con su «Reintentar»
    agregar(chatId, (l) => l.filter((m) => m.clave !== anterior?.clave || !anterior?.mensajeId), { clave: claveNueva(), rol: "agente", texto: fallo!.message, meta: null, datos: null, cuando: new Date(), error: true, reintentar: { pregunta: t, mensajeId: anterior?.mensajeId ?? null, responde } });
  }

  async function enviar() {
    const t = texto.trim();
    if (!t || soloLectura) return;
    if (activo && esperando[activo]) return notificar("Silvana está respondiendo", "Espera a que termine o pulsa «Detener».", "primario");
    if (!config?.webhook && !conV3) return notificar("El agente no está configurado", "Falta la dirección del webhook en el backend.", "mal");
    const chatId = activo ?? (await nuevo());
    if (!chatId) return;
    const responde = respondiendo[chatId] ?? null;
    setRespondiendo((r) => ({ ...r, [chatId]: undefined }));
    // Si Silvana espera una respuesta en este chat, lo escrito es esa respuesta
    const pend = responde ? null : (pendientes[chatId] ?? null);
    const meta = responde ? { pais: null, avisos: [], pasos: [], cita: responde.frase, responde_a: responde.id } : null;
    agregar(chatId, (l) => l.map((m) => ({ ...m, reintentar: null, pendiente: null })), { clave: claveNueva(), rol: "usuario", texto: t, meta, datos: null, cuando: new Date() });
    setTexto("");
    guardar(chatId, "usuario", conMeta(t, meta));
    await conversar(chatId, t, null, pend ? { ...pend, datos: { texto: t } } : null, responde);
  }

  async function contestar(chatId: string, datos: Record<string, unknown>, loQueSeVe: string) {
    const p = pendientes[chatId];
    if (!p || esperando[chatId]) return;
    agregar(chatId, (l) => l.map((m) => ({ ...m, pendiente: null })), { clave: claveNueva(), rol: "usuario", texto: loQueSeVe, meta: null, datos: null, cuando: new Date() });
    guardar(chatId, "usuario", loQueSeVe);
    await conversar(chatId, loQueSeVe, null, { ...p, datos }, null);
  }

  function detener(chatId: string) {
    const v = vuelos.current.get(chatId);
    if (!v || v.detenida) return;
    v.detenida = true;
    v.corte.abort();
    agente.interrumpir(v.peticion).catch(() => null);
  }

  async function alternarModo() {
    const quiereEditar = modo.modo !== "editor";
    if (
      quiereEditar &&
      !(await preguntar(
        "Permitir que Silvana edite",
        ["Vas a permitir que Silvana modifique capacidades de picking, despacho, recepción y transferencia.", "Te pedirá confirmación antes de cada cambio, y el permiso se apaga solo a la media hora."],
        { si: "Permitir", peligro: true },
      ))
    )
      return;
    setCambiandoModo(true);
    try {
      const e = await agente.cambiarModo(quiereEditar ? "editor" : "consultor");
      setModo(e);
      notificar(quiereEditar ? `Modo editor activo durante ${e.minutosRestantes ?? 30} minutos` : "Modo consultor", quiereEditar ? "Silvana te pedirá confirmación antes de cada cambio." : "Silvana vuelve a solo consultar.", quiereEditar ? "alerta" : "bien");
    } catch (e) {
      notificar("No se pudo cambiar el modo", (e as Error).message, "mal");
    } finally {
      setCambiandoModo(false);
    }
  }

  // La caja crece con lo escrito (hasta un tope)
  useLayoutEffect(() => {
    const c = caja.current;
    if (!c) return;
    c.style.height = "auto";
    c.style.height = `${Math.min(c.scrollHeight, 180)}px`;
  }, [texto]);

  const sugerirEditor = modo.modo !== "editor" && pareceCambio(texto);
  const resp = activo ? respondiendo[activo] : undefined;
  const editor = modo.modo === "editor";
  const aplicando = Object.values(esperando).some((e) => e?.cambio || e?.etapa === "aplicar");
  const lapiz: EstadoLapiz | null = cambioHecho ? "hecho" : aplicando ? "escribiendo" : editor ? "quieto" : null;
  const aplicandoAqui = !!espera && (espera.cambio || espera.etapa === "aplicar");

  return (
    <div className={`silvana${editor ? " silvana-en-editor" : ""}${plegada ? " plegada" : ""}`}>
      <div className="silvana-barra">
        <div className="silvana-titulo">
          <MarcaSilvana lapiz={lapiz} />
          <div>
            <h1>Silvana</h1>
            <p>Consulta y, con permiso, cambia capacidades con tu propia sesión: solo ve lo que tú puedes ver.</p>
          </div>
        </div>
        <span className="espacio" />
        {config?.v3 && (
          <label className="silvana-interruptor" title="Usar la v3 de Silvana (en pruebas)">
            <span>
              v3 <b className="solo-ancho">{conV3 ? "encendida" : "apagada"}</b>
            </span>
            <Interruptor
              activo={conV3}
              etiqueta="Usar la v3 de Silvana"
              onCambio={(x) => {
                setUsarV3(x);
                try {
                  localStorage.setItem(CLAVE_V3, x ? "1" : "0");
                } catch {
                  /* sin almacenamiento */
                }
              }}
            />
          </label>
        )}
        <label className={`silvana-modo${editor ? " modo-editor" : ""}`} title={editor ? "Volver a solo consultar" : "Permitir que Silvana edite"}>
          <span className="silvana-modo-icono">
            <Icono nombre={editor ? "lapiz" : "candado"} />
          </span>
          <span className="silvana-modo-texto">
            <b>{editor ? "Modo editor" : "Modo consultor"}</b>
            <small>{editor ? (minutos !== null ? `Se apaga en ${minutos} min` : "Activo") : "Solo consulta"}</small>
          </span>
          <Interruptor activo={editor} etiqueta="Permitir que Silvana edite" onCambio={() => !cambiandoModo && alternarModo()} />
          {editor && minutos !== null && <i className="silvana-modo-resto" style={{ width: `${Math.min(100, (minutos / MINUTOS_EDITOR) * 100)}%` }} />}
        </label>
        <button className="btn primario" onClick={nuevo} aria-label="Chat nuevo">
          <Icono nombre="chat" />
          <span className="solo-ancho">Chat nuevo</span>
        </button>
      </div>

      {errorConfig && (
        <div className="aviso-linea error" role="alert">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{errorConfig}</span>
        </div>
      )}

      <div className="silvana-zona bloque">
        <aside className="silvana-lista" aria-label="Conversaciones">
          <div className="silvana-lista-cab">
            <b>Conversaciones</b>
            <button className="btn icono fantasma chico" aria-label="Ocultar la lista de chats" title="Ocultar la lista" onClick={() => setPlegada(true)}>
              <Icono nombre="izquierda" />
            </button>
          </div>
          <label className="silvana-filtro">
            <Icono nombre="buscar" />
            <input value={filtro} onChange={(e) => setFiltro(e.target.value)} placeholder="Buscar conversación" aria-label="Buscar conversación" />
            {filtro && (
              <button className="btn icono fantasma chico" aria-label="Limpiar la búsqueda" onClick={() => setFiltro("")}>
                <Icono nombre="cerrar" />
              </button>
            )}
          </label>
          <div className="silvana-chats">
            {lista === null &&
              Array.from({ length: 6 }, (_, k) => (
                <div key={k} className="esqueleto" style={{ height: 40, margin: "4px 6px" }} />
              ))}
            {lista?.length === 0 && <p className="silvana-lista-vacia">Todavía no hay conversaciones.</p>}
            {lista && lista.length > 0 && <ListaChats lista={lista} filtro={filtro} activo={activo} esperando={esperando} novedad={novedad} onAbrir={abrir} onEliminar={eliminar} />}
          </div>
        </aside>

        <section className="silvana-chat-zona">
          <header className="silvana-chat-cab">
            {plegada && (
              <button className="btn icono secundario chico" aria-label="Mostrar la lista de chats" title="Mostrar la lista" onClick={() => setPlegada(false)}>
                <Icono nombre="derecha" />
              </button>
            )}
            <div className="silvana-chat-titulo">
              <b>{chatActivo ? (soloLectura ? "Notificaciones" : chatActivo.titulo) : "Silvana"}</b>
              <small>
                {chatActivo ? `${msgs.length} ${msgs.length === 1 ? "mensaje" : "mensajes"} · actualizado ${horaCorta(chatActivo.actualizado_en)}` : "Elige una conversación o empieza una nueva"}
              </small>
            </div>
            {espera && (
              <span className={`silvana-estado ${aplicandoAqui ? "estado-aplicando" : "estado-trabajando"}`}>
                {aplicandoAqui ? <Icono nombre="lapiz" /> : <i />}
                {aplicandoAqui ? "Aplicando cambios" : "Trabajando"}
              </span>
            )}
          </header>
          <div className="silvana-conversacion" ref={conversacion}>
            <div className="silvana-hilo">
              {!activo && lista && (
                <div className="silvana-vacio">
                  <MarcaSilvana tam="grande" />
                  <h2>¿En qué te ayudo?</h2>
                  <p>Pregúntale por la capacidad de una agenda, el reporte de CDs o la fecha de entrega de una zona. Con el modo editor, también puede cambiarla.</p>
                </div>
              )}
              {activo && !mensajes[activo] && (
                <div className="silvana-cargando">
                  {Array.from({ length: 3 }, (_, k) => (
                    <div key={k} className="esqueleto" style={{ height: k % 2 ? 44 : 92, width: k % 2 ? "45%" : "78%", marginLeft: k % 2 ? "auto" : 0, borderRadius: 12 }} />
                  ))}
                </div>
              )}
              {activo && soloLectura && mensajes[activo]?.length === 0 && (
                <div className="silvana-vacio">
                  <p>Aquí Silvana te contará lo que hagan tus rutinas: el resultado de cada paso y, si algo falla, el detalle del error.</p>
                </div>
              )}
              {activo && mensajes[activo]?.length === 0 && !soloLectura && !espera && (
                <div className="silvana-vacio">
                  <MarcaSilvana tam="grande" />
                  <h2>¿En qué te ayudo?</h2>
                  <p>Consulta capacidades, agendas y reportes. Elige un ejemplo o escribe abajo.</p>
                  <div className="silvana-sugerencias">
                    {SUGERENCIAS.map((x) => (
                      <button
                        key={x}
                        className="silvana-sugerida"
                        onClick={() => {
                          setTexto(x);
                          caja.current?.focus();
                        }}
                      >
                        <Icono nombre="chat" />
                        {x}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {msgs.map((m) => (
                <Mensaje
                  key={m.clave}
                  m={m}
                  usuario={nombreUsuario}
                  bloqueado={!!espera}
                  onReintentar={m.reintentar && activo ? () => conversar(activo, m.reintentar!.pregunta, { clave: m.clave, mensajeId: m.reintentar!.mensajeId }, null, m.reintentar!.responde) : undefined}
                  onResponder={m.meta?.mensaje_id && activo && !soloLectura ? () => (setRespondiendo((r) => ({ ...r, [activo]: { id: m.meta!.mensaje_id!, frase: m.meta!.frase ?? m.texto.slice(0, 140) } })), caja.current?.focus()) : undefined}
                  onContestar={activo && m.pendiente ? (d, v) => contestar(activo, d, v) : undefined}
                />
              ))}
              {espera && <ProgresoSilvana e={espera} aplicando={aplicandoAqui} />}
            </div>
          </div>

          {soloLectura ? (
            <div className="silvana-solo-lectura">
              <b>Solo lectura.</b> Aquí Silvana cuenta lo que hicieron tus rutinas. Para preguntarle algo, abre otro chat.
            </div>
          ) : (
            <div className="silvana-entrada">
              {resp && (
                <div className="silvana-respondiendo">
                  <Icono nombre="revertir" />
                  <span>
                    Respondiendo a: <i>{resp.frase}</i>
                  </span>
                  <button className="btn icono fantasma chico" aria-label="No responder a ese mensaje" onClick={() => activo && setRespondiendo((r) => ({ ...r, [activo]: undefined }))}>
                    <Icono nombre="cerrar" />
                  </button>
                </div>
              )}
              {sugerirEditor && (
                <div className="silvana-sugerencia" role="status">
                  <span>
                    Esto parece un <b>cambio</b> y Silvana está en modo consultor: solo podrá consultar.
                  </span>
                  <button className="btn secundario chico" onClick={alternarModo}>
                    Activar modo editor
                  </button>
                </div>
              )}
              <div className="silvana-caja">
                <textarea
                  ref={caja}
                  rows={1}
                  value={texto}
                  placeholder={activo && pendientes[activo] ? "Contesta a Silvana o elige una opción…" : "Escribe tu pregunta…"}
                  onChange={(e) => setTexto(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.ctrlKey && !e.altKey) {
                      e.preventDefault();
                      enviar();
                    }
                  }}
                  aria-label="Mensaje para Silvana"
                />
                {espera && activo ? (
                  <button className="btn secundario silvana-enviar detener" onClick={() => detener(activo)} title="Detener la respuesta">
                    <span className="silvana-cuadro" aria-hidden="true" />
                    Detener
                  </button>
                ) : (
                  <button className="btn primario silvana-enviar" disabled={!texto.trim()} onClick={enviar} title="Enviar (Enter)">
                    <svg className="i" viewBox="0 0 20 20" aria-hidden="true">
                      <path d="M3 10 17 3.5 10.5 17.5 9 11.5z" />
                      <path d="M9 11.5 17 3.5" />
                    </svg>
                    Enviar
                  </button>
                )}
              </div>
              <p className="silvana-pista">Enter envía · Mayús + Enter salta de línea · Antes de cambiar algo, Silvana te pide confirmación</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/** La lista de chats: «Notificaciones» arriba y el resto por fecha, con su búsqueda */
function ListaChats({
  lista,
  filtro,
  activo,
  esperando,
  novedad,
  onAbrir,
  onEliminar,
}: {
  lista: Chat[];
  filtro: string;
  activo: string | null;
  esperando: Record<string, Espera | undefined>;
  novedad: Set<string>;
  onAbrir: (id: string) => void;
  onEliminar: (c: Chat) => void;
}) {
  const f = filtro.trim().toLowerCase();
  const visibles = lista.filter((c) => !f || (esNotificaciones(c) ? "notificaciones" : c.titulo).toLowerCase().includes(f));
  if (!visibles.length) return <p className="silvana-lista-vacia">Ninguna conversación coincide.</p>;
  const grupos = new Map<string, Chat[]>();
  for (const c of visibles) {
    const g = esNotificaciones(c) ? "Avisos" : grupoDe(c.actualizado_en);
    grupos.set(g, [...(grupos.get(g) ?? []), c]);
  }
  const orden = ["Avisos", "Hoy", "Ayer", "Esta semana", "Anteriores"].filter((g) => grupos.has(g));
  return (
    <>
      {orden.map((g) => (
        <div key={g} className="silvana-grupo">
          <span className="silvana-grupo-titulo">{g}</span>
          {grupos.get(g)!.map((c) => (
            <div key={c.id} role="button" tabIndex={0} className="silvana-chat" aria-current={c.id === activo ? "true" : undefined} onClick={() => onAbrir(c.id)} onKeyDown={(e) => e.key === "Enter" && onAbrir(c.id)}>
              {esNotificaciones(c) ? <Icono nombre="campana" /> : esperando[c.id] ? <span className="giro-chico" /> : <Icono nombre="chat" />}
              <span className="silvana-chat-texto">
                <b>{esNotificaciones(c) ? "Notificaciones" : c.titulo}</b>
                <small>{esperando[c.id] ? "Silvana está respondiendo…" : horaCorta(c.actualizado_en)}</small>
              </span>
              {novedad.has(c.id) && <span className="silvana-novedad" title="Respuesta nueva" />}
              {!esNotificaciones(c) && (
                <button
                  className="btn icono fantasma chico silvana-borrar"
                  aria-label="Eliminar esta conversación"
                  onClick={(e) => {
                    e.stopPropagation();
                    onEliminar(c);
                  }}
                >
                  <Icono nombre="quitar" />
                </button>
              )}
            </div>
          ))}
        </div>
      ))}
    </>
  );
}
