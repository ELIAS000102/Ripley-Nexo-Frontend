# Muelle

25 de noviembre de 2026. Origen: `respaldo-frontend-v1/DESIGN.md`.

**La idea.** Cada día de una agenda es una puerta de un muelle de carga: una columna que se llena según lo
ocupado. Esa tira de capacidad era lo único llamativo; el resto, plano y callado.

| Color | Valor | Uso |
| --- | --- | --- |
| papel | `#F2F4F6` | Fondo |
| superficie | `#FFFFFF` | Paneles |
| tinta | `#172033` | Texto y menú |
| línea | `#D8DDE4` | Bordes |
| muelle | `#2B59D9` | Acción y selección |
| holgura | `#1A7A50` | Menos del 70 % |
| ajustado | `#9A6206` | Del 70 al 100 % |
| lleno | `#C23B2B` | 100 % o más, y errores |
| cerrado | `#8A93A3` | Día inactivo |
| apagado | `#5B6474` | Texto secundario |

- **Letra**: Archivo variable. Títulos anchos (112, peso 600), texto normal (100, 400) y cifras estrechas
  (88). Escala en rem: 0,75 · 0,8125 · 0,875 · 1 · 1,25 · 1,625 · 2,25.
- **Forma**: radio de 6 px en controles, 10 en paneles y 0 en la tira. Sin sombras ni degradados.
- **Movimiento**: solo las líneas del fondo de la entrada; dentro, lo que responde a la persona.
- **Base**: shadcn/ui sobre Radix y dos piezas de Aceternity.

**Lo que quedó**: el color de la capacidad como información, los radios de 6 y 10 px, las cifras tabulares
y la forma de escribir los textos («Guardar día», nunca «Aceptar»).
