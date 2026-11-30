/*
 * Las marcas: Ripley Nexo (el producto) y Nora (la agente). Las dos comparten
 * la N de color. Cada una en tres formas:
 * - «completa»: la N de color con sus letras;
 * - «simbolo»: solo la N de color (favicon, avatares, espacios chicos);
 * - «nombre»: todo de un solo color.
 * Las letras son una máscara que se pinta con el color del texto (currentColor):
 * negras en el tema claro, blancas en el oscuro o sobre el menú.
 * Las imágenes salen de los logos originales (public/marca).
 */

type Variante = "completa" | "simbolo" | "nombre";
type Logo = "nexo" | "nora";

const DATOS: Record<Logo, { nombre: string; proporcion: number }> = {
  nexo: { nombre: "Ripley Nexo", proporcion: 1094 / 378 },
  nora: { nombre: "Nora", proporcion: 1091 / 280 },
};
const PROPORCION_SIMBOLO = 357 / 277;

export function Marca({ logo = "nexo", variante = "completa", alto = 32, clase = "" }: { logo?: Logo; variante?: Variante; alto?: number; clase?: string }) {
  const { nombre, proporcion } = DATOS[logo];
  const ancho = Math.round(alto * (variante === "simbolo" ? PROPORCION_SIMBOLO : proporcion));
  const estilo = { width: ancho, height: alto };
  if (variante === "simbolo")
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={`marca marca-simbolo ${clase}`} src="/marca/nexo-simbolo.webp" alt={nombre} width={ancho} height={alto} style={estilo} />;
  if (variante === "nombre") return <span className={`marca marca-nombre marca-${logo} ${clase}`} role="img" aria-label={nombre} style={estilo} />;
  return (
    <span className={`marca marca-completa marca-${logo} ${clase}`} role="img" aria-label={nombre} style={estilo}>
      <span className="marca-n" aria-hidden="true" />
      <span className="marca-letras" aria-hidden="true" />
    </span>
  );
}
