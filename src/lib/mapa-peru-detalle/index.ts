/*
 * El detalle del mapa del Perú, un archivo por departamento: el trazo de sus
 * provincias y el de sus distritos. Pesa, así que cada departamento se carga
 * aparte la primera vez que se abre. La provincia de Lima y el Callao no traen
 * distritos aquí: los tiene mapa-lima-distritos.ts, con más detalle.
 *
 * Fuentes de los límites:
 *  - Provincias: geoBoundaries (wmgeolab), PER ADM2, datos del Instituto
 *    Geográfico Nacional (IGN) y OCHA ROLAC; licencia CC BY 3.0 IGO —
 *    https://www.geoboundaries.org
 *  - Distritos: límites distritales del INEI 2025 (capa
 *    «Distritos_INEI_2025_IDE_2024» publicada por el PNUD) —
 *    https://geosmarthosting.undp.org
 *  - Nombres con tilde: jmcastagnetto/ubigeo-peru-aumentado, licencia MIT —
 *    https://github.com/jmcastagnetto/ubigeo-peru-aumentado
 * Lo genera un script; no se edita a mano.
 */

export interface TrazoProvincia {
  nombre: string;
  d: string;
  /** Dónde va su nombre (el punto de dentro más alejado del borde) */
  x: number;
  y: number;
  area: number;
}

export interface TrazoDistrito extends TrazoProvincia {
  /** El nombre de su provincia, como en TrazoProvincia */
  provincia: string;
}

export interface DetalleDepartamento {
  PROVINCIAS: TrazoProvincia[];
  DISTRITOS: TrazoDistrito[];
}

/** Por el departamento en mayúsculas y sin tildes, como en PROVINCIAS_PE (LA LIBERTAD) */
export const CARGAR_DETALLE: Record<string, () => Promise<DetalleDepartamento>> = {
  "AMAZONAS": () => import("./amazonas"),
  "ANCASH": () => import("./ancash"),
  "APURIMAC": () => import("./apurimac"),
  "AREQUIPA": () => import("./arequipa"),
  "AYACUCHO": () => import("./ayacucho"),
  "CAJAMARCA": () => import("./cajamarca"),
  "CALLAO": () => import("./callao"),
  "CUSCO": () => import("./cusco"),
  "HUANCAVELICA": () => import("./huancavelica"),
  "HUANUCO": () => import("./huanuco"),
  "ICA": () => import("./ica"),
  "JUNIN": () => import("./junin"),
  "LA LIBERTAD": () => import("./la-libertad"),
  "LAMBAYEQUE": () => import("./lambayeque"),
  "LIMA": () => import("./lima"),
  "LORETO": () => import("./loreto"),
  "MADRE DE DIOS": () => import("./madre-de-dios"),
  "MOQUEGUA": () => import("./moquegua"),
  "PASCO": () => import("./pasco"),
  "PIURA": () => import("./piura"),
  "PUNO": () => import("./puno"),
  "SAN MARTIN": () => import("./san-martin"),
  "TACNA": () => import("./tacna"),
  "TUMBES": () => import("./tumbes"),
  "UCAYALI": () => import("./ucayali"),
};
