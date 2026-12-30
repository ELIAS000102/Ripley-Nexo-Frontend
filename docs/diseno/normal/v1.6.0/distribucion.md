# Distribución

## El armazón

Lo pinta `src/componentes/panel.tsx` y no cambia al pasar de un apartado a otro.

| Zona | Medidas | Qué lleva |
| --- | --- | --- |
| Menú lateral | 248 px, o 68 px plegado; fijo a todo el alto | Logo y botón de plegar, grupos de opciones, y al pie avatar, nombre, correo, tema y salir |
| Barra superior | 60 px, pegada arriba, con el fondo desenfocado 10 px | Migas; a la derecha, píldora del monitoreo si hay alerta, los relojes de Perú y Chile, país y campana |
| Contenido | Todo el ancho, márgenes 24 / 28 / 40 px | El apartado |

**Menú plegado** (desde el 2026-12-30, solo por encima de 1000 px): quedan los iconos, el símbolo de
Nexo y una línea fina entre grupos. El nombre de cada opción sale al lado al pasar por encima o al
llegar con el teclado. Cada navegador recuerda cómo se dejó (`nexo:menu-plegado`). El ancho está en
`--ancho-lateral`: lo que se centra respecto al contenido, como las barras flotantes, parte de ahí.
Estilos en `src/estilos/menu.css`.

El menú tiene seis grupos:

- **Reportes**: Centros de distribución, Reporte ST, G12.
- **Herramientas**: Lead time, Atajos, Tablero de tareas, Mapa.
- **Nora**: Chat con Nora.
- **Más**, plegable: Capacidades (Picking, Transferencia, Recepción, Despacho), Configuración
  (Servicios por OPL, Rutas de despacho, Activación masiva, Transferencias) y Simulación.
- **Cuenta**: Ajustes.

Cada opción mide 36 px, con icono de 18 px. La actual lleva un degradado lila y una marca de 3 px a la
izquierda. El selector de país solo sale en los apartados que dependen de él.

## El orden de un apartado

1. **Cabecera**: título de 24 px y un subtítulo que dice para qué sirve. A la derecha, la acción de la
   página si la tiene.
2. **Pestañas**, si hay varias vistas: subrayado de 2 px en primario que se desliza, y contador en
   píldora.
3. **Barra de estado o de filtros**, en una tarjeta: a la izquierda, qué se ve, quién lo generó y
   cuándo; a la derecha, los secundarios y al final el primario.
4. **Aviso y cifras**: franja con lo que falló, e indicadores con una franja de color a la izquierda.
5. **El contenido**: tabla, plantilla, mapa o conversación.

Entre bloques hay de 12 a 16 px.

## Cinco tipos de página

| Tipo | Cómo es | Dónde |
| --- | --- | --- |
| Consulta | Filtros arriba y tabla debajo | Configuración |
| Consulta con panel | Filtros arriba, lista a la izquierda y lo elegido a la derecha | Picking, Despacho, Recepción, Transferencia |
| Reporte | Pestañas, barra de estado y tabla ancha | CDs, ST, G12 |
| Lista y detalle | Lista a la izquierda, lo elegido a la derecha | Lead time, Atajos, Nora, configuración del G12, Ajustes |
| Lienzo | Un elemento grande y un panel al lado | Mapa, Simulación, Tablero de tareas |

## Tabletas y celulares

![Menú abierto en el celular](../v1.5.2/capturas/celular-menu.jpg)

| Hasta | Qué cambia |
| --- | --- |
| 1100 px | Lead time y Atajos pasan a una columna y el tablero de tareas, a dos; la píldora del monitoreo se acorta |
| 1000 px | El menú se esconde y se abre con el botón de la barra, sobre un velo (290 px como mucho), con los relojes al pie; si hay alerta de monitoreo, los de la barra se quitan; contenido a 18 / 16 px |
| 760 px | La lista de chats de Nora queda como una capa sobre la conversación; la tarjeta de permisos va abajo, a todo el ancho |
| 640 px | Barra de 54 px y sin relojes (siguen en el menú), país como «PE / CL», título de 20 px, filtros en una columna, indicadores de dos en dos, contenido a 14 / 12 px |

Cómo se adaptan las tablas:

- **G12**: los cuadros van uno debajo de otro, a todo el ancho y sin reducir la letra.
- **CDs y ST**: un carrusel de días y una tarjeta por CD o por zona.
- **Días de una agenda**: la tira se desliza, se quita «Ocupado» y el panel del día sube desde abajo.
- **Pestañas**: se deslizan sin barra a la vista.

En las 13 rutas que se probaron a 375 px, ninguna se sale por los lados.
