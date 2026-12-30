# Movimiento y efectos

Casi todo dura entre 0,12 y 0,3 s. Lo que dura más es carga, alerta o fondo.

## Transiciones

| Qué | Duración | Curva |
| --- | --- | --- |
| Color de botones, filas y enlaces | 0,15 s | la normal del navegador |
| Pastilla del segmento | 0,3 s | `cubic-bezier(.2,.8,.2,1)` |
| Interruptor | 0,2 s | la misma |
| Menú del celular | 0,26 s | la misma |
| Plegar o abrir el menú | 0,32 s | el menú se estrecha, los nombres se apagan, el logo pasa a la N y el pie, de fila a columna; el contenido se desliza pegado al menú (`src/lib/deslizar.ts`). Con «Efectos ligeros» el contenido no se desliza |
| Cambio de tema con el botón | 0,85 s | un foco se abre desde el botón y descubre el tema nuevo, con el borde difuminado y sin color propio (`src/lib/foco-tema.ts`). Con «Efectos ligeros», con «reducir movimiento» o desde Ajustes, es al instante |
| Barra de uso | 0,4 s | la misma |
| Barra de avance de una actualización | 0,6 s | `ease` |
| Panel flotante | 0,18 s, del 98 al 100 % de tamaño; se va en 0,12 | la misma |

`cubic-bezier(.2,.8,.2,1)` es la curva de la casa: arranca rápido y frena suave. El rebote
(`.3,1.6,.6,1`) se guarda para lo que sale bien, en Nora y en Simulación.

## Animaciones

| Dónde | Qué hace |
| --- | --- |
| Entrada | El mapa del Perú se traza en 2,2 s, se rellena y salen las rutas desde el CD, con una estela que las recorre cada 7,5 s y ondas al llegar |
| Al entrar | Velo desenfocado, giro, «Hola, …» y barra de 1,2 s |
| Filas de una tabla | Aparecen en 0,3 s, en cascada |
| Relojes de Perú y Chile | Al aparecer, las manecillas van de las 12 a su hora en 1,1 s; después dan un paso por segundo con un rebote de 0,28 s. Con «Efectos ligeros» o «reducir movimiento», el paso es seco |
| Tira de días | Las barritas suben en 0,45 s, una tras otra |
| Panel de un día, en pantallas angostas | Entra en 0,26 s: desde la derecha, o desde abajo en el celular |
| Día guardado | La fila destella 1,2 s y el número cuenta hasta su valor nuevo |
| Cambio de país | El selector se resalta 1,6 s |
| Cajón del G12 | Entra en 0,46 s y sale en 0,23; su contenido sube con un retraso de 0,1 s |
| Cuadro del G12 al actualizarse | Un brillo lo recorre mientras carga y destella al terminar (1,2 s) |
| Atajos y Lead time | Las tarjetas suben en 0,3 s; las barras crecen en 0,6–0,8 s |
| Simulación | La camioneta rueda mientras calcula; después recorre la línea, marca cada parada y el pin cae con rebote |
| Nora | El avatar tiene un arco que gira mientras piensa; la respuesta se revela de izquierda a derecha y las filas entran una a una |
| Nora, al cambiar algo | Un lápiz que escribe; al terminar, un latido verde |
| Novedades | La versión nueva se resalta 2,4 s |
| Ajustes, sonidos | Las barras se mueven mientras suena |

## Cargas

- **Giro**: 0,8 s por vuelta (el chico, 0,7).
- **Esqueleto**: barras grises con un brillo de 1,4 s, con la forma de lo que va a salir.
- **Actualización larga**: panel con cifra, barra y pasos; ver [avisos.md](avisos.md).

## El fondo

Cuatro luces radiales con 70 px de desenfoque, que cruzan la página muy despacio (46, 54, 62 y 70 s,
ida y vuelta), y una trama de puntos cada 22 px que se desvanece hacia abajo. Va detrás de todo y no
recibe clics.

| | Luz 1 | Luz 2 | Luz 3 | Luz 4 |
| --- | --- | --- | --- | --- |
| Claro | `rgba(60,80,130,.14)` | `rgba(40,100,170,.13)` | `rgba(90,100,130,.10)` | `rgba(255,255,255,.85)` |
| Oscuro | `rgba(185,138,224,.16)` | `rgba(80,120,200,.12)` | `rgba(185,138,224,.09)` | `rgba(80,120,200,.08)` |

## Desenfoques

La barra superior (10 px), el velo de la entrada (6 px) y el de una tabla ampliada en Nora.

## Con menos movimiento

- **Efectos ligeros** (Ajustes, o solo en equipos sin aceleración gráfica): fondo quieto y sin
  desenfoque, barra opaca.
- **Reducir movimiento** del sistema: se quitan las animaciones. Está previsto en 16 bloques del CSS.
