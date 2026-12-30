# Componentes

## Botones

| Tipo | Cómo es | Cuándo |
| --- | --- | --- |
| Primario | Fondo primario, texto blanco (en oscuro, `#1d0a1f`) | La acción principal. Uno por vista |
| Secundario | Fondo de panel, borde y sombra suave | Editar, copiar, descargar |
| Fantasma | Solo texto apagado; al pasar, fondo gris | Cancelar, descartar, iconos |
| Peligro | Rojo | Borrar, dentro de una confirmación |

Miden 36 px de alto, o 30 el chico; el de solo icono es cuadrado. Radio de 6 px. Al pulsar bajan 1 px.
Deshabilitados quedan al 45 % de opacidad, salvo el primario: gris con borde, para que se lea.

El botón «Actualizar» de los reportes trae una flecha con más opciones, como actualizar solo una parte.

## Campos

- **Campo** (`.control`): 38 px, fondo gris, borde fino e icono a la izquierda. Con el foco, fondo de
  panel, borde primario y halo de 3 px. El rótulo va encima, a 12,5 px.
- **Segmento**: dos o más opciones en una caja gris; una pastilla blanca se desliza a la elegida.
- **Interruptor**: 34 × 20 px, verde encendido y gris apagado.
- **Casilla**: cuadrada, primaria al marcarla. Con Mayús se elige un rango.
- **Desplegable y calendario**: propios, en un panel flotante. El calendario cambia de mes deslizándose
  hacia el lado que toca.
- **Deslizador de capacidad**: relleno primario, con una marca que señala lo ya ocupado.

## Etiquetas

Píldoras de 22 px con letra de 12: bien, alerta, mal, neutra (con borde) y primaria. Texto del color y
fondo del mismo color en suave. Las de tipo, en Atajos y Lead time, son de 20 px.

## Superficies

| Pieza | Cómo es |
| --- | --- |
| Tarjeta (`.bloque`) | Fondo de panel, borde fino, radio de 10 px, sombra 1 |
| Indicador (`.kpi`) | Tarjeta con franja de color a la izquierda: rótulo de 12 px y cifra grande |
| Panel flotante | Sale junto a lo que se pulsó y crece desde ese borde. Radio de 10 px y sombra propia, más honda. Se cierra con Esc o pulsando fuera |
| Cajón del G12 | Entra desde la derecha a todo el alto, con franja del color del cuadro y la página velada |
| Panel del día | A la derecha de las capacidades; en pantallas angostas se abre encima |
| Reloj de un país | Esfera de 32 px con marcas a las 12, 3, 6 y 9; hora y minuto en tinta, segundero en primario. Al lado, el país y la hora en 24 h; al pasar por encima, la fecha (`src/componentes/relojes.tsx`) |
| Medidor | Caja de 92 × 116 px que se llena según el uso, con el porcentaje dentro |
| Tira de días | Una barrita de 38 px por día, agrupadas por mes |
| Barra de grupo | Oscura, flota abajo al elegir varios: cuántos y qué hacer. En las capacidades, solo hasta 1200 px |
| Estado vacío | Centrado, título de 18 px y una frase con lo que hay que hacer |

Radios base: 6 px (controles), 10 (tarjetas), 14 (lo que flota) y píldora.

## Tablas

| Tabla | Cabecera | Rasgos |
| --- | --- | --- |
| Días de una agenda | Gris, 12,5 px | Fecha en cuadrito (hoy, en primario), estado, barra de uso y «⋯» |
| CDs | Azul marino, dos filas | CEDI y jornada fijos, escala de calor, totales, flechas para ver más días |
| ST | Azul marino | Tienda fija; día de hoy con línea coral; esquina primaria en los días de evento |
| G12 | Del color de cada cuadro | La celda se rellena según su porcentaje; total en negrita |
| Listas de herramientas | Gris | Filas con línea fina y etiquetas |

**Barra de uso** (6 px): verde, ámbar desde el 80 % y roja al llenarse. Junto a ella va siempre el
porcentaje, para no depender solo del color.

Las tablas anchas se arrastran con el ratón. Un degradado y una flecha redonda dicen que hay más.

## Iconos y marca

Iconos propios de línea, de 18 px y trazo 1,7 con puntas redondas (`src/componentes/icono.tsx`). Los
logos de Nexo y Nora comparten la «N» con las cintas de los colores de Ripley.
