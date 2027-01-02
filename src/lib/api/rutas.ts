/**
 * Las rutas del backend que usa el frontend, con sus tipos. Las formas salen
 * de docs/apis-backend.md y de los servicios de NestJS.
 */

import { api, descargar, leerFlujo } from "./cliente";
import type { Pais, Sesion } from "./sesion";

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

/** El reporte guardado: lo ve todo el equipo, con quién y cuándo lo generó */
export interface ReporteCdsGuardado extends ReporteCds {
  generado: string;
  usuarioEmail: string | null;
  actualizacionId: string | null;
  /** El último cambio de días hecho desde el reporte (clic derecho) */
  editado?: { en: string; por: string | null; dias: number } | null;
}
/**
 * Un día de una jornada de un CD, cambiado desde el reporte. Va una sola cosa:
 * la capacidad (`asignado`, puede ser negativa), lo que se le `suma`, activarlo
 * o desactivarlo, o `reasignar` una cantidad a otra jornada del mismo día.
 * Si la capacidad queda en negativo, el día se desactiva solo.
 */
export interface CambioPickingCds {
  cd: string;
  jornada: string;
  fecha: string;
  asignado?: number;
  sumar?: number;
  activa?: boolean;
  reasignar?: { jornada: string; cantidad: number };
}
/** Un CD de una actualización: cuántas agendas lleva de cuántas */
export interface PasoCds {
  clave: string;
  titulo: string;
  total: number;
  hechas: number;
  errores: number;
}
export interface ActualizacionCds {
  id: string;
  pais: string;
  /** Una actualización del reporte, o un cambio de días del picking desde el reporte */
  tipo: "actualizacion" | "cambio";
  estado: "en_curso" | "terminada" | "cancelada" | "abandonada" | "fallida";
  usuarioEmail: string | null;
  inicio: string;
  fin: string | null;
  /** Agendas consultadas de cuántas (0 de 0 mientras se buscan) */
  hechas: number;
  total: number;
  actual: string | null;
  error: string | null;
  pasos: PasoCds[];
  parametros: { dias: number; desde: string } | null;
  /** Al terminar: cuántas peticiones a Ripley hubo y cómo salieron */
  resumen?: { total: number; error: number; sinDatos: number; omitidas: number; consultados: number } | null;
}
/** Una petición a Ripley de una actualización de los CDs («Solicitudes») */
export interface PeticionCds {
  orden: number;
  cd: string;
  cdNombre: string;
  /** agendas: buscar el almacén y sus agendas (sin ids guardados); capacidad: los días de una agenda */
  tipo: "agendas" | "capacidad";
  jornada: string | null;
  agenda: string | null;
  pedido: Record<string, string | number | null>;
  estado: "ok" | "sin_datos" | "omitida" | "error";
  mensaje: string | null;
  meta: { inicio: string; ms: number; ids: "guardados" | "consultados" | null } | null;
}
/** Los ids de Ripley guardados de un CD configurado */
export interface IdsCdVista {
  code: string;
  guardados: boolean;
  /** Guardados y válidos: de sus jornadas actuales y de hace menos de una semana */
  vigentes: boolean;
  consultadoEn: string | null;
  agendas: { jornada: string; nombre: string; activa: boolean }[];
  excluidas: string[];
  sinCapacidad: { jornada: string | null; agenda: string }[];
  /** Todas las jornadas del CD en Ripley */
  todas: string[];
}
export interface ConfiguracionCdsLeida {
  pais: Pais;
  actualizadoPor: string | null;
  actualizadoEn: string | null;
  cds: CdReporte[];
}
/** Otro reporte del mismo país que tú mismo estás actualizando: mientras tanto no puedes actualizar este (otra persona sí) */
export interface OtroReporteEnCurso {
  reporte: "g12" | "st" | "cds" | "rutas";
  nombre: string;
  que: string;
  usuarioId: string | null;
  usuarioEmail: string | null;
  inicio: string;
}
export interface EstadoCds {
  enCurso: ActualizacionCds | null;
  ultima: ActualizacionCds | null;
  /** El último cambio de días del picking que terminó: con él se avisa cómo salió */
  cambio: ActualizacionCds | null;
  version: string | null;
  otroReporte: OtroReporteEnCurso | null;
}

export const reporteCds = {
  /** Como el ST: se actualiza en segundo plano, uno a la vez por país, y todos ven el último */
  estado: (pais: Pais) => api.get<EstadoCds>("/reportes/cds/estado", { pais }),
  guardado: (pais: Pais) => api.get<{ reporte: ReporteCdsGuardado | null }>("/reportes/cds/guardado", { pais }),
  actualizar: (pais: Pais, o: { dias: number; desde: string }) =>
    api.post<ActualizacionCds>("/reportes/cds/actualizaciones", {}, { params: { pais, ...o } }),
  cancelar: (pais: Pais, id: string) => api.post<unknown>(`/reportes/cds/actualizaciones/${id}/cancelar`, {}, { params: { pais } }),
  historial: (pais: Pais, dia?: string) => api.get<ActualizacionCds[]>("/reportes/cds/actualizaciones", { pais, dia }),
  actualizacion: (pais: Pais, id: string) =>
    api.get<{ actualizacion: ActualizacionCds; peticiones: PeticionCds[] }>(`/reportes/cds/actualizaciones/${id}`, { pais }),
  configuracion: (pais: Pais) => api.get<ConfiguracionCdsLeida>("/reportes/cds/configuracion", { pais }),
  /** Guarda los CDs del país y busca los ids de los que no los tengan */
  guardar: (pais: Pais, cds: CdReporte[]) =>
    api.put<{ pais: Pais; cds: number; actualizadoEn: string; ids: { guardados: number; buscados: number; errores: string[] } }>(
      "/reportes/cds/configuracion",
      { cds },
      { params: { pais } },
    ),
  ids: (pais: Pais) => api.get<{ cds: IdsCdVista[] }>("/reportes/cds/ids", { pais }),
  olvidarIds: (pais: Pais, codes?: string[]) => api.post<{ olvidados: number }>("/reportes/cds/ids/olvidar", { codes }, { params: { pais } }),
  /** Cambia días del picking de los CDs en Ripley (clic derecho): lo hace el servidor en segundo plano */
  editarPicking: (pais: Pais, cambios: CambioPickingCds[]) =>
    api.put<ActualizacionCds>("/reportes/cds/picking", { cambios }, { params: { pais } }),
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
  | "se_express"
  | "sg_lima"
  | "sg_provincia"
  | "dd_courier_bt"
  | "picking_aldeas";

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
  /** DD Lima: las unidades de cada SUB_FLUJO en la fecha de la fila; en el Big Ticket Lima, sus seis sucursales (2026-12-11) */
  desgloseOracle?: { subFlujo: string; unidades: number }[];
  /** DD Lima, filas de cupo a mano (2026-12-14): el cupo de cada día desde hoy (14 días), con sus ajustes por fecha */
  cuposPorFecha?: Record<string, number>;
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
  motivoCierre: "bajo" | "fecha" | "sin_fila" | "total" | null;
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
  /** Solo en "Cupo a mano": el cupo de una fecha concreta (AAAA-MM-DD), que manda sobre el de su día de la semana */
  ajustes?: Record<string, number>;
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
  /** grupoLeadtimeId: solo los cuadros con simulación; null = quitarlo, sin la clave = se queda el guardado */
  componentes: { clave: ClaveG12; filas: FilaConfigG12[]; bloques: BloqueConfigG12[]; grupoLeadtimeId?: string | null }[];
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
  /** Los grupos de Lead time del país, para vincular cada cuadro con simulación */
  gruposLeadtime?: { id: string; nombre: string; tipo: "matriz" | "malla" }[];
}

/* Lead Time: la fecha del simulador contra la teórica de la matriz o malla vinculada */
export type EstadoLeadTimeG12 = "ok" | "atraso" | "adelanto" | "sin_fecha" | "sin_teorica";
export interface FilaLeadTimeG12 {
  fila: string;
  flujo: string | null;
  codigo: string | null;
  nombre: string | null;
  codigoLeadtime: string | null;
  /** La hora de corte con la que se cuenta el día de venta: la puesta a mano (fila o cuadro) o la del simulador */
  corte: string | null;
  corteOrigen?: "fila" | "cuadro" | "simulador" | null;
  /** La hora de corte del simulador, aunque mande otra */
  corteSimulador?: string | null;
  /** La venta simulada tal cual la manda Ripley: día y hora del país (con una Z que no es UTC) */
  ventaEn: string | null;
  venta: string;
  teorica: string | null;
  simulada: string | null;
  desfase: number | null;
  estado: EstadoLeadTimeG12;
  usada: string | null;
  motivo: string | null;
  etapas: { etapa: string; teorica: string | null; simulada: string | null; desfase?: number | null }[];
}
/** La configuración propia de Lead Time: la hora de corte por cuadro (todas sus filas) o por fila (manda) */
export interface ConfigLeadTimeG12 {
  cuadros: { clave: ClaveG12; corte: string | null; filas: { fila: string; corte: string }[] }[];
}
export interface LecturaConfigLeadTimeG12 {
  pais: string;
  configuracion: ConfigLeadTimeG12;
  actualizadoPor: string | null;
  actualizadoEn: string | null;
  /** Los cuadros con simulación y sus filas, para elegir */
  cuadros: { clave: ClaveG12; titulo: string; filas: string[] }[];
}
export interface CuadroLeadTimeG12 {
  clave: ClaveG12;
  titulo: string;
  grupo: { id: string; nombre: string; tipo: "matriz" | "malla" } | null;
  hoy: string | null;
  generado: string | null;
  conteo: Record<EstadoLeadTimeG12, number>;
  filas: FilaLeadTimeG12[];
  aviso: string | null;
}
export interface LeadTimeG12 {
  pais: string;
  hoy: string;
  calculado: string;
  cuadros: CuadroLeadTimeG12[];
}
export interface PruebaG12 {
  hoy: string;
  simulaciones?: SimulacionG12[];
  agendas?: { tipo: string; agendas: { agenda: string; servicio: string | null; dias: { fecha: string; activo: boolean; asignado: number; ocupado: number }[] }[]; error?: string | null }[];
  cupos?: (number | null)[][];
  ajustes?: Record<string, number>[];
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
  /** Solo el monitoreo de capacidad de DD Lima (null sin su SQL): lo pregunta el vigía de Nexo cada minuto */
  monitoreo: (pais: Pais) => api.get<MonitoreoG12 | null>("/reportes/g12/monitoreo", { pais }),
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
  /* Lead Time: se calcula con lo guardado, sin ir a Ripley */
  leadTime: (pais: Pais) => api.get<LeadTimeG12>("/reportes/g12/lead-time", { pais }),
  configLeadTime: (pais: Pais) => api.get<LecturaConfigLeadTimeG12>("/reportes/g12/lead-time/configuracion", { pais }),
  /** Con `version`, 409 (motivo 'version') si otra persona guardó después */
  guardarConfigLeadTime: (pais: Pais, config: ConfigLeadTimeG12, version: string | null) =>
    api.put<{ configuracion: ConfigLeadTimeG12; actualizadoEn: string }>("/reportes/g12/lead-time/configuracion", config, { params: { pais, version: version ?? undefined } }),
  /* Configuración */
  configuracion: (pais: Pais) => api.get<LecturaConfigG12>("/reportes/g12/configuracion", { pais }),
  /** Con `version`, el backend comprueba que nadie guardó después (409, motivo 'version'); `forzar` guarda encima */
  guardarConfiguracion: (pais: Pais, config: ConfiguracionG12, version: string | null, forzar = false) =>
    api.put<{ actualizadoEn: string; cuadrosCambiados?: string[]; aviso?: string | null }>("/reportes/g12/configuracion", config, {
      params: { pais, version: !forzar ? (version ?? undefined) : undefined, forzar: forzar ? "true" : undefined },
    }),
  exportarConfiguracion: (pais: Pais, config: ConfiguracionG12) => descargar("POST", "/reportes/g12/configuracion/exportar", { params: { pais }, body: config }, `G12-configuracion-${pais}.xlsx`),
  importarConfiguracion: (pais: Pais, archivo: File) => {
    const datos = new FormData();
    datos.append("archivo", archivo);
    // Con el país: los grupos de Lead time van por nombre y se buscan en el suyo
    return api.subir<{ configuracion: ConfiguracionG12; errores: string[] }>("/reportes/g12/configuracion/importar", datos, { params: { pais } });
  },
  probar: (pais: Pais, componente: ClaveG12, bloque: BloqueConfigG12) => api.post<PruebaG12>("/reportes/g12/probar", { componente, bloque }, { params: { pais } }),
  ids: (pais: Pais) => api.get<{ items: number; conIds: number; sinIds: number; consultadosEn: string | null }>("/reportes/g12/ids", { pais }),
  olvidarIds: (pais: Pais) => api.post<{ olvidados: number }>("/reportes/g12/ids/olvidar", {}, { params: { pais } }),
  /* El Excel de carga del Oracle de cada persona */
  excelOracle: (pais: Pais, reemplazar = false) => descargar("POST", "/reportes/g12/oracle/excel", { params: { pais, reemplazar: reemplazar ? "true" : undefined } }, "G12-carga-oracle.xlsx"),
  claveOracle: () => api.post<{ clave: string }>("/reportes/g12/oracle/clave"),
};

/* ───────── Reporte ST (como el G12: en segundo plano, igual para todos) ───────── */

export interface DiaSt {
  fecha: string;
  activa: boolean;
  asignado: number;
  utilizado: number;
  disponible: number;
  porcentaje: number | null;
}
export interface VinculoSt {
  fecha: string;
  etiqueta: string;
  malla: string;
  dia: DiaSt | null;
}
export interface DiaRecepcionSt extends DiaSt {
  malla: string | null;
  transferencias: VinculoSt[];
}
export interface DiaTransferenciaSt extends DiaSt {
  malla: string | null;
  recepcion: VinculoSt | null;
}
export interface AgendaReporteSt<D> {
  nombre: string;
  servicio: string | null;
  dias: (D | null)[];
  error?: string;
}
export interface FechasTiendaSt {
  malla: string | null;
  transferencia: string | null;
  recepcionTeorica: string | null;
  ajuste: { tipo: "inventario" | "feriado"; desde: string; hasta: string; original: string } | null;
  despachoTeorico: string | null;
  despachoReal: string | null;
  agendaReal: string | null;
  difReal: number | null;
  ltDias: number | null;
  avisoTeorica: string | null;
  avisoReal: string | null;
}
export interface TiendaReporteSt {
  codigo: string;
  nombre: string;
  malla: { tienda: string; desfase: number; transfiere: string[] } | null;
  eventos: { nombre: string; desde: string; hasta: string }[];
  origen: { code: string | null; nombre: string } | null;
  destino: { code: string | null; nombre: string };
  recepcion: AgendaReporteSt<DiaRecepcionSt>;
  transferencia: AgendaReporteSt<DiaTransferenciaSt>;
  /** Solo en las vistas de RT y DT, armadas desde `picking` (los pickings van aparte de las tiendas del ST) */
  pickingRt?: AgendaReporteSt<DiaSt> | null;
  pickingDt?: AgendaReporteSt<DiaSt> | null;
  fechas: FechasTiendaSt;
}
export interface TotalDiaSt extends Omit<DiaSt, "activa"> {
  abiertas: number;
}
export type VistaSt = "recepcion" | "transferencia";
export type TablaPickingSt = "pickingRt" | "pickingDt";
/** Las cuatro agendas que se leen: las dos del ST y los dos pickings */
export type TablaSt = VistaSt | TablaPickingSt;
export type TotalesSt = Partial<Record<TablaSt, TotalDiaSt[]>>;
/** Un picking del reporte: sus tiendas por grupo, con sus totales */
export interface PickingReporteSt {
  grupos: { nombre: string; tiendas: { codigo: string; nombre: string; agenda: AgendaReporteSt<DiaSt> }[]; totales: TotalDiaSt[] }[];
  totales: TotalDiaSt[];
}
/** Los pickings RT y DT: aparte de las tiendas del ST, en días desde hoy */
export interface PickingsSt {
  hoy: string;
  dias: number;
  fechas: string[];
  generado: string;
  pickingRt: PickingReporteSt;
  pickingDt: PickingReporteSt;
}
/** Un día de una tienda de RT o DT: su asignado, si está activo, o los dos */
export interface CambioPickingSt {
  codigo: string;
  fecha: string;
  asignado?: number;
  activa?: boolean;
}
/** Qué se actualiza: todo, solo las tiendas del ST o solo los pickings RT y DT */
export type AlcanceSt = "todo" | "st" | "picking";
export interface ReporteSt {
  /** Las tiendas del ST: desde hoy, tantas semanas como se pidieron al actualizar */
  parametros: { pais: string; hoy: string; semanas: number; fechas: string[]; generado?: string };
  generado: string;
  /** El último cambio de días de RT o DT hecho desde el reporte, después de la última actualización */
  editado?: { en: string; por: string | null; tabla: TablaPickingSt; dias: number } | null;
  usuarioEmail: string | null;
  actualizacionId: string | null;
  malla: {
    cargada: boolean;
    base: string;
    grupo: { id: string; nombre: string } | null;
    /** Solo si los grupos de tiendas usan varios: cada uno, y de qué grupos es */
    grupos?: { id: string; nombre: string; de: string[] }[];
    archivo?: string | null;
    cargadaEn?: string;
    aviso?: string;
    eventos: { nombre: string; cargadaEn: string; tiendas: number }[];
  };
  grupos: { nombre: string; tiendas: TiendaReporteSt[]; totales: TotalesSt }[];
  totales: TotalesSt;
  /** Los pickings RT y DT, con sus propias fechas (días desde hoy); un reporte de antes no los trae así */
  picking?: PickingsSt | null;
  cobertura: { tiendas: number; fallidas: { codigo: string; agenda: string; error: string }[]; caida: boolean; idsGuardados: number; idsConsultados: number };
}
export interface ActualizacionSt {
  id: string;
  pais: string;
  /** Una actualización del reporte, o un cambio de días de RT o DT (clic derecho) */
  tipo?: "actualizacion" | "cambio";
  /** En un cambio, la tabla */
  tabla?: TablaPickingSt | null;
  estado: "en_curso" | "terminada" | "cancelada" | "abandonada" | "fallida";
  usuarioEmail: string | null;
  inicio: string;
  fin: string | null;
  hechas: number;
  total: number;
  actual: string | null;
  error: string | null;
  /** Un paso por grupo de tiendas, con cuántas lleva */
  pasos?: PasoSt[];
  resumen?: { total: number; error: number; sinDatos: number; omitidas: number } | null;
}
export interface PasoSt {
  clave: string;
  titulo: string;
  total: number;
  hechas: number;
  errores: number;
}
/** Una petición a Ripley de una actualización del Reporte ST */
export interface PeticionSt {
  orden: number;
  grupo: string;
  codigo: string;
  tienda: string;
  tipo: TablaSt | "simulacion";
  pedido: Record<string, string | number | null>;
  estado: "ok" | "sin_datos" | "omitida" | "error";
  mensaje: string | null;
  meta: { inicio: string; ms: number; ids: "guardados" | "consultados" | null } | null;
}
/** Por cada cosa de una tienda del ST: ids guardados (true), se buscan al actualizar (false) o no la tiene (null) */
export interface IdsDeTiendaSt {
  recepcion: boolean;
  transferencia: boolean | null;
  simulacion: boolean | null;
}
/** Los ids de una agenda elegida de la lista: se guardan con la configuración */
export interface IdsElegidosSt {
  codigo: string;
  tabla: TablaSt;
  ids: { scheduleId: string; capacityId?: string | null; nombre: string; servicio?: string | null; origen?: { code: string | null; nombre: string } | null; destino?: { code: string | null; nombre: string } | null };
}
export interface EstadoSt {
  /** Una actualización o un cambio de RT o DT: uno a la vez por país */
  enCurso: ActualizacionSt | null;
  /** La última actualización (los cambios no cuentan) */
  ultima: ActualizacionSt | null;
  /** El último cambio de RT o DT que terminó: para avisar cómo salió */
  cambio?: ActualizacionSt | null;
  version: string | null;
}

/* La configuración: con códigos y nombres, como el G12 (los ids de Ripley van aparte) */
export interface TiendaCfgSt {
  codigo: string;
  nombre: string;
  agendaRecepcion: string;
  origen: string;
  agendaTransferencia: string;
  region: string;
  provincia: string;
  distrito: string;
}
export interface GrupoCfgSt {
  nombre: string;
  /** Su propio grupo de Lead time (Lima y provincia, en Perú). Sin él, el general */
  grupoLeadtimeId?: string | null;
  tiendas: TiendaCfgSt[];
}
/** Una tienda de un picking: van aparte de las del ST, agrupadas por su columna «grupo» */
export interface TiendaPickingSt {
  grupo: string;
  codigo: string;
  nombre: string;
  agenda: string;
}
export interface BloqueoSt {
  codigo: string;
  tipo: "inventario" | "feriado";
  desde: string;
  hasta: string;
  nota?: string | null;
}
export interface ConfiguracionSt {
  version: 4;
  grupoLeadtimeId: string | null;
  /** La hora de corte del ST (HH:MM, en la hora del país): pasada, la venta es de mañana */
  horaCorte?: string | null;
  simulacion: { almacen: string; sku: string; metodo: string; servicio: string; canal: string } | null;
  bloqueos: BloqueoSt[];
  grupos: GrupoCfgSt[];
  pickingRt: TiendaPickingSt[];
  pickingDt: TiendaPickingSt[];
}
export interface LecturaConfigSt {
  pais: string;
  configuracion: ConfiguracionSt;
  actualizadoPor: string | null;
  actualizadoEn: string | null;
  gruposLeadtime: { id: string; nombre: string }[];
  ids: { tiendas: number; conIds: number; porConsultar: number; items?: number; guardados?: number; porTienda?: Record<string, IdsDeTiendaSt>; porPicking?: Record<TablaPickingSt, Record<string, boolean>> };
}

/* Consultar fechas por malla: la lista pegada de un Excel, y la respuesta en el mismo orden */
export type BuscarFechaSt = "transferencia" | "recepcion";
export interface FilaFechaSt {
  codigo: string;
  tienda: string | null;
  /** La fecha que se dio, ya leída */
  dada: string | null;
  /** Con qué grupo de Lead time se calculó */
  leadtime?: string | null;
  /** `otras`: las demás transferencias que llegan a esa recepción (se responde la última) */
  resultado: { fecha: string; dias: number; malla: string; etiqueta: string; otras: string[] } | null;
  /** La recepción cae en un inventario o un feriado de la tienda */
  bloqueo: { tipo: "inventario" | "feriado"; desde: string; hasta: string; pasaA: string } | null;
  error: string | null;
}
export interface ConsultaFechasSt {
  buscar: BuscarFechaSt;
  malla: { base: string; grupo: { id: string; nombre: string } | null; grupos?: { id: string; nombre: string; de: string[] }[]; aviso?: string };
  /** Cómo venían las fechas: día/mes/año o mes/día/año */
  orden: "dma" | "mda";
  filas: FilaFechaSt[];
}

export const reporteSt = {
  /** Solo calcula con la malla vinculada: no llama a Ripley */
  fechas: (pais: Pais, buscar: BuscarFechaSt, filas: { codigo: string; fecha: string }[]) =>
    api.post<ConsultaFechasSt>("/reportes/st/fechas", { buscar, filas }, { params: { pais } }),
  ver: (pais: Pais) => api.get<{ reporte: ReporteSt | null }>("/reportes/st", { pais }),
  estado: (pais: Pais) => api.get<EstadoSt>("/reportes/st/estado", { pais }),
  /** alcance: todo, solo el ST o solo RT y DT; semanas del ST y días de los pickings, desde hoy */
  actualizar: (pais: Pais, o: { alcance: AlcanceSt; semanas: number; dias: number }) =>
    api.post<ActualizacionSt>("/reportes/st/actualizaciones", {}, { params: { pais, ...o } }),
  cancelar: (pais: Pais, id: string) => api.post<unknown>(`/reportes/st/actualizaciones/${id}/cancelar`, {}, { params: { pais } }),
  configuracion: (pais: Pais) => api.get<LecturaConfigSt>("/reportes/st/configuracion", { pais }),
  /** Con `version`, el backend comprueba que nadie guardó después (409, motivo 'version'); `forzar` guarda encima */
  guardar: (pais: Pais, c: ConfiguracionSt, version: string | null, forzar = false, ids: IdsElegidosSt[] = []) =>
    api.put<{ actualizadoEn: string; grupos: number; tiendas: number; idsGuardados?: number; avisoIds?: string | null }>("/reportes/st/configuracion", ids.length ? { ...c, ids } : c, {
      params: { pais, version: !forzar ? (version ?? undefined) : undefined, forzar: forzar ? "true" : undefined },
    }),
  exportar: (pais: Pais, c: ConfiguracionSt) => descargar("POST", "/reportes/st/configuracion/exportar", { params: { pais }, body: c }, `Reporte-ST-configuracion-${pais}.xlsx`),
  importar: (pais: Pais, archivo: File) => {
    const datos = new FormData();
    datos.append("archivo", archivo);
    return api.subir<{ configuracion: ConfiguracionSt; errores: string[] }>("/reportes/st/configuracion/importar", datos, { params: { pais } });
  },
  olvidarIds: (pais: Pais) => api.post<{ olvidados: number }>("/reportes/st/ids/olvidar", {}, { params: { pais } }),
  /** Cambia días de RT o DT en Ripley; el reporte guardado se corrige con los que se cambiaron (409 si alguien actualiza) */
  editarPicking: (pais: Pais, tabla: TablaPickingSt, cambios: CambioPickingSt[]) =>
    api.put<ActualizacionSt>(
      "/reportes/st/picking",
      { tabla, cambios },
      { params: { pais } },
    ),
  /* Solicitudes: cada actualización con sus peticiones a Ripley (30 días) */
  historial: (pais: Pais, dia?: string) => api.get<ActualizacionSt[]>("/reportes/st/actualizaciones", { pais, dia }),
  actualizacion: (id: string) => api.get<{ actualizacion: ActualizacionSt; peticiones: PeticionSt[] }>(`/reportes/st/actualizaciones/${id}`),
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
  guardar: (id: string, u: UbicacionOpl, cambios: { isActive: boolean; enabledForCheckout: boolean; maxOcurrence: number; slackDays: number; cortes?: { id: number; value: string }[] }) =>
    api.put<unknown>(`/configuracion/tipo-servicio/opl/servicios/${id}`, { ...u, ...cambios }),
};

/* ───────── Configuración: rutas de despacho ─────────
 * Qué distritos reparte cada zona de un OPL: días, última milla, tamaños de
 * bulto y si está activo; se editan en la tabla y se guardan por zona.
 */

export interface TamanoBulto {
  id: string;
  nombre: string;
  code: string;
  /** Del más chico (1) al más grande; null = Free Shipping */
  orden: number | null;
}
export interface RutaDistrito {
  mainZone: string;
  mainRoute: string;
  distrito: { id: string; nombre: string };
  formato: { id: number; nombre: string } | null;
  ultimaMilla: number;
  /** 1 = lunes … 7 = domingo */
  frecuencia: number[];
  volumenMin: { id: string; nombre: string; code: string } | null;
  volumenMax: { id: string; nombre: string; code: string } | null;
  activa: boolean;
}

/** Lo que cambia de un distrito; lo que no va se queda como está en Ripley */
export interface CambioRuta {
  distrito: string;
  mainRoute?: string;
  activa?: boolean;
  frecuencia?: number[];
  ultimaMilla?: number;
  /** 1 = días, 2 = horas */
  formato?: 1 | 2;
  volumenMin?: string;
  volumenMax?: string;
  /** Cómo se veía lo que cambia (con nombres): si en Ripley ya no es así, 409 y no se guarda */
  antes?: { activa?: boolean; frecuencia?: number[]; ultimaMilla?: number; formato?: string | null; volumenMin?: string | null; volumenMax?: string | null };
}

export const rutasDespacho = {
  catalogos: (pais: Pais) => api.get<{ tamanos: TamanoBulto[]; formatos: { id: number; nombre: string }[] }>("/configuracion/rutas/catalogos", { pais }),
  buscar: (q: string, pais: Pais) => api.get<{ total: number; opls: { id: string; code: string; nombre: string }[] }>("/configuracion/rutas/buscar", { q, pais }),
  zonas: (courier: string, pais: Pais) => api.get<{ mainZone: string; nombre: string }[]>("/configuracion/rutas/zonas", { courier, pais }),
  rutas: (zonas: string[], pais: Pais) => api.get<{ total: number; activas: number; rutas: RutaDistrito[] }>("/configuracion/rutas", { zonas: zonas.join(","), pais }),
  /** Los cambios de una zona; devuelve la zona releída */
  guardar: (mainZone: string, cambios: CambioRuta[], pais: Pais) =>
    api.put<{ guardados: number; total: number; activas: number; rutas: RutaDistrito[] }>("/configuracion/rutas", { mainZone, cambios, pais }),
};

/* ───────── Herramientas: mapa de rutas ─────────
 * Las rutas de despacho de los OPL configurados, en el mapa. Una foto por país
 * que solo cambia cuando alguien pulsa «Actualizar rutas» (lo hace el servidor
 * en segundo plano, uno a la vez por país, como los reportes).
 */

export interface ZonaMapaRutas {
  mainZone: string;
  nombre: string;
}
export interface OplMapaRutas {
  code: string;
  nombre: string;
  id: string | null;
  zonas: ZonaMapaRutas[];
  /** Solo estas zonas (null = todas) */
  elegidas: string[] | null;
  /** #rrggbb, o null para el de la paleta */
  color: string | null;
  /** El id de su grupo (en `opls` de la lectura) */
  grupo?: string;
}
/** Un grupo de OPL: se agregan poco a poco y, en «Por ruta», cada persona elige cuáles ve */
export interface GrupoMapaRutas {
  /** Vacío en uno nuevo: el backend le pone uno a partir de su nombre */
  id: string;
  nombre: string;
  opls: OplMapaRutas[];
}
export interface ConfiguracionMapaRutas {
  pais: Pais;
  actualizadoPor: string | null;
  actualizadoEn: string | null;
  grupos: GrupoMapaRutas[];
  /** Todos los OPL, en orden, cada uno con su grupo */
  opls: OplMapaRutas[];
}
/** Lo que se manda al guardar */
export interface GrupoParaGuardar {
  id?: string;
  nombre: string;
  opls: { code: string; zonas: string[] | null; color: string | null }[];
}
/** Qué se mira en el mapa: en Chile, región y comuna */
export type TipoLugar = "departamento" | "provincia" | "distrito" | "region" | "comuna";
/** Los ids de Ripley guardados: con ellos se piden las rutas sin buscar otra vez el OPL ni sus zonas */
export interface ResumenIdsMapa {
  pais: Pais;
  actualizado: string | null;
  /** Qué SQL falta ejecutar para poder guardarlos; null si está todo */
  falta: string | null;
  rutas: number;
  distritos: number;
  /** Servicios de las rutas, con su agenda */
  servicios: number;
  consulta: { metodo: string; servicios: number; origenes: number } | null;
  opls: { code: string; nombre: string; id: string | null; zonas: number; rutas: number; leidoEn: string | null }[];
}
export type EventoIdsMapa =
  | { tipo: "avance"; hechas: number; total: number; actual: string }
  | { tipo: "resultado"; opls: number; cambios: string[]; errores: string[] }
  | { tipo: "error"; mensaje: string };
/** Dónde cae un distrito según el árbol de regiones de Ripley (Chile no tiene provincias) */
export interface LugarRipley {
  region: string;
  provincia: string | null;
  distrito: string;
  identifier: string;
}
/** Un distrito de una ruta de un OPL */
export interface RutaFoto {
  opl: string;
  mainZone: string;
  mainRoute: string;
  /** El id del distrito en Ripley (la clave de `lugares`) */
  distrito: string;
  nombre: string;
  activa: boolean;
  /** 1 = lunes … 7 = domingo */
  frecuencia: number[];
  ultimaMilla: number;
  formato: string | null;
  volumenMin: string | null;
  volumenMax: string | null;
  /** Los tipos de servicio de su ruta (SE, ST…), si se pudieron cruzar */
  servicios: string[];
}
export interface OplFoto {
  code: string;
  nombre: string;
  color: string | null;
  zonas: ZonaMapaRutas[];
  leidoEn: string | null;
  error: string | null;
  /** Fuera de la configuración: solo en la lectura de una persona (fotos viejas pueden traerlo; no cuenta) */
  buscado?: boolean;
}
/** Lo que una persona lee de un OPL en «Por OPL»: solo para ella */
export interface ConsultaOplMapa {
  opl: OplFoto;
  lugares: Record<string, LugarRipley>;
  rutas: RutaFoto[];
  avisos: string[];
}
export type EventoConsultaMapa =
  | { tipo: "avance"; hechas: number; total: number; actual: string }
  | ({ tipo: "resultado" } & ConsultaOplMapa)
  | { tipo: "error"; mensaje: string };
export interface FotoMapaRutas {
  pais: Pais;
  generado: string;
  usuarioEmail: string | null;
  actualizacionId: string | null;
  opls: OplFoto[];
  lugares: Record<string, LugarRipley>;
  rutas: RutaFoto[];
  avisos: string[];
}
export interface ActualizacionMapaRutas {
  id: string;
  pais: Pais;
  estado: "en_curso" | "terminada" | "cancelada" | "abandonada" | "fallida";
  usuarioEmail: string | null;
  inicio: string;
  fin: string | null;
  latido: string | null;
  hechas: number;
  total: number;
  actual: string | null;
  error: string | null;
  /** Un paso por OPL, contando zonas (el panel los junta por grupo) */
  pasos: { clave: string; titulo: string; total: number; hechas: number; errores: number }[];
  /** Un OPL, unos grupos o todo el país (los dos null) */
  parametros: { opl: string | null; grupos?: { id: string; nombre: string }[] | null } | null;
}
export interface EstadoMapaRutas {
  enCurso: ActualizacionMapaRutas | null;
  ultima: ActualizacionMapaRutas | null;
  /** Cuándo se generó la foto: si cambia, se vuelve a pedir */
  version: string | null;
  otroReporte: OtroReporteEnCurso | null;
}

export const mapaRutas = {
  foto: (pais: Pais) => api.get<{ foto: FotoMapaRutas | null }>("/mapa-rutas", { pais }),
  estado: (pais: Pais) => api.get<EstadoMapaRutas>("/mapa-rutas/estado", { pais }),
  configuracion: (pais: Pais) => api.get<ConfiguracionMapaRutas>("/mapa-rutas/configuracion", { pais }),
  /** Con `version`, 409 (motivo 'version') si otra persona guardó después; `forzar` guarda encima */
  guardar: (pais: Pais, grupos: GrupoParaGuardar[], version: string | null, forzar = false) =>
    api.put<ConfiguracionMapaRutas>("/mapa-rutas/configuracion", { pais, grupos, ...(version ? { version } : {}), ...(forzar ? { forzar } : {}) }),
  /** Un .xlsx con la configuración del editor y todos los ids guardados */
  exportar: (pais: Pais, grupos: GrupoMapaRutas[]) => descargar("POST", "/mapa-rutas/configuracion/exportar", { params: { pais }, body: { grupos } }, `configuracion-mapa-rutas-${pais}.xlsx`),
  /** Lo lee y lo comprueba, sin guardar; un grupo nuevo llega con el id vacío */
  importar: (pais: Pais, archivo: File) => {
    const datos = new FormData();
    datos.append("archivo", archivo);
    return api.subir<{ grupos: GrupoMapaRutas[]; errores: string[] }>("/mapa-rutas/configuracion/importar", datos, { params: { pais } });
  },
  /** Un .xlsx con las rutas guardadas que llegan a un lugar: sus distritos (ids de Ripley), de estos OPL */
  exportarLugar: (pais: Pais, lugar: { tipo: TipoLugar; nombre: string; distritos: string[]; opls: string[] }) =>
    descargar("POST", "/mapa-rutas/rutas/exportar", { params: { pais }, body: lugar }, `rutas-${lugar.tipo}-${pais}.xlsx`),
  /**
   * Guarda en Ripley los cambios de una zona y los pasa a las rutas de todos. Devuelve la zona releída;
   * 409 (motivo 'ruta', con `rutas` como están ahora) si alguien cambió lo mismo mientras tanto
   */
  guardarRutas: (pais: Pais, mainZone: string, cambios: CambioRuta[]) => api.put<{ guardados: number; rutas: RutaDistrito[] }>("/mapa-rutas/rutas", { pais, mainZone, cambios }),
  ids: (pais: Pais) => api.get<ResumenIdsMapa>("/mapa-rutas/ids", { pais }),
  /** Vuelve a buscar en Ripley los ids de todos los OPL del mapa o de uno, contando el avance (flujo NDJSON) */
  actualizarIds: (pais: Pais, opl: string | null) => leerFlujo<EventoIdsMapa>("/mapa-rutas/ids/actualizar", { pais, ...(opl ? { opl } : {}) }),
  /** Las rutas guardadas (en vivo para todos): todo el país, unos grupos o un OPL de la configuración */
  actualizar: (pais: Pais, que: { opl?: string; grupos?: string[] } = {}) =>
    api.post<ActualizacionMapaRutas>("/mapa-rutas/actualizaciones", {}, { params: { pais, ...(que.opl ? { opl: que.opl } : {}), ...(que.grupos?.length ? { grupos: que.grupos.join(",") } : {}) } }),
  /** «Por OPL»: lee un OPL solo para quien lo pide, contando el avance (flujo NDJSON) */
  consultar: (pais: Pais, opl: string, signal?: AbortSignal) => leerFlujo<EventoConsultaMapa>("/mapa-rutas/consultas", { pais, opl }, signal),
  cancelar: (pais: Pais, id: string) => api.post<unknown>(`/mapa-rutas/actualizaciones/${id}/cancelar`, {}, { params: { pais } }),
};

/* ───────── Herramientas: simulación ─────────
 * Cuándo llegaría un pedido: los catálogos para armarlo y la simulación de
 * Ripley ya aplanada por el backend (un resultado por tipo de servicio y, en
 * cada uno, sus opciones con las reglas del cálculo y el recorrido).
 */

export interface MetodoEntrega {
  code: string;
  nombre: string;
  servicios: { code: string; nombre: string }[];
}
export interface LugarSimulacion {
  id: string;
  nombre: string;
  code: string;
}
/** Un tramo del recorrido, tal como lo manda Ripley */
export interface TramoSimulacion {
  sequence: number;
  warehouse: string;
  warehouseName: string;
  destinationNode: string;
  destinationName: string;
  planningPickingDate: string | null;
  transferToOPLDate: string | null;
  pickingDate: string | null;
  transferDate: string | null;
  receptionDate: string | null;
  dispatchDay: string | null;
}
export interface OpcionSimulacion {
  courier: string;
  almacen: string;
  horaCorte: string | null;
  fechaVenta: string | null;
  fechaEntrega: string | null;
  tamano: string | null;
  bultos: number | null;
  diasTotales: number;
  pasos: PasoSimulacionG12[];
  recorrido: TramoSimulacion[];
}
export interface ResultadoSimulacion {
  parametros: { pais: string; deliveryMethod: string; typeOfServiceCode: string | null; fecha: string; hora: string; distrito: string; almacen: string | null; pickupStoreCode: string };
  deliveryMethod: string | null;
  productos: { sku: number; description: string; sizeName: string; department: string }[];
  resultados: { typeOfService: string; agenda: string | null; zona: string | null; opciones: OpcionSimulacion[] }[];
  errores: unknown[];
  skusEnListaNegra: unknown[];
  mensaje: string;
}
export interface PedidoSimulacion {
  pais: Pais;
  deliveryMethod: string;
  /** Sin él, Ripley devuelve todos los tipos de servicio del método */
  typeOfServiceCode?: string;
  /** Sin él, Ripley decide de dónde sale el stock */
  warehouseId?: string;
  courierId: string;
  regionId: string;
  communeId: string;
  products: { sku: number; quantity: number }[];
  /** DD/MM/YYYY */
  date?: string;
  /** HH:MM */
  hour?: string;
}

export const simulacion = {
  metodos: (pais: Pais) => api.get<MetodoEntrega[]>("/simulacion/metodos-entrega", { pais }),
  almacenes: (q: string, pais: Pais) => api.get<{ id: string; code: string; nombre: string }[]>("/simulacion/almacenes", { q, pais }),
  opl: (q: string, pais: Pais) => api.get<{ id: string; code: string; nombre: string }[]>("/simulacion/opl", { q, pais }),
  regiones: (pais: Pais) => api.get<LugarSimulacion[]>("/simulacion/regiones", { pais }),
  provincias: (regionId: string, pais: Pais) => api.get<LugarSimulacion[]>("/simulacion/provincias", { regionId, pais }),
  /** Sin provincia, todos los de la región: en Chile, sus comunas */
  distritos: (regionId: string, provinciaId: string | null, pais: Pais) => api.get<LugarSimulacion[]>("/simulacion/distritos", { regionId, provinciaId, pais }),
  sku: (q: string, pais: Pais) => api.get<{ sku: number; nombre: string; descripcion: string }[]>("/simulacion/sku", { q, pais }),
  simular: (pedido: PedidoSimulacion) => api.post<ResultadoSimulacion>("/simulacion/simular", pedido),
};

/* ───────── Herramientas: atajos ─────────
 * Tandas de consulta guardadas: un atajo agrupa bloques (cada uno de una
 * operación) y cada bloque sus ítems. Solo consultan; ejecutar no cambia nada
 * en Ripley. Retirar no borra: lo apaga y se puede reactivar.
 */

export type TipoBloque = "picking" | "recepcion" | "despacho" | "opl" | "masivo" | "transferencia" | "simulacion";
/** Un ítem tal como sale de su tabla: columnas en snake_case */
export interface ItemAtajo {
  id: number;
  orden: number;
  nota: string | null;
  [columna: string]: unknown;
}
export interface BloqueAtajo {
  id: string;
  orden: number;
  tipo: TipoBloque;
  accion: "consultar";
  nota: string | null;
  items?: ItemAtajo[];
}
export interface Atajo {
  id: string;
  nombre: string;
  descripcion: string | null;
  activa: boolean;
  creado_por: string | null;
  creado_en: string;
  actualizado_en: string;
  bloques?: BloqueAtajo[];
  tipos?: TipoBloque[];
}
/** Lo que se manda al crear o editar: los campos de cada ítem en camelCase */
export interface BloqueNuevo {
  tipo: TipoBloque;
  accion: "consultar";
  nota?: string;
  items: { nota?: string; campos: Record<string, unknown> }[];
}
export interface EjecucionAtajo {
  atajo: string;
  bloques: { orden: number; tipo: TipoBloque; accion: string; nota: string | null; error?: string; items: { orden: number; nota: string | null; resultado?: unknown; error?: string }[] }[];
  resumen: { items: number; correctas: number; fallidas: number };
}

export const atajos = {
  listar: (incluirInactivas: boolean) => api.get<Atajo[]>("/configuracion/atajos", incluirInactivas ? { incluirInactivas: "true" } : {}),
  obtener: (id: string) => api.get<Atajo>(`/configuracion/atajos/${id}`),
  crear: (cuerpo: { nombre: string; descripcion?: string; bloques: BloqueNuevo[] }) => api.post<Atajo>("/configuracion/atajos", cuerpo),
  editar: (id: string, cuerpo: { nombre?: string; descripcion?: string | null; bloques?: BloqueNuevo[]; activa?: boolean }) => api.put<Atajo>(`/configuracion/atajos/${id}`, cuerpo),
  retirar: (id: string) => api.delete<{ id: string; nombre: string; activa: false }>(`/configuracion/atajos/${id}`),
  /** Solo consulta. Con `soloPrimeras`, los N primeros ítems de cada bloque (para probar) */
  ejecutar: (id: string, soloPrimeras?: number) => api.post<EjecucionAtajo>(`/configuracion/atajos/${id}/ejecutar`, {}, soloPrimeras ? { params: { soloPrimeras } } : {}),
};

/* ───────── Herramientas: lead time ─────────
 * Los grupos de cada país. Un grupo lleva matrices (por tienda, como «Matriz
 * ST») o mallas (una por OPL y flujo, como «BT Provincia»), con su base
 * (Regular en Perú, Valle en Chile) y sus eventos con vigencia.
 */

export type TipoGrupoLt = "matriz" | "malla";
export type DiaLt = "L" | "M" | "W" | "J" | "V" | "S" | "D";
/** Las etapas de una matriz; «otro» es un bloque que se guarda y no cuenta */
export type EtapaLt = "venta" | "picking" | "transferencia" | "recepcion" | "despacho" | "otro";
/** Una etapa de un día de venta: su día y los días desde la venta */
export interface TramoLt {
  etapa: EtapaLt;
  dia: DiaLt;
  dias: number;
}
export interface EventoLt {
  nombre: string;
  cargadoEn?: string;
  archivo?: string | null;
  codigos?: number;
  conVigencia: number;
  desde?: string | null;
  hasta?: string | null;
}
export interface GrupoLt {
  id: string;
  pais: string;
  nombre: string;
  descripcion: string | null;
  tipo: TipoGrupoLt;
  /** Solo matrices: sus etapas en orden; `null` (o sin venir) es la de siempre */
  etapas?: EtapaLt[] | null;
  base: { nombre: string; cargadoEn: string; archivo: string | null; codigos: number } | null;
  eventos: EventoLt[];
  aviso?: string;
}
export interface Vigencia {
  desde: string;
  hasta: string;
}
/** Una tienda de una matriz, ya interpretada: qué pasa con lo vendido cada día */
export interface TiendaLt {
  codigo: string;
  tienda: string;
  desfase: number;
  /** Los tres bloques de una estructura de tres etapas, por su posición */
  transferencia: (string | null)[];
  intermedio: (string | null)[];
  recepcion: (string | null)[];
  /** Con más o menos de tres etapas: siete celdas por etapa */
  celdas?: (string | null)[][];
  /** Las etapas con las que se interpretó */
  etapas?: EtapaLt[];
  ventas: { venta: DiaLt; transfiere: DiaLt; etiqueta: string; recepciona: DiaLt; despacha: DiaLt; diasHastaTransferencia: number; diasHastaRecepcion: number; diasHastaDespacho: number; porEtapa?: TramoLt[] }[];
  ignoradas: { dia: DiaLt; etiqueta: string }[];
  vigencia?: Vigencia | null;
}
/** Una malla de OPL y flujo: los días de cada venta (tránsito, recojo y despacho, contados desde la venta) */
export interface OplLt {
  codigo: string;
  opl: string;
  servicio: string;
  nombre: string;
  dias: ({ transito: number | null; recojo: number | null; despacho: number } | null)[];
  ventas: ({ venta: DiaLt; segun: DiaLt; transita: DiaLt | null; recoge: DiaLt | null; despacha: DiaLt; diasHastaDespacho: number } | null)[];
  vigencia?: Vigencia | null;
}
export interface VersionLt {
  nombre: string;
  cargadoEn: string;
  cargadoPor: string | null;
  archivo: string | null;
  avisos?: string[];
  /** Solo matrices con estructura: las etapas con las que se lee */
  etapas?: EtapaLt[];
  tiendas?: TiendaLt[];
  opls?: OplLt[];
}
export interface FilaLeadTime {
  codigo: string;
  nombre: string | null;
  opl?: string;
  servicio?: string;
  usada?: string;
  transferencia?: string | null;
  recepcion?: string | null;
  /** En las matrices: la fecha de cada etapa que cuenta */
  porEtapa?: { etapa: EtapaLt; dia: DiaLt; fecha: string }[];
  transito?: string | null;
  recojo?: string | null;
  despacho?: string;
  diasHastaDespacho?: number;
  error?: string;
}
/** Lo que se manda al crear o editar un grupo; `etapas` solo en matrices (`null`: la de siempre) */
export interface CuerpoGrupoLt {
  nombre: string;
  descripcion: string;
  tipo: TipoGrupoLt;
  etapas?: EtapaLt[] | null;
}
/** Qué versión se mira: la base (sin nada) o un evento por su nombre */
export type QueVersion = { tipo: "evento"; nombre: string } | Record<string, never>;

export const leadTime = {
  grupos: (pais: Pais) => api.get<{ pais: string; base: string; grupos: GrupoLt[] }>("/grupos-leadtime", { pais }),
  crear: (pais: Pais, g: CuerpoGrupoLt) => api.post<GrupoLt>("/grupos-leadtime", g, { params: { pais } }),
  editar: (id: string, g: CuerpoGrupoLt) => api.put<GrupoLt>(`/grupos-leadtime/${id}`, g),
  borrar: (id: string) => api.delete<{ id: string; borrado: true }>(`/grupos-leadtime/${id}`),
  eventos: (id: string) => api.get<EventoLt[]>(`/grupos-leadtime/${id}/eventos`),
  version: (id: string, que: QueVersion) => api.get<{ malla: VersionLt | null }>(`/grupos-leadtime/${id}/version`, que),
  calcularCodigo: (id: string, codigo: string, fecha: string, que: QueVersion) => api.get<Record<string, unknown> & { porEtapa?: FilaLeadTime["porEtapa"] }>(`/grupos-leadtime/${id}/calcular`, { codigo, fecha, ...que }),
  leadTime: (id: string, fecha: string) => api.get<{ fecha: string; filas: FilaLeadTime[]; resumen: { calculados: number; minimo: number | null; maximo: number | null } }>(`/grupos-leadtime/${id}/lead-time`, { fecha }),
  guardarVigencias: (id: string, nombre: string, vigencias: ({ codigo: string } & Vigencia)[]) => api.put<unknown>(`/grupos-leadtime/${id}/vigencias`, { vigencias }, { params: { nombre } }),
  retirarEvento: (id: string, nombre: string) => api.delete<unknown>(`/grupos-leadtime/${id}/eventos`, { nombre }),
  /** La plantilla vacía, o lo cargado (con `conDatos`) en ese formato */
  plantilla: (id: string, conDatos: boolean, que: QueVersion) => descargar("GET", `/grupos-leadtime/${id}/plantilla`, { params: conDatos ? { conDatos: "true", ...que } : {} }),
  /** Carga la versión entera; en un evento, `vigencia` se la da a todos los códigos del archivo */
  cargar: (id: string, archivo: File, que: QueVersion, vigencia?: Vigencia) => {
    const form = new FormData();
    form.append("archivo", archivo);
    return api.subir<{ tipo: "base" | "evento"; nombre: string; tiendas?: number; opls?: number; codigos: string[]; avisos?: string[]; vigencia?: Vigencia }>(`/grupos-leadtime/${id}/version`, form, { params: { ...que, ...(vigencia ?? {}) } });
  },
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

/** La apariencia de Nexo para todos (lib/apariencia.ts). Leerla no pide sesión: la lleva también la entrada */
export const apariencia = {
  leer: () => api.get<{ apariencia: string }>("/apariencia", undefined, { publica: true }),
  /** Solo un desarrollador: a los demás el backend les responde 403 */
  cambiar: (nueva: string) => api.put<{ apariencia: string }>("/apariencia", { apariencia: nueva }),
};

/** Lo único que se sabe de un token: si está y desde cuándo. Su valor nunca vuelve del backend */
export interface EstadoTokenRipley {
  pais: Pais;
  configurado: boolean;
  actualizadoEn: string | null;
  /** Cuándo vence, si el propio token lo dice; si no, null */
  venceEn?: string | null;
}

export const tokenRipley = {
  estado: () => api.get<EstadoTokenRipley[]>("/configuracion/token-ripley/estado"),
  /** El token va en el cuerpo, nunca en la URL */
  guardar: (pais: Pais, token: string) => api.post<EstadoTokenRipley>("/configuracion/token-ripley", { pais, token }),
  eliminar: (pais: Pais) => api.delete<{ mensaje: string }>("/configuracion/token-ripley", { pais }),
};

/* ───────── Tablero de tareas del equipo ───────── */

export type EstadoTarea = "pendiente" | "en_curso" | "en_revision" | "hecha";
export type PrioridadTarea = "baja" | "media" | "alta";

export interface Integrante {
  id: string;
  nombre: string;
}

export interface Tarea {
  id: string;
  titulo: string;
  descripcion: string | null;
  estado: EstadoTarea;
  prioridad: PrioridadTarea;
  responsable: Integrante | null;
  fechaLimite: string | null;
  /** Tiene fecha límite, ya pasó y no está hecha */
  vencida: boolean;
  completadaEn: string | null;
  creadoPor: string;
  creadoEn: string;
  actualizadoEn: string;
}

export interface Tablero {
  columnas: { estado: EstadoTarea; titulo: string; tareas: Tarea[] }[];
  equipo: Integrante[];
  resumen: { total: number; vencidas: number; porEstado: Record<EstadoTarea, number> };
}

export interface CuerpoTarea {
  titulo: string;
  descripcion?: string | null;
  estado?: EstadoTarea;
  prioridad?: PrioridadTarea;
  responsableId?: string | null;
  fechaLimite?: string | null;
}

export const tareas = {
  /** `responsable`: un id, o "sin" para las que no tienen */
  tablero: (responsable?: string) => api.get<Tablero>("/tareas", responsable ? { responsable } : {}),
  crear: (t: CuerpoTarea) => api.post<Tarea>("/tareas", t),
  editar: (id: string, t: Partial<CuerpoTarea>) => api.put<Tarea>(`/tareas/${id}`, t),
  mover: (id: string, estado: EstadoTarea) => api.put<Tarea>(`/tareas/${id}/estado`, { estado }),
  borrar: (id: string) => api.delete<{ borrada: true; id: string; titulo: string }>(`/tareas/${id}`),
};
