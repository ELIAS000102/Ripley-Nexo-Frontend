"use client";

import { useSyncExternalStore } from "react";

/*
 * Las novedades de Nexo: lo que se va mejorando, para que todos se enteren.
 *
 * Es la única fuente de la versión del panel: la de arriba es la actual, la
 * que enseñan Ajustes y la página de Notificaciones. Al publicar una mejora se
 * añade una entrada arriba con una versión nueva:
 * - mayor (2.0.0): un cambio grande en la forma de trabajar;
 * - menor (1.4.0): un apartado o una función nueva;
 * - parche (1.3.1): arreglos y retoques.
 * Cada persona ve la campana encendida hasta que mira la novedad.
 */

export type TipoCambio = "nuevo" | "mejora" | "arreglo";
export interface Cambio {
  tipo: TipoCambio;
  /** Qué cambió, en pocas palabras */
  titulo: string;
  /** Qué significa para quien usa Nexo, en una o dos frases */
  texto: string;
  /** Una captura que enseña cómo se usa (en public/novedades) */
  imagen?: { src: string; alt: string };
}
export interface Novedad {
  version: string;
  /** YYYY-MM-DD */
  fecha: string;
  titulo: string;
  /** Por qué importa esta versión, en una frase */
  resumen: string;
  cambios: Cambio[];
}

/*
 * Cómo escribirlas: para quien opera, no para quien programa. El título dice
 * qué cambió; el texto, qué puedes hacer ahora o qué notarás. Sin nombres
 * internos, sin «se ha implementado»: «ahora puedes…», «ya no…».
 */
export const NOVEDADES: Novedad[] = [
  {
    version: "1.10.0",
    fecha: "2027-01-02",
    titulo: "Edita las rutas desde el mapa",
    resumen: "En Mapa › Rutas puedes cambiar el estado, los días, la última milla y el volumen de cada ruta sin ir a «Rutas de despacho».",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Cambia la ruta donde la ves",
        texto: "Haz clic en el estado o en un día, o elige la última milla y el volumen, en «Por ruta» y en «Por OPL». Puedes ir de un distrito a otro: los cambios te esperan en la barra de abajo hasta que los guardes o los descartes.",
      },
      {
        tipo: "nuevo",
        titulo: "Se guarda en Ripley y lo ve todo el equipo",
        texto: "Al guardar, el mapa de todos cambia sin «Actualizar rutas». Si otra persona cambió lo mismo antes que tú, no se pisa: te enseña cómo quedó y tú decides.",
      },
      {
        tipo: "mejora",
        titulo: "«Por ruta», primero y más claro",
        texto: "«Rutas» se abre en «Por ruta», y cada OPL va en su fila con su zona, sin puntos de colores. Los colores quedan en «Por OPL», donde son los del mapa.",
      },
      {
        tipo: "arreglo",
        titulo: "Enter en el buscador ya no actualiza las rutas",
        texto: "Al buscar un distrito, pulsar Enter podía empezar «Actualizar rutas» para todo el equipo. Ahora solo empieza con su botón.",
      },
    ],
  },
  {
    version: "1.9.1",
    fecha: "2027-01-02",
    titulo: "Exporta cada departamento y cada región completos",
    resumen: "El departamento de Lima ya incluye el Callao, y ningún lugar de Perú o Chile pierde rutas por cómo está escrito.",
    cambios: [
      {
        tipo: "arreglo",
        titulo: "Lima, con el Callao",
        texto: "Con Lima abierta, el Excel trae los distritos de todas sus provincias y los del Callao. Antes el Callao solo salía al exportar la provincia.",
      },
      {
        tipo: "arreglo",
        titulo: "Los nombres escritos distinto también cuentan",
        texto: "Si Ripley escribe una región, una provincia o un distrito de otra forma, o deja una comuna en su región anterior, sus rutas salen igual en el lugar que les toca. Si algún distrito no se puede pintar, el cuadro te lo dice.",
      },
      {
        tipo: "mejora",
        titulo: "El cuadro cuenta lo mismo que exporta",
        texto: "Los distritos y los OPL que ves en el departamento de Lima ya suman los del Callao, en «Por ruta» y en «Por OPL».",
      },
    ],
  },
  {
    version: "1.9.0",
    fecha: "2027-01-01",
    titulo: "Exporta las rutas de un departamento, una provincia o un distrito",
    resumen: "En Mapa › Rutas › Por ruta, el cuadro descarga en Excel las rutas del lugar que tienes abierto.",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "El botón dice qué vas a exportar",
        texto: "Junto al camino verás «Exportar departamento», «Exportar provincia» o «Exportar distrito», según lo que hayas elegido. En Chile, región y comuna.",
      },
      {
        tipo: "nuevo",
        titulo: "Solo lo que estás viendo",
        texto: "El Excel lleva los OPL de tus grupos elegidos o, si abriste un grupo, solo los suyos, con días, volumen, servicios y todos los ids.",
      },
      {
        tipo: "mejora",
        titulo: "Más datos en el Excel de la configuración",
        texto: "La hoja de rutas ahora trae también el grupo, la región, la provincia y los días de cada ruta.",
      },
    ],
  },
  {
    version: "1.8.1",
    fecha: "2027-01-01",
    titulo: "El avance de las rutas, por grupos",
    resumen: "Al actualizar las rutas del mapa, el avance enseña tus grupos en lugar de cada OPL.",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Menos etiquetas mientras se actualiza",
        texto: "Cada grupo sale una sola vez, con las zonas leídas de todos sus OPL. Así el mapa queda más arriba y ves de un vistazo cuánto falta.",
      },
    ],
  },
  {
    version: "1.8.0",
    fecha: "2027-01-01",
    titulo: "El mapa de rutas, con Excel e ids guardados",
    resumen: "La configuración del mapa se exporta e importa en Excel, y actualizar las rutas ya no busca cada vez los OPL y sus zonas.",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Exportar e importar la configuración del mapa",
        texto: "En Mapa › Configuración, el botón «Excel» descarga los grupos, los OPL y sus zonas, con las rutas leídas y todos sus ids. Edita el archivo y vuelve a importarlo: entra en el editor y se guarda al pulsar «Guardar».",
      },
      {
        tipo: "mejora",
        titulo: "Actualizar rutas consulta menos a Ripley",
        texto: "Los ids de cada OPL, sus zonas y sus distritos quedan guardados y las siguientes actualizaciones los reutilizan. Si una zona deja de responder, se buscan otra vez solos.",
      },
      {
        tipo: "nuevo",
        titulo: "Apartado «Ids de Ripley»",
        texto: "Mira qué ids tiene cada OPL del mapa y pulsa «Actualizar ids» cuando en Ripley se cree o cambie una zona. Te dice qué cambió, y puedes hacerlo con un solo OPL.",
      },
    ],
  },
  {
    version: "1.7.1",
    fecha: "2026-12-30",
    titulo: "Configurar los grupos del mapa, sin idas y vueltas",
    resumen: "En la configuración del mapa agregas varios OPL seguidos y cambias sus zonas, su color y su grupo en la misma tabla.",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Agrega un OPL tras otro",
        texto: "Al elegir un OPL queda en el grupo y el buscador se vacía para el siguiente. Si escribes el código completo, basta con pulsar Intro.",
      },
      {
        tipo: "mejora",
        titulo: "Todo del OPL, en su fila",
        texto: "Zonas, color, grupo y orden se cambian en la tabla del grupo, como en la configuración de los reportes. Ya no hay una pantalla por OPL.",
      },
    ],
  },
  {
    version: "1.7.0",
    fecha: "2026-12-30",
    titulo: "Rutas del mapa en un solo lugar",
    resumen: "Las rutas del mapa están en una sola pestaña: busca un OPL para ver a dónde llega, o un distrito para ver qué OPL llegan.",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Una pestaña, dos formas de buscar",
        texto: "«Rutas por OPL» y «OPL por rutas» ahora son la pestaña «Rutas». Con el selector de la barra cambias entre «Por OPL» y «Por ruta», y cada una conserva lo que estabas viendo.",
      },
      {
        tipo: "mejora",
        titulo: "La ruta elegida se resalta entre las demás",
        texto: "Al buscar por OPL, cuando eliges un distrito su ruta queda sombreada en la lista y las otras siguen a la vista.",
      },
      {
        tipo: "nuevo",
        titulo: "Busca un distrito y mira qué OPL llegan",
        texto: "En «Por ruta» escribe un distrito (en Chile, una comuna) o elígelo en el mapa: salen los OPL de tus grupos que llegan, cada uno con su ruta.",
      },
    ],
  },
  {
    version: "1.6.0",
    fecha: "2026-12-30",
    titulo: "El menú se pliega y el tema cambia con un foco",
    resumen: "Pliega el menú lateral y gana espacio para tus reportes y tablas.",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Menú lateral plegable",
        texto: "Con la flecha junto al logo dejas el menú solo con iconos. Pasa por encima de uno y verás su nombre al lado. Nexo recuerda cómo lo dejaste en este navegador. En celular y tableta el menú se abre como siempre.",
      },
      {
        tipo: "mejora",
        titulo: "El botón de tema, al pie del menú",
        texto: "El sol y la luna ya no están en la barra de arriba: los encuentras abajo en el menú, junto a «Cerrar sesión».",
      },
      {
        tipo: "mejora",
        titulo: "De claro a oscuro, como un foco",
        texto: "Al pulsar el botón, la luz sale de ahí y descubre el tema nuevo. Si prefieres que cambie al instante, elige los efectos ligeros en Ajustes.",
      },
    ],
  },
  {
    version: "1.5.2",
    fecha: "2026-12-28",
    titulo: "El mapa de Chile, con el número de cada región",
    resumen: "Cada región se ve con su nombre y su número: V · Valparaíso, VII · Maule.",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Número y nombre en todo el mapa",
        texto: "El número acompaña al nombre en el mapa, en la lista de regiones y en las vistas de rutas. La Metropolitana sale como RM.",
      },
    ],
  },
  {
    version: "1.5.1",
    fecha: "2026-12-28",
    titulo: "«OPL por rutas» empieza por los grupos",
    resumen: "Junto al mapa ves primero tus grupos y, al abrir uno, solo sus OPL.",
    cambios: [
      {
        tipo: "mejora",
        titulo: "De los grupos a sus OPL",
        texto: "En «OPL por rutas» eliges un grupo y el panel y los colores del mapa quedan solo con sus OPL. Con el botón «Grupos» vuelves a la lista sin perder el lugar que estabas viendo en el mapa.",
      },
    ],
  },
  {
    version: "1.5.0",
    fecha: "2026-12-21",
    titulo: "Mapa de rutas por grupos, y cada uno lo suyo",
    resumen: "Los OPL del mapa de rutas van en grupos que se agregan poco a poco, y lo que buscas o eliges en el mapa ya no le cambia la vista a nadie más.",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Grupos de OPL",
        texto: "En «Configuración» del mapa armas grupos («Lima», «Provincias del sur»…) y les vas agregando sus OPL. Cada OPL va en un grupo y se puede cambiar de uno a otro.",
      },
      {
        tipo: "mejora",
        titulo: "Eliges tus grupos en «OPL por rutas»",
        texto: "Ves solo los OPL de los grupos que elijas, y Nexo los recuerda. «Actualizar rutas» lee los de esos grupos; eso sí lo ve todo el equipo en cuanto termina.",
      },
      {
        tipo: "mejora",
        titulo: "Tu búsqueda es solo tuya",
        texto: "En «Rutas por OPL», el OPL que buscas se lee solo para ti, con su avance zona por zona y un botón para cancelar. Otra persona puede buscar otro OPL a la vez sin que se estorben.",
      },
    ],
  },
  {
    version: "1.4.1",
    fecha: "2026-12-21",
    titulo: "Rutas por OPL, por zona",
    resumen: "En el mapa de rutas buscas un OPL con sus zonas, como en «Rutas de despacho», y la lista de al lado va ordenada por zona.",
    cambios: [
      {
        tipo: "mejora",
        titulo: "Busca el OPL y sus zonas",
        texto: "En «Rutas por OPL» eliges el OPL, una o varias de sus zonas y pulsas «Buscar». Si sus rutas aún no están en el mapa, se leen en ese momento y el mapa se acerca a sus distritos.",
      },
      {
        tipo: "mejora",
        titulo: "Rutas ordenadas por zona",
        texto: "Junto al mapa, cada zona del OPL es una sección que se pliega, con sus distritos por provincia. Arriba ves dónde estás (país, departamento, provincia, distrito) y la flecha te devuelve un paso atrás.",
      },
      {
        tipo: "mejora",
        titulo: "Un tono por zona",
        texto: "Cada zona del OPL se pinta con un tono de su color (más claro o más oscuro) en el mapa, en la leyenda y en la lista. Un distrito que está en dos o más zonas va a rayas con sus tonos y, en la lista, dice en qué otras zonas está.",
      },
      {
        tipo: "mejora",
        titulo: "Menú «⋯» en OPL por rutas",
        texto: "Un clic en una ruta ya no te cambia de pestaña. Cada OPL, y cada ruta de un distrito, tiene su menú «⋯» con «Ver detalle»: abre en «Rutas por OPL» todas las rutas de esa zona del OPL y el mapa va a ellas. El cuadro de las rutas es además más ancho.",
      },
      {
        tipo: "mejora",
        titulo: "El distrito elegido se queda",
        texto: "Otro clic sobre el distrito ya no lo suelta: vuelves con la flecha de arriba del panel. Se marca con un contorno grueso, y cada OPL se nombra con su código delante.",
      },
      {
        tipo: "mejora",
        titulo: "Un mapa por pestaña",
        texto: "Mapa, Rutas por OPL y OPL por rutas tienen cada uno su mapa: lo que abres o acercas en uno ya no se copia en los otros, y al volver lo encuentras como lo dejaste.",
      },
      {
        tipo: "mejora",
        titulo: "«Actualizar rutas», en OPL por rutas",
        texto: "El botón que vuelve a leer todos los OPL configurados está ahora en «OPL por rutas». Para un solo OPL usa «Volver a leer» junto a su nombre.",
      },
    ],
  },
  {
    version: "1.4.0",
    fecha: "2026-12-20",
    titulo: "Las rutas de despacho, en el mapa",
    resumen: "En Herramientas › Mapa ahora ves hasta dónde llega cada OPL y qué OPL llegan a cada distrito, sin revisar zona por zona.",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Rutas por OPL",
        texto: "Busca cualquier OPL por su código o su nombre y el mapa se acerca a los distritos que cubre. Al lado ves cada distrito con su estado, los días de la semana, la última milla, el volumen y el servicio.",
      },
      {
        tipo: "nuevo",
        titulo: "OPL por rutas",
        texto: "El mapa pinta cada zona según cuántos OPL configurados llegan. Elige un distrito para ver la ruta de cada uno, y pasa a sus rutas con un clic.",
      },
      {
        tipo: "nuevo",
        titulo: "Actualizar a mano, en segundo plano",
        texto: "«Actualizar rutas» lee otra vez los OPL configurados; «Solo este OPL», solo el que estás mirando. Puedes seguir trabajando: el mapa cambia para todo el equipo cuando termina.",
      },
      { tipo: "nuevo", titulo: "Configuración del mapa", texto: "Elige qué OPL ve el mapa, sus zonas y su color, como en la configuración del G12." },
    ],
  },
  {
    version: "1.3.1",
    fecha: "2026-12-08",
    titulo: "Capacidades y cortes, desde el mismo Reporte de CDs",
    resumen: "Ya no hace falta ir a Ripley para mover la capacidad de una jornada o cortar un día: lo haces con un clic derecho sobre la tabla, y todo el equipo ve el cambio.",
    cambios: [
      {
        tipo: "nuevo",
        titulo: "Clic derecho en el día de una jornada",
        texto: "Abre un menú con la capacidad, lo utilizado y el estado de ese día. Desde ahí cambias la capacidad o activas y desactivas el día en Ripley.",
        imagen: { src: "/novedades/cds-menu-dia.png", alt: "Menú del clic derecho sobre el día PM de un CD, con las opciones cambiar, sumar, reasignar y desactivar" },
      },
      {
        tipo: "nuevo",
        titulo: "Cambiar, sumar o reasignar capacidad",
        texto: "Fija una capacidad nueva, suma un monto a la que ya tiene o pasa una parte a otra jornada del mismo día. Antes de confirmar ves en cuánto queda cada jornada.",
        imagen: { src: "/novedades/cds-reasignar.png", alt: "Reasignar 120 de la jornada PM a NOCHE: PM queda en 680 y NOCHE en 420" },
      },
      {
        tipo: "nuevo",
        titulo: "Activar o cortar todas las jornadas de un CD",
        texto: "Con clic derecho en el total del CD, activas o desactivas todas sus jornadas de esa fecha a la vez. Nexo te pide confirmación antes de mandarlo.",
        imagen: { src: "/novedades/cds-total.png", alt: "Menú del total de un CD: activar todas las jornadas (la que está en negativo no) o desactivarlas todas" },
      },
      { tipo: "mejora", titulo: "Los días en negativo se cuidan solos", texto: "Si la capacidad queda por debajo de lo utilizado, el día se desactiva automáticamente y no se vuelve a activar hasta que la subas, tampoco en la activación masiva. En la tabla, esa capacidad se ve en rojo." },
      { tipo: "mejora", titulo: "El cambio se sigue en vivo", texto: "Nexo hace los cambios en segundo plano: ves el avance arriba del reporte, puedes seguir trabajando en otro apartado y te avisa cómo salió cuando termina." },
    ],
  },
  {
    version: "1.3.0",
    fecha: "2026-12-01",
    titulo: "Las alertas del G12 te encuentran donde estés",
    resumen: "Ya no hace falta tener el G12 abierto para saber que Despacho a domicilio Lima se está llenando.",
    cambios: [
      { tipo: "nuevo", titulo: "Alerta en la barra superior", texto: "Cuando un módulo de DD Lima pasa el 90 %, lo ves arriba en cualquier apartado de Nexo. «Enterado» lo silencia hasta que suba de nivel." },
      { tipo: "nuevo", titulo: "Avisos de Windows", texto: "Si estás en Excel o en otra pestaña, la alerta aparece en la esquina de la pantalla y la pestaña de Nexo cambia de título e icono." },
      { tipo: "nuevo", titulo: "Nexo pide los permisos por ti", texto: "La primera vez te muestra una tarjeta para activar los avisos en un clic, y te explica cómo desbloquearlos si el navegador los tenía bloqueados." },
      { tipo: "nuevo", titulo: "Elige cómo suena", texto: "En Ajustes hay seis sonidos para las alertas, con volumen y vista previa por nivel: vigilancia, crítico y lleno." },
      { tipo: "nuevo", titulo: "Página de notificaciones", texto: "En la campana, «Ver todo» abre tus avisos completos y lo nuevo de cada versión." },
      { tipo: "mejora", titulo: "Medición constante", texto: "El Excel de carga revisa el G12 cada 15 minutos aunque no haya alertas, y cada 2 mientras haya una abierta." },
      { tipo: "mejora", titulo: "Sin falsas alarmas por totales", texto: "La fila PQT Lima total ya no dispara alertas: solo cuentan los módulos." },
      { tipo: "mejora", titulo: "Nora, solo para conversar", texto: "Los avisos de rutinas dejan de mezclarse con tus chats." },
    ],
  },
  {
    version: "1.2.0",
    fecha: "2026-11-30",
    titulo: "Simulación, Lead time y Atajos",
    resumen: "Tres herramientas para planificar entregas sin salir de Nexo.",
    cambios: [
      { tipo: "nuevo", titulo: "Simulación de entregas", texto: "Indica producto, destino y fecha de venta, y ves qué días podría llegar el pedido con cada tipo de servicio." },
      { tipo: "nuevo", titulo: "Lead time", texto: "Consulta los tiempos de cada grupo de tiendas para una fecha de venta, con sus matrices y mallas." },
      { tipo: "nuevo", titulo: "Atajos", texto: "Guarda las consultas que repites a diario, como «BT LIMA» con sus OPL y zonas, y ejecútalas en un clic." },
    ],
  },
  {
    version: "1.1.0",
    fecha: "2026-11-30",
    titulo: "El G12 vigila la capacidad de DD Lima",
    resumen: "El reporte G12 empieza a avisar antes de que un módulo se quede sin cupo.",
    cambios: [
      { tipo: "nuevo", titulo: "Monitoreo de capacidad", texto: "Al llegar al 90 %, el G12 marca el módulo y pide datos frescos al Excel de carga cada 2 minutos hasta que baje." },
      { tipo: "mejora", titulo: "Capturas bien encuadradas", texto: "«Copiar como imagen» sale completo y con la tipografía de Nexo en los reportes de CDs, G12 y solicitudes." },
    ],
  },
  {
    version: "1.0.0",
    fecha: "2026-11-27",
    titulo: "Nace Ripley Nexo",
    resumen: "Capacidades, reportes y configuración de la operación en una sola herramienta.",
    cambios: [
      { tipo: "nuevo", titulo: "Capacidades", texto: "Consulta y ajusta picking, despacho, recepción y transferencia por tienda y por día, uno a uno o en grupo." },
      { tipo: "nuevo", titulo: "Reportes", texto: "Centros de distribución y G12, listos para copiar como imagen y compartir." },
      { tipo: "nuevo", titulo: "Configuración", texto: "Servicios por OPL, activación masiva y transferencias entre tiendas." },
      { tipo: "nuevo", titulo: "Nora", texto: "Pregúntale por capacidades y agendas. Con tu permiso, también hace los cambios por ti." },
    ],
  },
];

export const VERSION = NOVEDADES[0].version;

/* ───────── Hasta qué versión las ha visto esta persona (en este navegador) ───────── */

const VISTA = "ripley-track:novedades-vista";
const CAMBIO = "ripley-track:novedades-cambio";

function suscribir(fn: () => void) {
  addEventListener("storage", fn);
  addEventListener(CAMBIO, fn);
  return () => {
    removeEventListener("storage", fn);
    removeEventListener(CAMBIO, fn);
  };
}
const leerVista = () => (typeof localStorage === "undefined" ? null : localStorage.getItem(VISTA));

/** "1.10.0" > "1.9.2" */
export function versionMayor(a: string, b: string) {
  const x = a.split(".").map(Number);
  const y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
}

/**
 * Las novedades que esta persona aún no ha visto. Quien nunca miró ninguna
 * solo tiene pendiente la última: no se le enciende la campana con el historial.
 */
const sinVerDesde = (vista: string | null) => (!vista ? NOVEDADES.slice(0, 1) : NOVEDADES.filter((n) => versionMayor(n.version, vista)));
export function useNovedadesSinVer(): Novedad[] {
  return sinVerDesde(useSyncExternalStore(suscribir, leerVista, () => VERSION));
}
/** Lo mismo, leído en el momento (para quedarse con lo que había sin ver al entrar) */
export const novedadesSinVer = () => sinVerDesde(leerVista());

export function marcarNovedadesVistas() {
  if (leerVista() === VERSION) return;
  localStorage.setItem(VISTA, VERSION);
  dispatchEvent(new Event(CAMBIO));
}

/** El id de una versión en la página de novedades, para llevar a ella desde la campana */
export const anclaNovedad = (version: string) => `v${version}`;

const formatoFecha = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
/** "1 de diciembre de 2026" */
export const fechaNovedad = (iso: string) => formatoFecha.format(new Date(`${iso}T00:00:00Z`));
