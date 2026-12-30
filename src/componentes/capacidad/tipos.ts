import type { ReactNode } from "react";

/** Un día de una agenda, igual para las cuatro capacidades */
export interface Dia {
  /** Lo que lo identifica al guardarlo (el ISO de Ripley, o DD-MM-YYYY en despacho) */
  clave: string;
  fecha: Date;
  activo: boolean;
  asignado: number;
  ocupado: number;
}

export interface Cambio {
  asignado: number;
  activo: boolean;
}

/** Lo cambiado en un día y aún sin guardar; el texto, tal como se escribe */
export interface Borrador {
  texto: string;
  activo: boolean;
}

export interface DatoResumen {
  titulo: string;
  valor: ReactNode;
  /** Se pinta como identificador (más pequeño) */
  id?: boolean;
  /** Un valor por día de la semana: va en el resumen, con las mini semanas */
  semana?: boolean;
}

/** Lo que devuelve una consulta: los días, el resumen de la agenda y cómo se guarda un día */
export interface AgendaCargada {
  /** Para los avisos: «Picking, jue 26» */
  titulo: string;
  nombreArchivo: string;
  dias: Dia[];
  resumen: DatoResumen[];
  aviso?: string;
  guardar: (dia: Dia, cambio: Cambio) => Promise<void>;
}

export const pctDe = (d: Pick<Dia, "asignado" | "ocupado">) => (d.asignado ? Math.round((d.ocupado / d.asignado) * 100) : 0);
