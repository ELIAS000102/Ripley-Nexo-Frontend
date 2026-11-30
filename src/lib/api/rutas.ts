/**
 * Las rutas del backend que usa el frontend, con sus tipos. Las formas salen
 * de docs/apis-backend.md y de los servicios de NestJS.
 */

import { api, descargar } from "./cliente";
import type { Pais, Sesion, Usuario } from "./sesion";

/* ───────── Sesión ───────── */

export interface DatosRegistro {
  email: string;
  password: string;
  nombre: string;
  apellido: string;
  tienda?: string;
}

export const auth = {
  entrar: (email: string, password: string) => api.post<Sesion>("/auth/login", { email, password }, { publica: true }),
  /** Con la sesión ya iniciada, o { mensaje } si el proyecto exige confirmar el correo */
  registrar: (datos: DatosRegistro) => api.post<Sesion | { mensaje: string }>("/auth/registro", datos, { publica: true }),
  salir: () => api.post<unknown>("/auth/logout"),
  yo: () => api.get<Usuario & { actualizadoEn?: string }>("/auth/me"),
};

/* ───────── Días de una agenda (picking, recepción y transferencia) ───────── */

export interface DiaCapacidad {
  /** ISO completo, tal como lo devuelve Ripley */
  day: string;
  active: boolean;
  assigned: number;
  occupied: number;
}

export type Semana = Partial<Record<"monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday", number | string | null>>;

/* ───────── Picking ───────── */

export interface Oficina {
  code: string;
  name: string;
}

export interface AgendaPicking {
  scheduleId: string;
  nombre: string;
  typeOfService: string;
  unitMeasure?: string;
  activa?: boolean;
  /** YYYY-MM-DD */
  vigenteHasta: string | null;
}

export const picking = {
  almacenes: (pais: Pais) => api.get<Oficina[]>("/agendas/picking/oficinas", { pais }),
  agendas: (officeCode: string, pais: Pais) => api.get<AgendaPicking[]>("/agendas/picking/agendas", { officeCode, pais }),
  /** from en DD-MM-YYYY */
  dias: (p: { officeCode: string; scheduleId: string; from?: string; dias?: number; pais: Pais }) =>
    api.get<{ agenda: AgendaPicking; dias: DiaCapacidad[]; aviso?: string }>("/agendas/picking/buscar", p),
  guardar: (scheduleId: string, pais: Pais, dia: Pick<DiaCapacidad, "day" | "assigned" | "active">) =>
    api.put<unknown>("/agendas/picking", dia, { params: { scheduleId, pais } }),
};

/* ───────── Despacho ───────── */

export interface ZonaDespacho {
  zoneId: string;
  nombre: string;
  officeCode: string;
}
export interface AgendaDespacho {
  mainScheduleId: string;
  nombre: string;
  zoneId: string;
}
/** Ojo: en despacho la fecha viene en DD-MM-YYYY y el asignado como texto */
export interface DiaDespacho {
  date: string;
  assigned: string | number;
  occupied: number;
  active: boolean;
}

export const despacho = {
  operadores: (pais: Pais) => api.get<Oficina[]>("/agendas/despacho/oficinas", { pais }),
  zonas: (officeCode: string, pais: Pais) => api.get<ZonaDespacho[]>("/agendas/despacho/zonas", { officeCode, pais }),
  agendas: (zoneId: string, pais: Pais) => api.get<AgendaDespacho[]>("/agendas/despacho/agendas", { zoneId, pais }),
  dias: (p: { mainScheduleId: string; date?: string; dias?: number; pais: Pais }) =>
    api.get<{ agenda: { mainScheduleId: string; unitMeasure: string; servicios: string[]; vigencia: { init?: string; end?: string } }; dias: DiaDespacho[] }>(
      "/agendas/despacho/buscar",
      p,
    ),
  guardar: (q: { officeCode: string; zoneId: string; mainScheduleId: string; pais: Pais }, dia: { date: string; assigned: number; active: boolean }) =>
    api.put<unknown>("/agendas/despacho", dia, { params: q }),
};

/* ───────── Recepción ───────── */

export interface AgendaRecepcion {
  scheduleId: string;
  capacityId: string | null;
  nombre: string;
  typeOfService: string | null;
  unitMeasure?: string;
  activa?: boolean;
  vigenteDesde: string | null;
  vigenteHasta: string | null;
  capacidadSemanal: Semana | null;
  cortesSemanales: Semana | null;
  dias?: number;
}

export const recepcion = {
  oficinas: (q: string, pais: Pais) => api.get<{ total: number; oficinas: { code: string; nombre: string }[] }>("/agendas/recepcion/oficinas", { q, pais }),
  agendas: (officeCode: string, pais: Pais) => api.get<AgendaRecepcion[]>("/agendas/recepcion/agendas", { officeCode, pais }),
  dias: (p: { officeCode: string; scheduleId: string; from?: string; dias?: number; pais: Pais }) =>
    api.get<{ agenda: AgendaRecepcion; dias: DiaCapacidad[]; aviso?: string }>("/agendas/recepcion/buscar", p),
  guardar: (q: { officeCode: string; scheduleId: string; pais: Pais }, dia: Pick<DiaCapacidad, "day" | "assigned" | "active">) =>
    api.put<unknown>("/agendas/recepcion", dia, { params: q }),
};

/* ───────── Transferencia ───────── */

export interface AgendaTransferencia {
  scheduleId: string;
  capacityId: string | null;
  nombre: string;
  origen: { code: string; nombre: string } | null;
  destino: { code: string | null; nombre: string; clusterId?: string } | null;
  typeOfService: string | null;
  unitMeasure?: string;
  activa?: boolean;
  vigenteDesde: string | null;
  vigenteHasta: string | null;
  capacidadSemanal: Semana | null;
  cortesSemanales: Semana | null;
  ultimoDiaOcupado?: string | null;
}

export const transferencia = {
  clusters: (q: string, pais: Pais) =>
    api.get<{ total: number; clusters: { id: string; nombre: string; almacenes: { code: string; nombre: string }[] }[] }>("/agendas/transferencia/clusters", { q, pais }),
  sucursales: (q: string, pais: Pais) =>
    api.get<{ total: number; oficinas: { id: string; code: string; nombre: string; activo?: boolean }[] }>("/agendas/transferencia/sucursales", { q, pais }),
  agendas: (p: { origen?: string; destino?: string; pais: Pais }) => api.get<AgendaTransferencia[]>("/agendas/transferencia/agendas", p),
  dias: (p: { origen: string; scheduleId: string; from?: string; dias?: number; pais: Pais }) =>
    api.get<{ agenda: AgendaTransferencia; dias: DiaCapacidad[]; aviso?: string }>("/agendas/transferencia/buscar", p),
  guardar: (q: { origen: string; scheduleId: string; pais: Pais }, dia: Pick<DiaCapacidad, "day" | "assigned" | "active">) =>
    api.put<unknown>("/agendas/transferencia", dia, { params: q }),
};

/* ───────── Reporte de CDs ───────── */

export interface CdReporte {
  code: string;
  nombre: string;
  jornadas: string[];
  alias: string[];
  libres: string[];
  cruzanFecha: string[];
}

export interface RegistroCd {
  cd: string;
  jornada: string;
  /** YYYY-MM-DD */
  fecha: string;
  asignado: number;
  utilizado: number;
  porcentaje: number;
  activo: boolean;
  agendaActiva: boolean;
  sinDato: boolean;
}

export interface ReporteCds {
  parametros: { pais: string; desde: string; dias: number; fechas: string[] };
  cds: CdReporte[];
  registros: RegistroCd[];
  excluidas: Record<string, string[]>;
  cobertura: { agendas: number; exitosas: number; vacias: number; fallidas: { cd: string; jornada: string | null; agenda: string | null; error: string }[] };
}

export const reporteCds = {
  ver: (p: { pais: Pais; dias: number; desde: string }) => api.get<ReporteCds>("/reportes/cds", p),
  configuracion: (pais: Pais) => api.get<{ cds: CdReporte[] }>("/reportes/cds/configuracion", { pais }),
  guardar: (pais: Pais, cds: CdReporte[]) => api.put<{ cds: CdReporte[] }>("/reportes/cds/configuracion", { cds }, { params: { pais } }),
};

/* ───────── Reporte G12 ───────── */

export type ClaveG12 =
  | "dd_lima"
  | "sfs"
  | "store_to_store"
  | "pickup_lima"
  | "pickup_provincia"
  | "sts_lima"
  | "sts_provincia"
  | "dd_troncal"
  | "retiro_cercano"
  | "se_express";

export interface PasoSimulacionG12 {
  tipo: string;
  funcion: string;
  activo: boolean;
  fecha: string;
  diasAgregados: number;
  fechaParcial: string;
}
export interface TrazaG12 {
  fechaVenta: string | null;
  fechaEntrega: string | null;
  horaCorte: string | null;
  tamano: string | null;
  bultos: number | null;
  diasTotales: number;
  pasos: PasoSimulacionG12[];
  almacen?: string | null;
  operador?: string | null;
  /** El recorrido físico del pedido: un tramo por nodo, con sus cuatro hitos */
  recorrido?: TramoRecorridoG12[];
}
export interface TramoRecorridoG12 {
  secuencia: number | null;
  origen: string | null;
  origenNombre: string | null;
  destino: string | null;
  destinoNombre: string | null;
  planificacionPicking: string | null;
  picking: string | null;
  transferenciaOpl: string | null;
  transferencia: string | null;
  recepcion: string | null;
  despacho: string | null;
}
export interface SimulacionG12 {
  servicio: string;
  fecha: string | null;
  pedido: Record<string, string | number | null>;
  agenda?: string | null;
  zona?: string | null;
  mensaje?: string | null;
  error?: string | null;
  omitida?: boolean;
  meta?: { intentos?: number };
  traza?: TrazaG12 | null;
}
export interface AgendaDetalleG12 {
  tipo: string;
  pedido: Record<string, string | number | null>;
  agenda: string | null;
  servicio: string | null;
  zona?: string | null;
  dia: string | null;
  asignado: number | null;
  ocupado: number | null;
  activo: boolean | null;
  aviso?: string | null;
}
export type EstadoFilaG12 = "ok" | "off" | "apagado" | "error" | "sin_configurar";
export interface FilaG12 {
  nombre: string;
  esTotal: boolean;
  flujo: string | null;
  fecha: string | null;
  leadTime: { dias: number; etiqueta: string } | null;
  unidades: number | null;
  /** DD Lima: los SUB_FLUJO del Oracle que sumó esta fila */
  subFlujosOracle?: string[];
  capacidad: number | null;
  porcentaje: number | null;
  estado: EstadoFilaG12;
  detalle: { simulaciones: SimulacionG12[]; agendas: AgendaDetalleG12[]; capacidadFija: number | null; avisos: string[] };
}
export interface TotalG12 {
  unidades: number | null;
  capacidad: number;
  porcentaje: number | null;
}
export interface ComponenteG12 {
  clave: ClaveG12;
  titulo: string;
  filas: FilaG12[];
  total: TotalG12;
}
export interface ReporteG12 {
  version: string;
  parametros: { pais: string; hoy: string; generado: string | null };
  cuadros: { clave: ClaveG12; hoy: string; generado: string; usuarioEmail: string | null; componente: ComponenteG12; errores?: number }[];
  oracle: { cargadoEn: string; filas?: number; desde?: string | null; hasta?: string | null; origen?: string; usuarioEmail?: string | null; consultadoEn?: string | null } | null;
  consumos?: { fecha: string; zona?: string; subFlujo: string; unidades: number }[];
  filas: Record<string, string[]>;
  resaltadas: Record<string, string[]>;
  /** El monitoreo de capacidad de DD Lima (null: no se pudo leer, o el backend es de antes) */
  monitoreo?: MonitoreoG12 | null;
  grupos: { clave: string; titulo: string; componentes: ClaveG12[]; total: TotalG12 | null }[];
  componentes: ComponenteG12[];
  resumen: { fecha: string; lineas: (TotalG12 & { nombre: string; incompleta: boolean })[]; total: TotalG12 & { nombre: string; incompleta: boolean } };
  cobertura: { simulaciones: { total: number; conFecha: number; omitidas: number; fallidas: number }; agendas: { total: number; fallidas: number }; reintentadas: number };
  avisos: string[];
}

/** Qué tan cerca del límite está un módulo de DD Lima (por defecto 90, 95 y 100 %) */
export type NivelMonitorG12 = "normal" | "vigilancia" | "critico" | "lleno";
export interface AlertaG12 {
  id: string;
  fila: string;
  fecha: string;
  nivel: Exclude<NivelMonitorG12, "normal">;
  nivelMaximo: Exclude<NivelMonitorG12, "normal">;
  porcentaje: number;
  porcentajeMaximo: number;
  unidades: number | null;
  capacidad: number | null;
  abiertaEn: string;
  actualizadaEn: string;
  cerradaEn: string | null;
  motivoCierre: "bajo" | "fecha" | "sin_fila" | null;
}
/** Mientras algún módulo esté sobre el umbral, los Excel de carga suben unidades solos cada pocos minutos */
export interface MonitoreoG12 {
  vigilando: boolean;
  vigilandoDesde: string | null;
  nivel: NivelMonitorG12;
  medidoEn: string | null;
  hoy: string | null;
  capacidadesEn: string | null;
  ajustes: { umbralVigilancia: number; umbralCritico: number; umbralLleno: number; umbralSalida: number; cadaVigilandoS: number; cadaBaseS: number; horarioDesde: string; horarioHasta: string };
  filas: { fila: string; fecha: string | null; capacidad: number | null; unidades: number | null; porcentaje: number | null; nivel: NivelMonitorG12 }[];
  alertas: AlertaG12[];
}

export type ClaveActualizacionG12 = ClaveG12 | "solicitudes";
export interface ActualizacionG12 {
  id: string;
  pais: string;
  tipo: "completa" | "refrescar" | "tabla" | "reintento" | "solicitudes";
  estado: "en_curso" | "terminada" | "cancelada" | "abandonada" | "fallida";
  usuarioEmail: string | null;
  inicio: string;
  fin: string | null;
  claves: ClaveActualizacionG12[];
  cuadroActual: ClaveActualizacionG12 | null;
  cuadros: { clave: ClaveActualizacionG12; titulo: string; fallo?: string; desdeCache?: boolean; peticiones?: number; errores?: number; generado?: string }[];
  resumen?: { total?: number; error?: number } | null;
  error: string | null;
}
export interface CargaOracleG12 {
  cargadoEn: string;
  filas: number;
  desde: string | null;
  hasta: string | null;
  origen: string;
  usuarioEmail: string | null;
  consultadoEn: string | null;
}
export interface PedidoOracleG12 {
  estado: "pendiente" | "atendido" | "vencido";
  usuarioEmail: string | null;
  dirigido: boolean;
  tomadoPorEmail: string | null;
  atendidoPorEmail: string | null;
  creadoEn: string;
  atendidoEn: string | null;
}
export interface MiExcelG12 {
  tieneClave: boolean;
  vistoEn: string | null;
  origen: "descarga" | "manual" | null;
  creadaEn: string | null;
  descargasHoy: number;
  descargasMaximas: number;
}
export interface EstadoG12 {
  enCurso: (ActualizacionG12 & { hechas: number; total: number }) | null;
  ultima: ActualizacionG12 | null;
  version: string;
  solicitudes: string | null;
  oracle?: { carga: CargaOracleG12 | null; pedido: PedidoOracleG12 | null; miExcel: MiExcelG12; conectados: string[] };
}

/** Una petición a Ripley de una actualización, con lo que volvió */
export interface PeticionG12 {
  orden?: number;
  componente: ClaveG12 | "solicitudes";
  cuadro: string;
  fila: string;
  bloque: number;
  tipo: "simulacion" | "picking" | "recepcion" | "despacho" | "capacidad";
  pedido: Record<string, string | number | null>;
  estado: "ok" | "sin_fecha" | "omitida" | "error";
  mensaje: string | null;
  meta: { inicio: string; ms: number; intentos: number; reintentos: string[]; llamadas?: number; esperaMs?: number; ids?: string } | null;
  datos:
    | { servicios: { servicio: string; agenda: string | null; zona: string | null; opciones: { fecha: string | null; horaCorte: string | null; almacen: string | null; operador: string | null; tamano: string | null }[] }[]; errores: string[]; mensaje: string | null }
    | { agenda: string; servicio: string | null; zona?: string; dias: { fecha: string; activo: boolean; asignado: number; ocupado: number; disponible: number }[] }[]
    | null;
}
export type ActualizacionConResumen = ActualizacionG12;

/* La configuración del G12: filas y bloques de cada cuadro, el resumen y las solicitudes */
export type TipoBloqueG12 = "simulacion" | "picking" | "recepcion" | "despacho" | "capacidad";
export interface ItemConfigG12 {
  fila: string;
  nota?: string;
  campos: Record<string, string | number>;
}
export interface BloqueConfigG12 {
  tipo: TipoBloqueG12;
  nota?: string;
  muestra?: boolean;
  items: ItemConfigG12[];
}
export interface FilaConfigG12 {
  nombre: string;
  suma?: string[];
  resaltada?: boolean;
  oracle?: string[];
}
export interface ConfiguracionG12 {
  componentes: { clave: ClaveG12; filas: FilaConfigG12[]; bloques: BloqueConfigG12[] }[];
  resumen: { nombre: string; partes: { componente: ClaveG12; fila?: string }[] }[];
  solicitudes?: {
    umbrales: Record<TipoSolicitud, number>;
    ventanas: Record<string, { desde: number; dias: number }>;
    agendas: { tipo: TipoSolicitud; cluster: "LIMA" | "PROVINCIA"; nombre: string; ventana: string; campos: Record<string, string | number> }[];
  };
}
export interface LecturaConfigG12 {
  pais: string;
  actualizadoPor: string | null;
  actualizadoEn: string | null;
  configuracion: ConfiguracionG12;
  porDefecto?: { solicitudes?: { umbrales: Record<TipoSolicitud, number>; ventanas: Record<string, { desde: number; dias: number }> }; subFlujosOracle?: Record<string, string[]> };
}
export interface PruebaG12 {
  hoy: string;
  simulaciones?: SimulacionG12[];
  agendas?: { tipo: string; agendas: { agenda: string; servicio: string | null; dias: { fecha: string; activo: boolean; asignado: number; ocupado: number }[] }[]; error?: string | null }[];
  cupos?: (number | null)[][];
}

export type TipoSolicitud = "picking" | "recepcion" | "despacho";
export interface DiaSolicitud {
  fecha: string;
  utilizado: number;
  asignado: number;
  disponible: number;
  porcentaje: number | null;
  rango: string;
  estado: "solicitar" | "ok" | "sin_capacidad";
}
export interface AgendaSolicitud {
  tipo: TipoSolicitud;
  cluster: "LIMA" | "PROVINCIA";
  nombre: string;
  servicio: string | null;
  codigo: string;
  zona: string | null;
  agenda: string | null;
  agendaId: string | null;
  dias: DiaSolicitud[];
  error: string | null;
  aviso?: string | null;
}
export interface SolicitudesG12 {
  pais: string;
  hoy: string;
  generado: string;
  usuarioEmail: string | null;
  umbrales: Record<TipoSolicitud, number>;
  filas: AgendaSolicitud[];
}

export const g12 = {
  ver: (pais: Pais) => api.get<ReporteG12>("/reportes/g12", { pais, ligero: true }),
  estado: (pais: Pais) => api.get<EstadoG12>("/reportes/g12/estado", { pais }),
  actualizar: (pais: Pais, cuerpo: { tipo: ActualizacionG12["tipo"]; claves?: ClaveG12[]; solicitudes?: boolean }) =>
    api.post<{ actualizacion: ActualizacionG12 | null; mensaje: string | null }>("/reportes/g12/actualizaciones", cuerpo, { params: { pais } }),
  cancelar: (id: string) => api.post<unknown>(`/reportes/g12/actualizaciones/${id}/cancelar`),
  solicitudes: (pais: Pais) => api.get<{ solicitudes: SolicitudesG12 | null }>("/reportes/g12/solicitudes", { pais }),
  exportarSolicitudes: (pais: Pais) => descargar("GET", "/reportes/g12/solicitudes/xlsx", { params: { pais } }, `G12-${pais}-solicitudes.xlsx`),
  /* Peticiones: la actualización del equipo y el historial (60 días) */
  historial: (pais: Pais, dia?: string) => api.get<ActualizacionConResumen[]>("/reportes/g12/actualizaciones", { pais, dia }),
  actualizacion: (id: string) => api.get<{ actualizacion: ActualizacionConResumen; peticiones: PeticionG12[] }>(`/reportes/g12/actualizaciones/${id}`),
  exportarActualizacion: (id: string) => descargar("GET", `/reportes/g12/actualizaciones/${id}/xlsx`, {}, `G12-peticiones-${id}.xlsx`),
  /* Datos: lo que devolvió Ripley en un cuadro */
  cuadro: (pais: Pais, clave: ClaveG12) => api.get<{ clave: ClaveG12; hoy: string; generado: string; peticiones: PeticionG12[] }>(`/reportes/g12/cuadros/${clave}`, { pais }),
  /* Configuración */
  configuracion: (pais: Pais) => api.get<LecturaConfigG12>("/reportes/g12/configuracion", { pais }),
  /** Con `version`, el backend comprueba que nadie guardó después (409, motivo 'version'); `forzar` guarda encima */
  guardarConfiguracion: (pais: Pais, config: ConfiguracionG12, version: string | null, forzar = false) =>
    api.put<{ actualizadoEn: string; cuadrosCambiados?: string[] }>("/reportes/g12/configuracion", config, {
      params: { pais, version: !forzar ? (version ?? undefined) : undefined, forzar: forzar ? "true" : undefined },
    }),
  exportarConfiguracion: (pais: Pais, config: ConfiguracionG12) => descargar("POST", "/reportes/g12/configuracion/exportar", { params: { pais }, body: config }, `G12-configuracion-${pais}.xlsx`),
  importarConfiguracion: (archivo: File) => {
    const datos = new FormData();
    datos.append("archivo", archivo);
    return api.subir<{ configuracion: ConfiguracionG12; errores: string[] }>("/reportes/g12/configuracion/importar", datos);
  },
  probar: (pais: Pais, componente: ClaveG12, bloque: BloqueConfigG12) => api.post<PruebaG12>("/reportes/g12/probar", { componente, bloque }, { params: { pais } }),
  ids: (pais: Pais) => api.get<{ items: number; conIds: number; sinIds: number; consultadosEn: string | null }>("/reportes/g12/ids", { pais }),
  olvidarIds: (pais: Pais) => api.post<{ olvidados: number }>("/reportes/g12/ids/olvidar", {}, { params: { pais } }),
  /* El Excel de carga del Oracle de cada persona */
  excelOracle: (pais: Pais, reemplazar = false) => descargar("POST", "/reportes/g12/oracle/excel", { params: { pais, reemplazar: reemplazar ? "true" : undefined } }, "G12-carga-oracle.xlsx"),
  claveOracle: () => api.post<{ clave: string }>("/reportes/g12/oracle/clave"),
};

/* ───────── Notificaciones ───────── */

export interface Aviso {
  id: string;
  tipo: string;
  titulo: string;
  mensaje: string;
  leida: boolean;
  creado_en: string;
}

export const notificaciones = {
  listar: () => api.get<{ sinLeer: number; avisos: Aviso[] }>("/notificaciones"),
  marcarTodas: () => api.post<unknown>("/notificaciones/leidas"),
};

/* ───────── Configuración: servicios por OPL ───────── */

export interface ServicioOpl {
  idServicio: string;
  code: string;
  descripcion?: string | null;
  deliveryMethod?: string | null;
  canales?: { label: string }[];
  isActive: boolean;
  enabledForCheckout: boolean;
  maxOcurrence: number;
  slackDays: number;
  /** id 1 = lunes … 7 = domingo */
  cortes: { id: number; label: string; value: string }[];
}
interface UbicacionOpl {
  courier: string;
  mainZone: string;
  mainSchedule: string;
  pais: Pais;
}

export const serviciosOpl = {
  buscar: (q: string, pais: Pais) => api.get<{ total: number; opls: { id: string; code: string; nombre: string }[] }>("/configuracion/tipo-servicio/opl/buscar", { q, pais }),
  zonas: (courier: string, pais: Pais) => api.get<{ mainZone: string; nombre: string }[]>("/configuracion/tipo-servicio/opl/zonas", { courier, pais }),
  agendas: (mainZone: string, pais: Pais) => api.get<{ mainSchedule: string; nombre: string }[]>("/configuracion/tipo-servicio/opl/agendas", { mainZone, pais }),
  servicios: (u: UbicacionOpl) => api.post<{ servicios: ServicioOpl[] }>("/configuracion/tipo-servicio/opl/servicios", u),
  guardar: (id: string, u: UbicacionOpl, cambios: { isActive: boolean; enabledForCheckout: boolean; maxOcurrence: number; slackDays: number; cortes: { id: number; value: string }[] }) =>
    api.put<unknown>(`/configuracion/tipo-servicio/opl/servicios/${id}`, { ...u, ...cambios }),
};

/* ───────── Configuración: activación masiva ───────── */

export interface AgendaMasiva {
  mainRouteId: string;
  opl: string;
  agenda: string;
  zona: string;
  typeOfService: string;
  isActive: boolean;
  enabledForCheckout: boolean;
}
export interface FiltroMasivo {
  deliveryCode: string;
  serviceCode: string;
  origenes: string[];
  pais: Pais;
}

export const masivo = {
  metodos: (pais: Pais) => api.get<{ code: string; nombre: string; servicios: { code: string; nombre: string }[] }[]>("/configuracion/tipo-servicio/opl-masivo/metodos-entrega", { pais }),
  origenes: (pais: Pais) => api.get<{ code: string; nombre: string }[]>("/configuracion/tipo-servicio/opl-masivo/origenes", { pais }),
  consultar: (f: FiltroMasivo) => api.post<{ total: number; agendas: AgendaMasiva[] }>("/configuracion/tipo-servicio/opl-masivo/consultar", f),
  actualizar: (f: FiltroMasivo, cambios: { mainRouteId: string; isActive?: boolean; enabledForCheckout?: boolean }[]) =>
    api.post<{ enviadas: number; modificadas: number }>("/configuracion/tipo-servicio/opl-masivo/actualizar", { ...f, cambios }),
};

/* ───────── Configuración: transferencia entre sucursales ───────── */

export type DiaSemana = "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";
export interface RelacionSucursal {
  relacionId: string;
  destino: string;
  canTransfer: boolean;
  transferPeriod: number;
  preTransferPeriod: number;
  availableDays: Partial<Record<DiaSemana, boolean>>;
}

export const sucursales = {
  buscar: (q: string, pais: Pais) => api.get<{ total: number; almacenes: { id: string; code: string; nombre: string }[] }>("/configuracion/transferencia-sucursales/buscar", { q, pais }),
  relaciones: (warehouseId: string, pais: Pais) => api.get<{ total: number; relaciones: RelacionSucursal[] }>("/configuracion/transferencia-sucursales/relaciones", { warehouseId, pais }),
  guardar: (cuerpo: { warehouseId: string; relacionId: string; pais: Pais; canTransfer: boolean; transferPeriod: number; preTransferPeriod: number; availableDays: Partial<Record<DiaSemana, boolean>> }) =>
    api.put<unknown>("/configuracion/transferencia-sucursales/relaciones", cuerpo),
};

/* ───────── Nora: los chats y el agente ───────── */

export interface Chat {
  id: string;
  titulo: string;
  tipo?: string | null;
  creado_en?: string;
  actualizado_en: string;
}
export interface MensajeChat {
  id?: string;
  rol: "usuario" | "agente";
  texto: string;
  datos?: Record<string, unknown> | null;
  creado_en?: string;
  ejecucion_id?: string | null;
}

export const chats = {
  listar: () => api.get<Chat[]>("/chats"),
  crear: () => api.post<Chat>("/chats", {}),
  borrar: (id: string) => api.delete<unknown>(`/chats/${id}`),
  mensajes: (id: string) => api.get<MensajeChat[]>(`/chats/${id}/mensajes`),
  guardarMensaje: (id: string, m: { rol: MensajeChat["rol"]; texto: string; datos?: Record<string, unknown> | null }) => api.post<MensajeChat>(`/chats/${id}/mensajes`, m),
  reemplazarMensaje: (id: string, mensajeId: string, m: { texto: string; datos?: Record<string, unknown> | null }) => api.put<unknown>(`/chats/${id}/mensajes/${mensajeId}`, m),
};

export interface ModoAgente {
  modo: "consultor" | "editor";
  expiraEn?: string | null;
  minutosRestantes?: number;
}

export const agente = {
  configuracion: () => api.get<{ webhookUrl: string | null; v3: { ruta: string } | null }>("/agente/configuracion"),
  modo: () => api.get<ModoAgente>("/agente/modo"),
  cambiarModo: (modo: ModoAgente["modo"]) => api.put<ModoAgente>("/agente/modo", { modo }),
  interrumpir: (peticion: string) => api.post<unknown>("/agente/interrumpir", { peticion }),
};

/* ───────── Ajustes: el perfil y el token de Ripley ───────── */

export interface Perfil {
  id: string;
  email: string;
  nombre: string | null;
  apellido: string | null;
  rol: string | null;
  tienda: string | null;
  actualizadoEn?: string | null;
}

export const perfil = {
  leer: () => api.get<Perfil>("/auth/me"),
  /** El rol no se cambia por aquí: el backend lo ignora a propósito */
  guardar: (datos: { nombre?: string; apellido?: string; tienda?: string }) => api.put<Perfil>("/auth/me", datos),
};

/** Lo único que se sabe de un token: si está y desde cuándo. Su valor nunca vuelve del backend */
export interface EstadoTokenRipley {
  pais: Pais;
  configurado: boolean;
  actualizadoEn: string | null;
}

export const tokenRipley = {
  estado: () => api.get<EstadoTokenRipley[]>("/configuracion/token-ripley/estado"),
  /** El token va en el cuerpo, nunca en la URL */
  guardar: (pais: Pais, token: string) => api.post<unknown>("/configuracion/token-ripley", { pais, token }),
  eliminar: (pais: Pais) => api.delete<{ mensaje: string }>("/configuracion/token-ripley", { pais }),
};
