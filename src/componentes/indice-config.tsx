/** Una entrada del índice de una configuración (ST y CDs): sus cifras, lo que le falta y si tiene cambios */
export function ItemIndice<S extends string>({
  id,
  actual,
  onElegir,
  titulo,
  sub,
  alerta,
  alertaTexto,
  sucio,
}: {
  id: S;
  actual: S;
  onElegir: (s: S) => void;
  titulo: string;
  sub: string;
  alerta?: number;
  alertaTexto?: string;
  sucio?: boolean;
}) {
  return (
    <button type="button" className="g12-indice-item" aria-current={actual === id ? "true" : undefined} onClick={() => onElegir(id)}>
      <span className="g12-indice-texto">
        <b>{titulo}</b>
        <small>{sub}</small>
      </span>
      {alerta ? (
        <span className="g12-indice-alerta" title={alertaTexto}>
          {alerta}
        </span>
      ) : null}
      {sucio && <span className="g12-indice-sucio" title="Cambios sin guardar" />}
    </button>
  );
}
