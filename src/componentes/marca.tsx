/*
 * Las marcas: Ripley Nexo (el producto) y Nora (la agente). Las dos comparten
 * la N de color. Cada una en tres formas:
 * - «completa»: la N de color con sus letras;
 * - «simbolo»: solo la N de color (favicon, avatares, espacios chicos);
 * - «nombre»: todo de un solo color.
 * Las letras son una máscara que se pinta con el color del texto (currentColor):
 * negras en el tema claro, blancas en el oscuro o sobre el menú.
 * Las imágenes salen de los logos originales (public/marca).
 *
 * En Navidad y en Año Nuevo llevan un gorro (`.marca-gorro`): cuál, o ninguno,
 * lo dicen los estilos de cada temporada (estilos/navidad.css y anio-nuevo.css).
 */

type Variante = "completa" | "simbolo" | "nombre";
type Logo = "nexo" | "nora";

const DATOS: Record<Logo, { nombre: string; proporcion: number }> = {
  nexo: { nombre: "Ripley Nexo", proporcion: 1094 / 378 },
  nora: { nombre: "Nora", proporcion: 1091 / 280 },
};
const PROPORCION_SIMBOLO = 357 / 277;

/**
 * Dónde se apoya el gorro, en fracciones de la imagen: la caja de la letra
 * (x y ancho sobre el ancho, y sobre el alto), cuánto de ella cubre, cuánto
 * se corre a la izquierda, cuánto asoma por encima y su giro. En el Nexo
 * completo va sobre la «o»: encima de la N está «RIPLEY».
 */
const GORRO: Record<"simbolo" | `completa-${Logo}`, { x: number; y: number; w: number; cubre: number; corre: number; asoma: number; giro: number }> = {
  simbolo: { x: 0.017, y: 0.018, w: 0.983, cubre: 0.62, corre: -0.07, asoma: 0.6, giro: -12 },
  "completa-nora": { x: 0.0064, y: 0.018, w: 0.32, cubre: 0.62, corre: -0.07, asoma: 0.6, giro: -12 },
  "completa-nexo": { x: 0.767, y: 0.339, w: 0.218, cubre: 1.08, corre: -0.04, asoma: 0.66, giro: 10 },
};
const PROPORCION_GORRO = 100 / 124;

function Gorro({ donde, ancho, alto }: { donde: keyof typeof GORRO; ancho: number; alto: number }) {
  const g = GORRO[donde];
  const w = g.w * ancho * g.cubre;
  const h = w * PROPORCION_GORRO;
  const estilo = { width: w, height: h, left: (g.x + g.w * g.corre) * ancho, top: g.y * alto - h * g.asoma, "--gorro-giro": `${g.giro}deg` } as React.CSSProperties;
  return <span className="marca-gorro" aria-hidden="true" style={estilo} />;
}

export function Marca({ logo = "nexo", variante = "completa", alto = 32, clase = "" }: { logo?: Logo; variante?: Variante; alto?: number; clase?: string }) {
  const { nombre, proporcion } = DATOS[logo];
  const ancho = Math.round(alto * (variante === "simbolo" ? PROPORCION_SIMBOLO : proporcion));
  const estilo = { width: ancho, height: alto };
  if (variante === "simbolo")
    return (
      <span className={`marca marca-simbolo ${clase}`} role="img" aria-label={nombre} style={estilo}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/marca/nexo-simbolo.webp" alt="" width={ancho} height={alto} />
        <Gorro donde="simbolo" ancho={ancho} alto={alto} />
      </span>
    );
  if (variante === "nombre") return <span className={`marca marca-nombre marca-${logo} ${clase}`} role="img" aria-label={nombre} style={estilo} />;
  return (
    <span className={`marca marca-completa marca-${logo} ${clase}`} role="img" aria-label={nombre} style={estilo}>
      <span className="marca-n" aria-hidden="true" />
      <span className="marca-letras" aria-hidden="true" />
      <Gorro donde={`completa-${logo}`} ancho={ancho} alto={alto} />
    </span>
  );
}
