import { DEPARTAMENTOS, PROVINCIAS, VISTA, proyectar } from "@/lib/mapa-peru";

/*
 * El fondo de la entrada: el mapa de Perú por departamentos y provincias, con
 * las tiendas Ripley de provincia que lista el G12 («Pickup in store –
 * Provincia» y «Ship from store») abastecidas desde el CD Villa El Salvador.
 *
 * Cada tienda tiene su ruta directa desde el CD; los arcos se abren en
 * abanico (curvaturas distintas y un anillo de salida) para no montarse uno
 * sobre otro, e Iquitos va por vía aérea. Por cada ruta viaja un envío (una
 * estela con su cabeza), salen escalonados, y cada tienda late cuando le llega.
 */

type Lado = "izq" | "der";
interface Lugar {
  nombre: string;
  lon: number;
  lat: number;
  lado: Lado;
}

const CD: Lugar = { nombre: "CD Villa El Salvador", lon: -76.94, lat: -12.21, lado: "izq" };
const L = {
  piura: { nombre: "Piura", lon: -80.63, lat: -5.19, lado: "izq" },
  chiclayo: { nombre: "Chiclayo", lon: -79.84, lat: -6.77, lado: "izq" },
  cajamarca: { nombre: "Cajamarca", lon: -78.51, lat: -7.16, lado: "der" },
  trujillo: { nombre: "Trujillo", lon: -79.03, lat: -8.11, lado: "izq" },
  chimbote: { nombre: "Chimbote", lon: -78.59, lat: -9.07, lado: "izq" },
  iquitos: { nombre: "Iquitos", lon: -73.25, lat: -3.75, lado: "der" },
  pucallpa: { nombre: "Pucallpa", lon: -74.55, lat: -8.38, lado: "der" },
  huancayo: { nombre: "Huancayo", lon: -75.21, lat: -12.07, lado: "der" },
  ica: { nombre: "Ica", lon: -75.73, lat: -14.07, lado: "izq" },
  arequipa: { nombre: "Arequipa", lon: -71.54, lat: -16.41, lado: "izq" },
  juliaca: { nombre: "Juliaca", lon: -70.13, lat: -15.5, lado: "der" },
} satisfies Record<string, Lugar>;

/** Cada tienda recibe su ruta directa desde el CD */
interface Ruta {
  lugar: Lugar;
  /**
   * Curvatura del arco (el signo dice hacia qué lado se arquea). Las tiendas en
   * la misma dirección (la costa norte, Arequipa y Juliaca) se arquean hacia
   * lados distintos y más cuanto más lejos están: así los arcos se abren en
   * abanico en vez de montarse uno sobre otro.
   */
  curva: number;
  aereo?: boolean;
}

const CICLO = 8;
const RUTAS: Ruta[] = [
  { lugar: L.chimbote, curva: -0.08 },
  { lugar: L.trujillo, curva: -0.16 },
  { lugar: L.chiclayo, curva: -0.24 },
  { lugar: L.piura, curva: -0.32 },
  { lugar: L.cajamarca, curva: 0.16 },
  { lugar: L.iquitos, curva: -0.14, aereo: true },
  { lugar: L.pucallpa, curva: 0.12 },
  { lugar: L.huancayo, curva: -0.3 },
  { lugar: L.ica, curva: 0.22 },
  { lugar: L.arequipa, curva: 0.16 },
  { lugar: L.juliaca, curva: -0.12 },
];
const TIENDAS: Lugar[] = Object.values(L);

type P = [number, number];
const pt = (l: Lugar): P => proyectar(l.lon, l.lat);

/** El punto de control de una curva suave entre a y b */
const control = ([x1, y1]: P, [x2, y2]: P, k: number): P => [(x1 + x2) / 2 - (y2 - y1) * k, (y1 + y2) / 2 + (x2 - x1) * k];

/** El envío recorre su arco en el 70 % del ciclo (ver mp-cabeza en estilos.css) */
const VIAJE = 0.7;
const ARRANQUE = 2.4;
/** Radio del anillo alrededor del CD del que salen los arcos (no del mismo punto) */
const ANILLO = 10;

/** El arco de una ruta y cuándo sale su envío: los envíos se reparten en el ciclo, alternando zonas */
function armar(r: Ruta, i: number) {
  const a = pt(CD), b = pt(r.lugar);
  const q = control(a, b, r.curva);
  const dx = q[0] - a[0], dy = q[1] - a[1], n = Math.hypot(dx, dy) || 1;
  const s: P = [a[0] + (dx / n) * ANILLO, a[1] + (dy / n) * ANILLO];
  const f = (v: number) => v.toFixed(1);
  const orden = (i * 4) % RUTAS.length;
  return { id: r.lugar.nombre, aereo: !!r.aereo, d: `M${f(s[0])},${f(s[1])} Q${f(q[0])},${f(q[1])} ${f(b[0])},${f(b[1])}`, inicio: (orden * CICLO) / RUTAS.length };
}

export function MapaPeru() {
  const cd = pt(CD);
  const corredores = RUTAS.map(armar);
  // Cuándo le llega a cada tienda su envío (segundos dentro del ciclo)
  const llegada = new Map(RUTAS.map((r, i) => [r.lugar.nombre, corredores[i].inicio + VIAJE * CICLO]));

  return (
    <svg className="mapa-peru" viewBox={`0 0 ${VISTA.ancho} ${VISTA.alto}`} preserveAspectRatio="xMinYMid meet" aria-hidden="true" style={{ ["--mp-ciclo" as string]: `${CICLO}s` }}>
      <g className="mp-pais">
        {DEPARTAMENTOS.map((d, i) => (
          <path key={d.nombre} className="mp-dep" d={d.d} pathLength={1} style={{ animationDelay: `${(i % 9) * 0.07}s` }} />
        ))}
        <path className="mp-prov" d={PROVINCIAS} />
        {DEPARTAMENTOS.map((d) => (
          <text key={d.nombre} className="mp-dep-nombre" x={d.x} y={d.y}>
            {d.nombre}
          </text>
        ))}
      </g>

      <g className="mp-rutas">
        {corredores.map((c, i) => (
          <g key={c.id} className={`mp-corredor${c.aereo ? " aereo" : ""}`}>
            <path className="mp-ruta" d={c.d} pathLength={1} style={{ animationDelay: `${1.1 + i * 0.12}s` }} />
            {/* La estela y la cabeza del envío terminan juntas y avanzan al mismo ritmo */}
            <path className="mp-estela" d={c.d} pathLength={100} style={{ animationDelay: `${ARRANQUE + c.inicio}s` }} />
            <path className="mp-cabeza" d={c.d} pathLength={100} style={{ animationDelay: `${ARRANQUE + c.inicio}s` }} />
          </g>
        ))}
      </g>

      <g className="mp-puntos">
        {TIENDAS.map((t, i) => {
          const [x, y] = pt(t);
          const llega = ARRANQUE + (llegada.get(t.nombre) ?? 0);
          return (
            <g key={t.nombre} className="mp-tienda" style={{ animationDelay: `${1.4 + i * 0.1}s` }}>
              <circle className="mp-onda" cx={x} cy={y} r={4} style={{ animationDelay: `${llega}s` }} />
              <circle className="mp-nodo" cx={x} cy={y} r={3.6} style={{ animationDelay: `${llega}s` }} />
              <text className="mp-nombre" x={x + (t.lado === "der" ? 8 : -8)} y={y + 3.5} textAnchor={t.lado === "der" ? "start" : "end"}>
                {t.nombre}
              </text>
            </g>
          );
        })}
        <g className="mp-centro">
          <circle className="mp-onda grande" cx={cd[0]} cy={cd[1]} r={6} />
          <circle className="mp-onda grande" cx={cd[0]} cy={cd[1]} r={6} style={{ animationDelay: "1.3s" }} />
          <rect className="mp-nodo centro" x={cd[0] - 6} y={cd[1] - 6} width={12} height={12} rx={3} />
          <text className="mp-nombre centro" x={cd[0] - 12} y={cd[1] + 4} textAnchor="end">
            {CD.nombre}
          </text>
        </g>
      </g>
    </svg>
  );
}
