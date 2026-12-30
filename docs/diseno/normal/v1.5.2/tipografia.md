# Letra

## Fuentes

Son de Google Fonts, servidas por Next (`src/app/layout.tsx`), así que no dependen de Google al abrir.

| Variable | Fuente | Pesos | Dónde |
| --- | --- | --- | --- |
| `--f` | IBM Plex Sans | 400, 500, 600 | Todo el panel |
| `--f-datos` | IBM Plex Sans Condensed | 400, 500, 600 | Las tablas |
| `--f-mono` | IBM Plex Mono | 400, 500 | Códigos e ids |

El cuerpo es de 14 px con interlínea 1,5. Las cifras son tabulares: todas miden lo mismo y las
columnas cuadran.

## Tamaños

| Texto | Tamaño | Peso | Color |
| --- | --- | --- | --- |
| Título de la entrada | 30 px | 600 | tinta |
| Título del apartado (`h1`) | 24 px, −0,015em (celular, 20) | 600 | tinta |
| Título de estado vacío o formulario | 18 px | 600 | tinta |
| Título de confirmación | 16 px | 600 | tinta |
| Subtítulo del apartado | 14 px | 400 | apagado |
| Botón | 13,5 px (chico, 13) | 500 | según el botón |
| Opción del menú | 13,5 px | 400; la actual, 500 | texto del menú |
| Tabla de días | 13,5 px; cabecera, 12,5 | 400; cabecera, 500 | tinta; cabecera, apagado |
| Tabla de CDs | 13 px; cabecera, 11,5 | 400; cabecera, 700 | tinta; cabecera, blanco |
| Celda del ST | 12,5 px; detalle, 9,5 | 700; detalle, 400 | `#12233a` |
| Migas, texto de aviso | 13 px | 400 | apagado |
| Rótulo de un campo | 12,5 px | 500 | tinta 2 |
| Rótulo del menú, ayuda, etiqueta | 12 px | 500; ayuda, 400 | según el caso |
| Rótulo en mayúsculas | 10,5–11 px, +0,04 a +0,06em | 600 | tenue o apagado |

En total hay 26 tamaños distintos. Los más usados son 12, 12,5, 13, 11,5 y 11 px.

**Pesos en uso**: 600 (266 veces), 500 (104), 400 (26) y 700 (19). El 700 no está cargado: el
navegador lo imita engrosando el 600. Se ve sobre todo en las tablas de CDs y ST.

## Escala según la pantalla

Toda la página se amplía con `zoom: var(--escala)`, para que en un monitor grande no quede diminuta.
Los tamaños de arriba son antes de esa escala.

| Ancho | ≤ 640 | ≤ 1000 | Base | ≥ 1600 | ≥ 1760 | ≥ 1880 | ≥ 2200 | ≥ 2500 | ≥ 3000 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Escala | 0,86 | 0,9 | 0,94 | 0,98 | 1,02 | 1,05 | 1,14 | 1,24 | 1,4 |

En Ajustes → Apariencia, cada persona puede fijar la suya, que manda sobre la automática: compacto
0,86, normal 1, grande 1,12.

La plantilla del G12 tiene además su propio ajuste para que entren las cuatro columnas de 470 px: a
1440 px de ancho se reduce a 0,585, y su letra de 12 px se ve de unos 7.
