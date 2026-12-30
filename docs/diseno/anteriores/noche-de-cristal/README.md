# Noche de cristal

25 de noviembre de 2026. Origen: `bocetos/v1-noche/LEEME.md`, con bocetos que se abren en el navegador.

**La idea.** Azul noche con auroras de color y paneles de cristal translúcido, con mucho movimiento.

| Grupo | Valores |
| --- | --- |
| Fondos | `#05081a` `#0a0f24` `#111833` `#1a2346` |
| Primarios | Violeta `#8b5cf6`, índigo `#6366f1` |
| Acentos | Cian `#22d3ee`, rosa `#f472b6` |
| Ocupación | Holgura `#34d399`, ajustado `#fbbf24`, lleno `#fb7185`, cerrado `#64748b` |
| Texto | `#f1f4ff` `#a9b3d6` `#717ca3` |

- **Degradado**: `linear-gradient(120deg, #a78bfa, #8b5cf6 35%, #6366f1 70%, #22d3ee)`.
- **Cristal**: desenfoque de 28 px, saturación al 170 %, borde de luz y un reflejo arriba.
- **Fondo**: auroras desenfocadas 110 px que se mueven cada 22, 26 y 30 s, rejilla de 56 px y haces.
- **Letra**: Archivo, y Archivo Narrow para los números.
- **Radios**: 14, 24 y 32 px.
- **Movimiento**: resorte (`.34,1.56,.64,1`), indicadores en anillo, tarjetas que se inclinan, bordes con
  luz, notificaciones en abanico y mapa de calor celda a celda.
- **Pantallas**: solo escritorio, desde 1280 px.

**Lo que quedó**: la línea de tiempo de Simulación, la pastilla que se desliza en los segmentos y la
actualización por pasos del G12.
