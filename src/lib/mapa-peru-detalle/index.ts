/*
 * El detalle del mapa del Perú. Pesa, así que se carga aparte:
 *  - provincias.ts: el trazo de todas las provincias, la primera vez que se abre
 *    un departamento (las de los vecinos también se dibujan, para que sus
 *    límites coincidan con los del departamento abierto);
 *  - un archivo por departamento con el trazo de sus distritos.
 * La provincia de Lima y el Callao no traen distritos aquí: los tiene
 * mapa-lima-distritos.ts, con más detalle.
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

interface Trazo {
  nombre: string;
  d: string;
  /** Dónde va su nombre (el punto de dentro más alejado del borde) */
  x: number;
  y: number;
  area: number;
}

export interface TrazoProvincia extends Trazo {
  /** En mayúsculas y sin tildes, como en PROVINCIAS_PE (LA LIBERTAD) */
  departamento: string;
}

export interface TrazoDistrito extends Trazo {
  /** El nombre de su provincia, como en TrazoProvincia */
  provincia: string;
}

/** Todas las provincias del Perú, cada una simplificada para verla con su departamento acercado */
export const CARGAR_PROVINCIAS = (): Promise<{ PROVINCIAS: TrazoProvincia[] }> => import("./provincias");

/** Los distritos de cada departamento, por el departamento como en TrazoProvincia */
export const CARGAR_DISTRITOS: Record<string, () => Promise<{ DISTRITOS: TrazoDistrito[] }>> = {
  "AMAZONAS": () => import("./amazonas"),
  "ANCASH": () => import("./ancash"),
  "APURIMAC": () => import("./apurimac"),
  "AREQUIPA": () => import("./arequipa"),
  "AYACUCHO": () => import("./ayacucho"),
  "CAJAMARCA": () => import("./cajamarca"),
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
