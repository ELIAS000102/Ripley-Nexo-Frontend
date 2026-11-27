/*
 * La marca Ripley Nexo en sus tres formas:
 * - «completa»: la N de color con «RIPLEY» y «exo»;
 * - «simbolo»: solo la N de color (favicon, espacios chicos);
 * - «nombre»: «RIPLEY Nexo» de un solo color.
 * Las letras son una máscara que se pinta con el color del texto (currentColor):
 * negras en el tema claro, blancas en el oscuro o sobre el menú.
 * Las imágenes salen del logo original (public/marca).
 */

type Variante = "completa" | "simbolo" | "nombre";

const PROPORCION = { completa: 1094 / 378, nombre: 1094 / 378, simbolo: 357 / 277 };

export function Marca({ variante = "completa", alto = 32, clase = "" }: { variante?: Variante; alto?: number; clase?: string }) {
  const ancho = Math.round(alto * PROPORCION[variante]);
  const estilo = { width: ancho, height: alto };
  if (variante === "simbolo")
    // eslint-disable-next-line @next/next/no-img-element
    return <img className={`marca marca-simbolo ${clase}`} src="/marca/nexo-simbolo.png" alt="Ripley Nexo" width={ancho} height={alto} style={estilo} />;
  if (variante === "nombre") return <span className={`marca marca-nombre ${clase}`} role="img" aria-label="Ripley Nexo" style={estilo} />;
  return (
    <span className={`marca marca-completa ${clase}`} role="img" aria-label="Ripley Nexo" style={estilo}>
      <span className="marca-n" aria-hidden="true" />
      <span className="marca-letras" aria-hidden="true" />
    </span>
  );
}
