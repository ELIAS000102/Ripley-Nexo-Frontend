"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { Interruptor, Segmento } from "@/componentes/controles";
import { Icono, type NombreIcono } from "@/componentes/icono";
import { Marca } from "@/componentes/marca";
import { useNotificar } from "@/componentes/notas";
import { usePreguntar } from "@/componentes/preguntar";
import { NOMBRE_PAIS } from "@/hooks/use-pais";
import { usePreferencias, type PreferenciaTema, type Tamano } from "@/hooks/use-tema";
import type { PreferenciaEfectos } from "@/lib/efectos";
import { APARIENCIAS, esDesarrollador, NOMBRE_APARIENCIA, recibirApariencia, useAparienciaActual, useEleccionApariencia, type EleccionApariencia } from "@/lib/apariencia";
import { elegirNavidad, useNavidad } from "@/lib/navidad";
import { anioCelebrado, celebrar, elegirAnioNuevo, useAnioNuevo } from "@/lib/anio-nuevo";
import { apariencia as apiApariencia, auth, perfil as apiPerfil, tokenRipley, type EstadoTokenRipley, type Perfil } from "@/lib/api/rutas";
import { guardarSesion, leerSesion, olvidarSesion, type Pais } from "@/lib/api/sesion";
import { escala } from "@/lib/escala";
import { fechaHora } from "@/lib/formato";
import { useAlCambiar } from "@/hooks/use-al-cambiar";
import { fechaNovedad, NOVEDADES, VERSION } from "@/lib/novedades";
import { avisoSistema, pedirPermiso, SONIDOS, sonar, usePermisoSistema, usePreferenciasAvisos, type IdSonido, type PermisoSistema, type PreferenciasAvisos, type Volumen } from "@/lib/avisos-monitoreo";
import type { NivelMonitorG12 } from "@/lib/api/rutas";

/*
 * Ajustes, con la forma de siempre de una página de configuración: un índice
 * a la izquierda y, a la derecha, secciones hechas de filas (qué es y para qué,
 * a la izquierda; el control, a la derecha). No depende del país.
 * - Perfil: nombre, apellido y tienda se editan; el correo y el rol, no.
 * - Apariencia: tema y tamaño del panel, en este navegador.
 * - Apariencia para todos: la normal o una de temporada, para todo el equipo.
 *   Solo la ve un desarrollador, y el backend lo comprueba al guardar.
 * - Avisos del monitoreo: cómo avisa Nexo de una alerta de capacidad del G12
 *   cuando no estás en el G12 (avisos de Windows, sonido, recordatorio).
 * - Credenciales: el token de Ripley por país. Se guarda cifrado y nunca vuelve.
 * - Sesión: con quién estás conectado y cerrar sesión.
 * - Acerca de Nexo: la versión del panel, que sube con cada mejora publicada
 *   (sale de las novedades, src/lib/novedades.ts).
 */

const PAISES: Pais[] = ["PE", "CL"];
const HORA = 3_600_000;
const SECCIONES: { id: string; titulo: string; icono: NombreIcono; soloDesarrollador?: boolean }[] = [
  { id: "perfil", titulo: "Perfil", icono: "grupo" },
  { id: "apariencia", titulo: "Apariencia", icono: "sol" },
  { id: "apariencia-nexo", titulo: "Apariencia para todos", icono: "ojo", soloDesarrollador: true },
  { id: "avisos", titulo: "Avisos del monitoreo", icono: "campana" },
  { id: "credenciales", titulo: "Credenciales de Ripley", icono: "candado" },
  { id: "sesion", titulo: "Sesión", icono: "salir" },
  { id: "acerca", titulo: "Acerca de Nexo", icono: "info" },
];

const fecha = (iso: string) => new Date(iso).toLocaleDateString("es-PE", { day: "2-digit", month: "short", year: "numeric" });
const iniciales = (p: Pick<Perfil, "nombre" | "apellido" | "email">) =>
  ((p.nombre?.[0] ?? "") + (p.apellido?.[0] ?? "")).toUpperCase() || p.email.slice(0, 2).toUpperCase();

export function PaginaAjustes() {
  const perfil = useQuery({ queryKey: ["perfil"], queryFn: apiPerfil.leer });
  const desarrollador = esDesarrollador(perfil.data?.rol);
  return (
    <>
      <div className="cabecera">
        <div>
          <h1>Ajustes</h1>
          <p>Tu cuenta, cómo se ve el panel y tus credenciales de Ripley.</p>
        </div>
      </div>
      <div className="aj">
        <Indice desarrollador={desarrollador} />
        <div className="aj-secciones">
          <SeccionPerfil consulta={perfil} />
          <SeccionApariencia />
          {desarrollador && <SeccionAparienciaNexo />}
          <SeccionAvisos />
          <SeccionCredenciales />
          <SeccionSesion perfil={perfil.data} />
          <SeccionAcerca />
        </div>
      </div>
    </>
  );
}

/** El índice: lleva a cada sección y marca la que se está viendo */
function Indice({ desarrollador }: { desarrollador: boolean }) {
  const [actual, setActual] = useState("perfil");
  useEffect(() => {
    const obs = new IntersectionObserver(
      (entradas) => {
        const vista = entradas.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (vista) setActual(vista.target.id);
      },
      { rootMargin: "-90px 0px -55% 0px" },
    );
    SECCIONES.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) obs.observe(el);
    });
    return () => obs.disconnect();
  }, [desarrollador]);
  return (
    <nav className="aj-indice" aria-label="Secciones de ajustes">
      {SECCIONES.filter((s) => desarrollador || !s.soloDesarrollador).map((s) => (
        <a
          key={s.id}
          href={`#${s.id}`}
          aria-current={actual === s.id ? "true" : undefined}
          onClick={(e) => {
            e.preventDefault();
            setActual(s.id);
            document.getElementById(s.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
        >
          <Icono nombre={s.icono} />
          {s.titulo}
        </a>
      ))}
    </nav>
  );
}

/** Una sección: su cabecera y sus filas */
function Seccion({ id, titulo, texto, children, pie }: { id: string; titulo: string; texto: string; children: ReactNode; pie?: ReactNode }) {
  return (
    <section id={id} className="bloque aj-seccion" aria-labelledby={`${id}-t`}>
      <header className="aj-seccion-cab">
        <h2 id={`${id}-t`}>{titulo}</h2>
        <p>{texto}</p>
      </header>
      {children}
      {pie}
    </section>
  );
}

/** Una fila: qué es a la izquierda, el control a la derecha (en el celular, uno sobre otro) */
function Fila({ titulo, texto, children, para }: { titulo: ReactNode; texto?: ReactNode; children: ReactNode; para?: string }) {
  return (
    <div className="aj-fila">
      <div className="aj-fila-que">
        {para ? <label htmlFor={para}>{titulo}</label> : <b>{titulo}</b>}
        {texto && <p>{texto}</p>}
      </div>
      <div className="aj-fila-control">{children}</div>
    </div>
  );
}

/* ───────── Perfil ───────── */

function SeccionPerfil({ consulta }: { consulta: UseQueryResult<Perfil> }) {
  const notificar = useNotificar();
  const cliente = useQueryClient();
  const p = consulta.data;
  const [form, setForm] = useState({ nombre: "", apellido: "", tienda: "" });
  const [guardando, setGuardando] = useState(false);

  // El formulario toma el perfil al llegar (o al guardarse); al volver a Ajustes desde otro apartado, lo escrito se queda
  useAlCambiar(
    [p],
    () => {
      if (p) setForm({ nombre: p.nombre ?? "", apellido: p.apellido ?? "", tienda: p.tienda ?? "" });
    },
    { alMontar: true },
  );

  const original = { nombre: p?.nombre ?? "", apellido: p?.apellido ?? "", tienda: p?.tienda ?? "" };
  const cambios = (Object.keys(form) as (keyof typeof form)[]).filter((k) => form[k].trim() !== original[k]);
  const invalido = (["nombre", "apellido"] as const).find((k) => cambios.includes(k) && form[k].trim().length < 2);

  async function guardar(e: FormEvent) {
    e.preventDefault();
    if (!cambios.length || invalido) return;
    setGuardando(true);
    try {
      const nuevo = await apiPerfil.guardar(Object.fromEntries(cambios.map((k) => [k, form[k].trim()])));
      cliente.setQueryData(["perfil"], nuevo);
      // El nombre del menú y del chat sale de la sesión guardada: se pone al día
      const s = leerSesion();
      if (s) guardarSesion({ ...s, usuario: { ...s.usuario, nombre: nuevo.nombre, apellido: nuevo.apellido, tienda: nuevo.tienda } });
      notificar("Perfil guardado", undefined, "bien");
    } catch (err) {
      notificar("No se pudo guardar el perfil", (err as Error).message, "mal");
    } finally {
      setGuardando(false);
    }
  }

  const campo = (k: keyof typeof form, etiqueta: string, auto: string, ejemplo?: string) => (
    <div className={`control${cambios.includes(k) ? " cambiado" : ""}`}>
      <input id={`aj-${k}`} aria-label={etiqueta} autoComplete={auto} maxLength={60} value={form[k]} onChange={(e) => setForm({ ...form, [k]: e.target.value })} placeholder={ejemplo ?? etiqueta} />
    </div>
  );

  return (
    <form onSubmit={guardar}>
      <Seccion
        id="perfil"
        titulo="Perfil"
        texto="Cómo te ven en el panel y en el historial de cambios."
        pie={
          <footer className={`aj-seccion-pie${cambios.length ? " con-cambios" : ""}`}>
            <span>{invalido ? `El ${invalido} necesita al menos 2 letras.` : cambios.length ? "Tienes cambios sin guardar." : p?.actualizadoEn ? `Actualizado el ${fecha(p.actualizadoEn)}.` : ""}</span>
            {cambios.length > 0 && (
              <button type="button" className="btn fantasma" onClick={() => setForm(original)} disabled={guardando}>
                Descartar
              </button>
            )}
            <button className="btn primario" disabled={!cambios.length || !!invalido || guardando}>
              {guardando ? "Guardando…" : "Guardar cambios"}
            </button>
          </footer>
        }
      >
        {consulta.isLoading ? (
          <div className="aj-fila">
            <div className="esqueleto" style={{ height: 56, gridColumn: "1 / -1" }} />
          </div>
        ) : consulta.error || !p ? (
          <div className="aviso-linea error" role="alert" style={{ margin: 16 }}>
            <Icono nombre="info" estilo={{ width: 16 }} />
            <span>No se pudo leer tu perfil: {(consulta.error as Error)?.message}</span>
          </div>
        ) : (
          <>
            <div className="aj-identidad">
              <span className="aj-avatar">{iniciales(p)}</span>
              <div>
                <b>{[p.nombre, p.apellido].filter(Boolean).join(" ") || p.email}</b>
                <small>{p.email}</small>
              </div>
              <div className="aj-identidad-chips">
                {p.rol && <span className="etiqueta primaria">{p.rol}</span>}
                {p.tienda && <span className="etiqueta neutra">Tienda {p.tienda}</span>}
              </div>
            </div>
            <Fila titulo="Nombre y apellido" texto="Aparecen en el menú, en el chat y en lo que cambies." para="aj-nombre">
              <div className="aj-dos">
                {campo("nombre", "Nombre", "given-name")}
                {campo("apellido", "Apellido", "family-name")}
              </div>
            </Fila>
            <Fila titulo="Tienda" texto="La tienda a la que perteneces (opcional)." para="aj-tienda">
              {campo("tienda", "Tienda", "off", "Ej. 10101")}
            </Fila>
            <Fila titulo="Correo" texto="Es tu usuario para entrar; no se cambia aquí.">
              <span className="aj-fijo">
                <Icono nombre="candado" />
                {p.email}
              </span>
            </Fila>
            <Fila titulo="Rol" texto="Lo asigna un administrador.">
              <span className="aj-fijo">
                <Icono nombre="candado" />
                <span style={{ textTransform: "capitalize" }}>{p.rol ?? "Sin rol"}</span>
              </span>
            </Fila>
          </>
        )}
      </Seccion>
    </form>
  );
}

/* ───────── Apariencia ───────── */

const TEMAS: { valor: PreferenciaTema; texto: string }[] = [
  { valor: "claro", texto: "Claro" },
  { valor: "oscuro", texto: "Oscuro" },
  { valor: "sistema", texto: "Como el sistema" },
];
const TAMANOS: { valor: Tamano; texto: string }[] = [
  { valor: "auto", texto: "Automático" },
  { valor: "compacto", texto: "Compacto" },
  { valor: "normal", texto: "Normal" },
  { valor: "grande", texto: "Grande" },
];
const EFECTOS: { valor: PreferenciaEfectos; texto: string }[] = [
  { valor: "auto", texto: "Automático" },
  { valor: "completos", texto: "Completos" },
  { valor: "ligeros", texto: "Ligeros" },
];

function SeccionApariencia() {
  const { tema, tamano, efectos, efectosActivos, elegirTema, elegirTamano, elegirEfectos } = usePreferencias();
  const navidad = useNavidad();
  const anioNuevo = useAnioNuevo();
  const actual = useAparienciaActual();
  // El porcentaje real tras el cambio (el automático depende del ancho de la pantalla)
  const [porcentaje, setPorcentaje] = useState(100);
  useEffect(() => {
    const medir = () => setPorcentaje(Math.round(escala() * 100));
    medir();
    addEventListener("resize", medir);
    return () => removeEventListener("resize", medir);
  }, [tamano]);

  return (
    <Seccion id="apariencia" titulo="Apariencia" texto="Cómo se ve el panel. Se recuerda en este navegador.">
      <Fila titulo="Tema" texto="Claro, oscuro o el mismo que tu sistema.">
        <div className="aj-temas" role="radiogroup" aria-label="Tema del panel">
          {TEMAS.map((t) => (
            <button key={t.valor} type="button" role="radio" aria-checked={tema === t.valor} className="aj-tema" onClick={() => elegirTema(t.valor)}>
              <span className={`aj-muestra ${t.valor}`} aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="aj-tema-texto">
                <span className="aj-radio" aria-hidden="true" />
                {t.texto}
              </span>
            </button>
          ))}
        </div>
      </Fila>
      <Fila titulo="Tamaño del panel" texto={tamano === "auto" ? `Crece en pantallas anchas para leerse con facilidad. Ahora: ${porcentaje} %.` : `Fijo al ${porcentaje} % en cualquier pantalla.`}>
        <Segmento opciones={TAMANOS} valor={tamano} onCambio={elegirTamano} ancho etiqueta="Tamaño del panel" />
      </Fila>
      <Fila
        titulo="Efectos visuales"
        texto={`El fondo en movimiento y el desenfoque de la barra. Si el panel va lento en este equipo, elige «Ligeros».${efectos === "auto" ? ` Ahora: ${efectosActivos === "ligeros" ? "ligeros (este equipo va mejor sin ellos)" : "completos"}.` : ""}`}
      >
        <Segmento opciones={EFECTOS} valor={efectos} onCambio={elegirEfectos} ancho etiqueta="Efectos visuales" />
      </Fila>
      {actual === "navidad" && (
        <Fila titulo="Navidad" texto="El gorro en el logo, la nieve de fondo, la guirnalda y las cargas navideñas. Apágala si prefieres trabajar sin ella; solo cambia en este navegador.">
          <Interruptor etiqueta="Detalles navideños" activo={navidad} onCambio={elegirNavidad} />
        </Fila>
      )}
      {actual === "anio-nuevo" && (
        <Fila titulo="Año Nuevo" texto="Los fuegos y las burbujas del fondo, el gorro en el logo, los banderines y la cuenta atrás. A la medianoche de Chile y a la de Perú, el cielo celebra. Apágalo si prefieres trabajar sin ello; solo cambia en este navegador.">
          <Interruptor etiqueta="Detalles de Año Nuevo" activo={anioNuevo} onCambio={elegirAnioNuevo} />
          {anioNuevo && (
            <button type="button" className="btn secundario chico" onClick={() => celebrar({ anio: anioCelebrado(), titulo: `¡Feliz ${anioCelebrado()}!`, texto: "Así se verá a la medianoche de cada país." })}>
              Ver la celebración
            </button>
          )}
        </Fila>
      )}
    </Seccion>
  );
}

/* ───────── Apariencia para todos (solo un desarrollador) ───────── */

function SeccionAparienciaNexo() {
  const notificar = useNotificar();
  const elegida = useEleccionApariencia();
  const actual = useAparienciaActual();
  const [guardando, setGuardando] = useState<EleccionApariencia | null>(null);

  async function elegir(nueva: EleccionApariencia) {
    if (nueva === elegida || guardando) return;
    setGuardando(nueva);
    try {
      recibirApariencia(await apiApariencia.cambiar(nueva));
      // Si la tenía apagada solo para sí, quien la activa tiene que verla
      if (nueva === "navidad") elegirNavidad(true);
      if (nueva === "anio-nuevo") elegirAnioNuevo(true);
      notificar("Apariencia cambiada para todos", "Los paneles abiertos cambian solos; no hace falta recargar.", "bien");
    } catch (err) {
      notificar("No se pudo cambiar la apariencia", (err as Error).message, "mal");
    } finally {
      setGuardando(null);
    }
  }

  return (
    <Seccion id="apariencia-nexo" titulo="Apariencia para todos" texto="Cómo se ve Nexo para todo el equipo. Solo la cambia un desarrollador.">
      <Fila titulo="Apariencia de Nexo" texto={`«Por fecha» pone la navideña del 1 de diciembre al 6 de enero, con la de Año Nuevo del 30 de diciembre al 3 de enero, y la normal el resto del año. Ahora se ve la ${NOMBRE_APARIENCIA[actual]}.`}>
        <div className="aj-temas de-nexo" role="radiogroup" aria-label="Apariencia de Nexo para todos" aria-busy={!!guardando}>
          {APARIENCIAS.map((a) => (
            <button key={a.valor} type="button" role="radio" aria-checked={(guardando ?? elegida) === a.valor} className="aj-tema" disabled={!!guardando} onClick={() => elegir(a.valor)}>
              <span className={`aj-muestra nexo-${a.valor}`} aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="aj-tema-texto">
                <span className="aj-radio" aria-hidden="true" />
                {a.texto}
              </span>
            </button>
          ))}
        </div>
      </Fila>
    </Seccion>
  );
}

/* ───────── Avisos del monitoreo de capacidad ───────── */

const CADA = [
  { valor: "0", texto: "Nunca" },
  { valor: "5", texto: "5 min" },
  { valor: "10", texto: "10 min" },
  { valor: "15", texto: "15 min" },
];
const PERMISO: Record<PermisoSistema, string> = {
  granted: "Permitidos en este navegador.",
  denied: "",
  default: "Hace falta tu permiso: al activarlo, el navegador te lo pide.",
  "no-soportado": "Este navegador no da avisos del sistema.",
  inseguro: "Solo funcionan con Nexo abierto por https: esta dirección no lo es.",
};

function SeccionAvisos() {
  const notificar = useNotificar();
  const [prefs, guardar] = usePreferenciasAvisos();
  // El permiso es del navegador; se actualiza solo al cambiarlo desde el candado
  const permiso = usePermisoSistema();
  const activos = prefs.sistema && permiso === "granted";
  const [guia, setGuia] = useState(false);
  const bloqueado = permiso === "denied";

  const probar = async () => {
    if (prefs.sonido) sonar("critico");
    const enviado = activos && (await avisoSistema("⚠ Prueba · DD Lima", "Así se ve un aviso del monitoreo de capacidad. «Ver G12» te lleva al reporte.", { insistente: false, alertas: [], prueba: true }));
    notificar(enviado ? "Aviso de prueba enviado" : "Aviso de prueba", enviado ? "Debe aparecer en la esquina de Windows aunque estés en otro programa." : "Los avisos de Windows están apagados: solo suena y sale este aviso.", "primario");
  };

  return (
    <Seccion id="avisos" titulo="Avisos del monitoreo" texto="Cuando un módulo de Despacho a domicilio Lima llega al 90 %, Nexo te avisa aunque estés en otra página, en otra pestaña o en otro programa. Se recuerda en este navegador.">
      <Fila titulo="Avisos de Windows" texto={`Salen en la esquina de la pantalla cuando Nexo no está a la vista, con «Ver G12» y «Enterado». ${PERMISO[permiso] ?? ""}`}>
        <Interruptor
          etiqueta="Avisos de Windows"
          activo={activos}
          deshabilitado={permiso === "no-soportado" || permiso === "inseguro"}
          onCambio={async (v) => {
            guardar({ sistema: v });
            if (!v) return;
            const p = await pedirPermiso();
            if (p === "denied") {
              setGuia(true);
              notificar("El navegador tiene bloqueados los avisos", "Desbloquéalos desde el icono a la izquierda de la dirección; abajo están los pasos.", "alerta");
            }
          }}
        />
      </Fila>
      {bloqueado && (prefs.sistema || guia) && (
        <div className="aj-guia" role="note">
          <b>Los avisos están bloqueados para Nexo en este navegador</b>
          <p>Una vez bloqueados, la página no puede volver a pedir el permiso: hay que darlo a mano.</p>
          <ol>
            <li>
              Pulsa el icono a la izquierda de la dirección (<Icono nombre="candado" estilo={{ width: 14, height: 14, verticalAlign: -2 }} /> o <Icono nombre="deslizadores" estilo={{ width: 14, height: 14, verticalAlign: -2 }} />).
            </li>
            <li>
              En <b>Notificaciones</b>, elige <b>Permitir</b> (en Chrome puede estar en «Configuración del sitio»).
            </li>
            <li>Vuelve aquí: el interruptor se enciende solo. Si no, recarga la página.</li>
          </ol>
        </div>
      )}
      <Fila titulo="Sonido" texto="Suena cuando se abre una alerta o sube de nivel, y en cada recordatorio. Cuanto más grave la alerta, más veces se repite.">
        <Interruptor etiqueta="Sonido" activo={prefs.sonido} onCambio={(v) => guardar({ sonido: v })} />
      </Fila>
      {prefs.sonido && <CatalogoSonidos tono={prefs.tono} volumen={prefs.volumen} onCambio={guardar} />}
      <Fila titulo="Recordar cada" texto="Mientras una alerta siga sin «Enterado», se vuelve a avisar. «Enterado» la calla hasta que suba de nivel.">
        <Segmento opciones={CADA} valor={String(prefs.recordatorio)} onCambio={(v) => guardar({ recordatorio: Number(v) })} etiqueta="Recordar cada" />
      </Fila>
      <Fila titulo="Probar" texto="Envía un aviso de ejemplo con lo que tengas activado. Si el permiso está dado y no aparece nada, revisa en Windows: Configuración › Sistema › Notificaciones, que tu navegador las tenga activadas y que «No molestar» esté apagado.">
        <button type="button" className="btn secundario" onClick={probar}>
          <Icono nombre="campana" />
          Probar aviso
        </button>
      </Fila>
    </Seccion>
  );
}

/** El catálogo de sonidos: elegir uno lo hace sonar; abajo, el volumen y cómo suena en cada nivel */
const VOLUMENES: { valor: Volumen; texto: string }[] = [
  { valor: "bajo", texto: "Bajo" },
  { valor: "medio", texto: "Medio" },
  { valor: "alto", texto: "Alto" },
];
const NIVELES: { nivel: NivelMonitorG12; texto: string }[] = [
  { nivel: "vigilancia", texto: "Vigilancia" },
  { nivel: "critico", texto: "Crítico" },
  { nivel: "lleno", texto: "Lleno" },
];
function CatalogoSonidos({ tono, volumen, onCambio }: { tono: IdSonido; volumen: Volumen; onCambio: (p: Partial<PreferenciasAvisos>) => void }) {
  const [sonando, setSonando] = useState<string | null>(null);
  const reloj = useRef<ReturnType<typeof setTimeout>>(undefined);
  const escuchar = (id: IdSonido, nivel: NivelMonitorG12 = "vigilancia", vol = volumen) => {
    sonar(nivel, { tono: id, volumen: vol });
    setSonando(`${id}:${nivel}`);
    clearTimeout(reloj.current);
    const veces = nivel === "lleno" ? 3 : nivel === "critico" ? 2 : 1;
    reloj.current = setTimeout(() => setSonando(null), (SONIDOS[id].largo + 0.12) * veces * 1000 + 300);
  };
  useEffect(() => () => clearTimeout(reloj.current), []);

  return (
    <div className="aj-sonidos-caja">
      <div className="aj-sonidos" role="radiogroup" aria-label="Sonido de las alertas">
        {(Object.keys(SONIDOS) as IdSonido[]).map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={tono === id}
            className={`aj-sonido${sonando?.startsWith(`${id}:`) ? " sonando" : ""}`}
            onClick={() => {
              onCambio({ tono: id });
              escuchar(id);
            }}
          >
            <span className="aj-sonido-ondas" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
            <span className="aj-sonido-texto">
              <b>{SONIDOS[id].nombre}</b>
              <small>{SONIDOS[id].descripcion}</small>
            </span>
            <span className="aj-sonido-radio" aria-hidden="true" />
          </button>
        ))}
      </div>
      <div className="aj-sonidos-pie">
        <div className="aj-sonidos-grupo">
          <span>Volumen</span>
          <Segmento
            etiqueta="Volumen"
            valor={volumen}
            opciones={VOLUMENES}
            onCambio={(v) => {
              onCambio({ volumen: v });
              escuchar(tono, "vigilancia", v);
            }}
          />
        </div>
        <div className="aj-sonidos-grupo">
          <span>Escuchar en</span>
          <div className="aj-sonidos-niveles">
            {NIVELES.map((n) => (
              <button key={n.nivel} type="button" className={`btn secundario chico nivel-${n.nivel}${sonando === `${tono}:${n.nivel}` ? " sonando" : ""}`} onClick={() => escuchar(tono, n.nivel)}>
                <i aria-hidden="true" />
                {n.texto}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ───────── Credenciales ───────── */

function SeccionCredenciales() {
  const consulta = useQuery({ queryKey: ["token-ripley"], queryFn: tokenRipley.estado });
  const porPais = new Map((consulta.data ?? []).map((e) => [e.pais, e]));
  return (
    <Seccion id="credenciales" titulo="Credenciales de Ripley" texto="El token con el que el backend consulta a Ripley por ti, uno por país. Se guarda cifrado y nunca se vuelve a mostrar.">
      {consulta.error && (
        <div className="aviso-linea error" role="alert" style={{ margin: "12px 20px 0" }}>
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>No se pudo leer el estado: {(consulta.error as Error).message}</span>
        </div>
      )}
      {PAISES.map((pais) => (
        <FilaToken key={pais} pais={pais} estado={porPais.get(pais) ?? null} cargando={consulta.isLoading} />
      ))}
    </Seccion>
  );
}

/**
 * Cómo está un token según el vencimiento que trae escrito. "Por vencer" es la
 * última quinta parte de su vida, entre una hora y un día: así avisa a tiempo
 * tanto uno de unas horas como uno de semanas.
 */
function vigenciaDe(estado: EstadoTokenRipley | null, ahora: number) {
  if (!estado?.configurado) return { clase: "alerta", etiqueta: "Falta", texto: "Sin token: no se puede consultar este país" };
  const guardado = estado.actualizadoEn ? `Guardado el ${fecha(estado.actualizadoEn)}` : "Guardado";
  if (!estado.venceEn) return { clase: "bien", etiqueta: "Activo", texto: guardado };
  const vence = Date.parse(estado.venceEn);
  const cuando = fechaHora(new Date(vence));
  if (vence <= ahora) return { clase: "mal", etiqueta: "Vencido", texto: `Venció el ${cuando}: reemplázalo para volver a consultar` };
  const vida = estado.actualizadoEn ? vence - Date.parse(estado.actualizadoEn) : 0;
  const pronto = vence - ahora <= Math.max(HORA, Math.min(24 * HORA, vida / 5));
  return { clase: pronto ? "alerta" : "bien", etiqueta: pronto ? "Por vencer" : "Activo", texto: `${guardado} · vence el ${cuando}` };
}

function FilaToken({ pais, estado, cargando }: { pais: Pais; estado: EstadoTokenRipley | null; cargando: boolean }) {
  const notificar = useNotificar();
  const preguntar = usePreguntar();
  const cliente = useQueryClient();
  const [abierta, setAbierta] = useState(false);
  const [valor, setValor] = useState("");
  const [ver, setVer] = useState(false);
  const [trabajando, setTrabajando] = useState(false);
  const configurado = !!estado?.configurado;
  // Con Ajustes abierto, que "Por vencer" y "Vencido" lleguen solos
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    if (!estado?.venceEn) return;
    const reloj = setInterval(() => setAhora(Date.now()), 60_000);
    return () => clearInterval(reloj);
  }, [estado?.venceEn]);
  const vigencia = vigenciaDe(estado, ahora);

  const cerrar = () => {
    setAbierta(false);
    setValor("");
    setVer(false);
  };

  async function guardar(e: FormEvent) {
    e.preventDefault();
    const token = valor.trim();
    if (token.length < 10) return notificar("El token parece demasiado corto", "Pega el token corporativo completo.", "mal");
    setTrabajando(true);
    try {
      const r = await tokenRipley.guardar(pais, token);
      setAhora(Date.now());
      // Fuera de la memoria del navegador en cuanto se guarda
      cerrar();
      await cliente.invalidateQueries({ queryKey: ["token-ripley"] });
      if (r?.venceEn && Date.parse(r.venceEn) <= Date.now()) notificar("Ese token ya venció", `Venció el ${fechaHora(new Date(r.venceEn))}. Copia uno nuevo de Ripley.`, "mal");
      else notificar(`Token de ${NOMBRE_PAIS[pais]} guardado`, r?.venceEn ? `Vence el ${fechaHora(new Date(r.venceEn))}.` : "Las consultas de este país ya lo usan.", "bien");
    } catch (err) {
      notificar("No se pudo guardar el token", (err as Error).message, "mal");
    } finally {
      setTrabajando(false);
    }
  }

  async function eliminar() {
    if (!(await preguntar(`Eliminar el token de ${NOMBRE_PAIS[pais]}`, ["Sin token, el panel no podrá consultar a Ripley en este país hasta que guardes otro.", "No se puede deshacer."], { si: "Eliminar", peligro: true }))) return;
    setTrabajando(true);
    try {
      const r = await tokenRipley.eliminar(pais);
      await cliente.invalidateQueries({ queryKey: ["token-ripley"] });
      notificar(r?.mensaje ?? `Token de ${NOMBRE_PAIS[pais]} eliminado`);
    } catch (err) {
      notificar("No se pudo eliminar el token", (err as Error).message, "mal");
    } finally {
      setTrabajando(false);
    }
  }

  return (
    <div className="aj-fila aj-token">
      <div className="aj-fila-que aj-token-que">
        <span className="aj-pais">{pais}</span>
        <div>
          <b>{NOMBRE_PAIS[pais]}</b>
          <p>{cargando ? "Leyendo…" : vigencia.texto}</p>
        </div>
      </div>
      <div className="aj-fila-control">
        {abierta ? (
          <form className="aj-token-form" onSubmit={guardar}>
            <div className="control">
              <input
                type={ver ? "text" : "password"}
                autoComplete="off"
                spellCheck={false}
                autoFocus
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                onKeyDown={(e) => e.key === "Escape" && cerrar()}
                placeholder="Pega aquí el token"
                aria-label={`Token corporativo de ${NOMBRE_PAIS[pais]}`}
              />
              <button type="button" className="ver-clave" aria-label={ver ? "Ocultar el token" : "Mostrar el token"} onClick={() => setVer(!ver)}>
                <Icono nombre={ver ? "ojo_no" : "ojo"} />
              </button>
            </div>
            <button type="button" className="btn fantasma" onClick={cerrar} disabled={trabajando}>
              Cancelar
            </button>
            <button className="btn primario" disabled={!valor.trim() || trabajando}>
              {trabajando ? "Guardando…" : "Guardar"}
            </button>
          </form>
        ) : (
          <div className="aj-token-acciones">
            {!cargando && <span className={`etiqueta ${vigencia.clase}`}>{vigencia.etiqueta}</span>}
            <button className="btn secundario chico" onClick={() => setAbierta(true)} disabled={trabajando || cargando}>
              {configurado ? "Reemplazar" : "Agregar token"}
            </button>
            {configurado && (
              <button className="btn icono fantasma chico aj-quitar" aria-label={`Eliminar el token de ${NOMBRE_PAIS[pais]}`} title="Eliminar" onClick={eliminar} disabled={trabajando}>
                <Icono nombre="quitar" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

/* ───────── Sesión ───────── */

function SeccionSesion({ perfil }: { perfil?: Perfil }) {
  const router = useRouter();
  const cliente = useQueryClient();
  const notificar = useNotificar();
  async function salir() {
    await auth.salir().catch(() => null);
    olvidarSesion();
    cliente.clear();
    router.replace("/entrar");
    notificar("Sesión cerrada");
  }
  return (
    <Seccion id="sesion" titulo="Sesión" texto="La sesión de este navegador.">
      <Fila titulo="Conectado como" texto={perfil?.email ?? leerSesion()?.usuario.email}>
        <button type="button" className="btn secundario" onClick={salir}>
          <Icono nombre="salir" />
          Cerrar sesión
        </button>
      </Fila>
    </Seccion>
  );
}

/* ───────── Acerca de Nexo ───────── */

/** "5 novedades y 3 mejoras" */
function resumenCambios(cambios: { tipo: string }[]) {
  const cuenta = (t: string) => cambios.filter((c) => c.tipo === t).length;
  const partes = [
    [cuenta("nuevo"), "novedad", "novedades"],
    [cuenta("mejora"), "mejora", "mejoras"],
    [cuenta("arreglo"), "corrección", "correcciones"],
  ]
    .filter(([n]) => n)
    .map(([n, uno, varios]) => `${n} ${n === 1 ? uno : varios}`);
  return partes.length > 1 ? `${partes.slice(0, -1).join(", ")} y ${partes.at(-1)}` : (partes[0] ?? "—");
}

function SeccionAcerca() {
  const ultima = NOVEDADES[0];
  const primera = NOVEDADES[NOVEDADES.length - 1];
  const destacados = ultima.cambios.slice(0, 4);
  return (
    <Seccion id="acerca" titulo="Acerca de Nexo" texto="La versión que usas y lo que trae. Sube cada vez que se publica una mejora.">
      <div className="aj-acerca">
        <div className="aj-acerca-id">
          <Marca variante="simbolo" alto={48} clase="aj-acerca-logo" />
          <div className="aj-acerca-nombre">
            <b>Ripley Nexo</b>
            <span>Capacidades, reportes y monitoreo de la operación</span>
          </div>
          <span className="aj-acerca-v">v{VERSION}</span>
        </div>
        <dl className="aj-acerca-datos">
          <div>
            <dt>Publicada</dt>
            <dd>{fechaNovedad(ultima.fecha)}</dd>
          </div>
          <div>
            <dt>En esta versión</dt>
            <dd>{resumenCambios(ultima.cambios)}</dd>
          </div>
          <div>
            <dt>Historial</dt>
            <dd>
              {NOVEDADES.length} versiones desde el {fechaNovedad(primera.fecha)}
            </dd>
          </div>
        </dl>
        <div className="aj-acerca-nuevo">
          <div className="aj-acerca-nuevo-cab">
            <div>
              <span className="aj-acerca-etiqueta">Lo nuevo en la {VERSION}</span>
              <b>{ultima.titulo}</b>
            </div>
            <Link href={`/notificaciones?version=${VERSION}`} className="btn secundario chico">
              Ver todas las novedades
              <Icono nombre="derecha" />
            </Link>
          </div>
          <ul>
            {destacados.map((c) => (
              <li key={c.titulo} className={c.tipo}>
                <b>{c.titulo}</b>
                <span>{c.texto}</span>
              </li>
            ))}
          </ul>
          {ultima.cambios.length > destacados.length && <p className="aj-acerca-mas">Y {ultima.cambios.length - destacados.length} cambios más en esta versión.</p>}
        </div>
      </div>
    </Seccion>
  );
}
