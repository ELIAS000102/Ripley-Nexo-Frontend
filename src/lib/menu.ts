import type { NombreIcono } from "@/componentes/icono";

/** El menú lateral. `pendiente`: aún no está hecho en este panel (sigue en el de prueba) */
export interface ItemMenu {
  ruta: string;
  titulo: string;
  icono: NombreIcono;
  pendiente?: boolean;
  /** La página no depende del país: la barra no enseña Perú/Chile */
  sinPais?: boolean;
}
export interface GrupoMenu {
  titulo: string;
  pendiente?: boolean;
  items: ItemMenu[];
}

export const MENU: GrupoMenu[] = [
  {
    titulo: "Capacidades",
    items: [
      { ruta: "/picking", titulo: "Picking", icono: "almacen" },
      { ruta: "/despacho", titulo: "Despacho", icono: "camion" },
      { ruta: "/recepcion", titulo: "Recepción", icono: "paquete" },
      { ruta: "/transferencia", titulo: "Transferencia", icono: "transferir" },
    ],
  },
  {
    titulo: "Reportes",
    items: [
      { ruta: "/reportes/cds", titulo: "Centros de distribución", icono: "grafico" },
      { ruta: "/reportes/st", titulo: "Reporte ST", icono: "tabla" },
      { ruta: "/reportes/g12", titulo: "G12", icono: "calendario" },
    ],
  },
  {
    titulo: "Configuración",
    items: [
      { ruta: "/configuracion/servicios", titulo: "Servicios por OPL", icono: "deslizadores" },
      { ruta: "/configuracion/masivo", titulo: "Activación masiva", icono: "interruptor" },
      { ruta: "/configuracion/relaciones", titulo: "Transferencias", icono: "ruta" },
    ],
  },
  {
    titulo: "Herramientas",
    items: [
      { ruta: "/herramientas/simulacion", titulo: "Simulación", icono: "simular" },
      { ruta: "/herramientas/leadtime", titulo: "Lead time", icono: "reloj_arena" },
      { ruta: "/herramientas/atajos", titulo: "Atajos", icono: "rayo", sinPais: true },
      { ruta: "/herramientas/tareas", titulo: "Tablero de tareas", icono: "grupo", sinPais: true },
    ],
  },
  { titulo: "Nora", items: [{ ruta: "/nora", titulo: "Chat con Nora", icono: "chat" }] },
  { titulo: "Cuenta", items: [{ ruta: "/ajustes", titulo: "Ajustes", icono: "ajustes", sinPais: true }] },
];

/** Páginas que no salen en el menú (se llega a ellas por otro sitio) pero sí en la miga de arriba */
const FUERA_DEL_MENU: GrupoMenu[] = [{ titulo: "Cuenta", items: [{ ruta: "/notificaciones", titulo: "Notificaciones", icono: "campana", sinPais: true }] }];

export function buscarEnMenu(ruta: string) {
  for (const g of [...MENU, ...FUERA_DEL_MENU]) {
    const item = g.items.find((i) => i.ruta === ruta);
    if (item) return { grupo: g, item, pendiente: !!(g.pendiente || item.pendiente) };
  }
  return null;
}
