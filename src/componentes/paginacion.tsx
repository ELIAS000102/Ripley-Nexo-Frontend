"use client";

/** Páginas de una lista: la primera, la última y las vecinas de la actual */
export function Paginacion({ pagina, total, onIr }: { pagina: number; total: number; onIr: (p: number) => void }) {
  const nums = [...new Set([1, total, pagina - 1, pagina, pagina + 1])].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const botones: React.ReactNode[] = [];
  let previo = 0;
  for (const n of nums) {
    if (n - previo > 1)
      botones.push(
        <button key={`h${n}`} className="pag" disabled>
          …
        </button>,
      );
    botones.push(
      <button key={n} className="pag" aria-current={n === pagina ? "true" : undefined} onClick={() => onIr(n)}>
        {n}
      </button>,
    );
    previo = n;
  }
  return (
    <div style={{ display: "flex", gap: 2 }}>
      <button className="pag" disabled={pagina <= 1} onClick={() => onIr(pagina - 1)} aria-label="Página anterior">
        ‹
      </button>
      {botones}
      <button className="pag" disabled={pagina >= total} onClick={() => onIr(pagina + 1)} aria-label="Página siguiente">
        ›
      </button>
    </div>
  );
}
