# Herramientas

## Lead time (`/herramientas/leadtime`)

![Lead time](../../v1.5.2/capturas/leadtime-claro.jpg)

Lista de grupos a la izquierda y el elegido a la derecha. Etiquetas naranjas para matrices, en primario
para mallas y eventos, y verde para Regular. El detalle tiene dos vistas: «Lead time por fecha», con una
frase grande («se despacha en 2 a 4 días»), mini barras por plazo y una tabla; y las matrices o mallas.
Los días van en verde, ámbar o rojo según sean cortos, medios o largos.

## Atajos (`/herramientas/atajos`)

![Atajos](../../v1.5.2/capturas/atajos-claro.jpg)

Lista con buscador y «Nuevo atajo»; a la derecha, el atajo con «Ejecutar» como primario y «Probar» y
«Editar» al lado. Cada tipo de consulta tiene su color. Al ejecutar, una barra corre y las tarjetas del
resultado suben en cascada.

## Tablero de tareas (`/herramientas/tareas`)

![Tablero de tareas](../../v1.5.2/capturas/tareas-claro.jpg)

Cuatro columnas con punto de color: Pendiente (gris), En curso (primario), En revisión (ámbar) y Hecha
(verde). Cada tarjeta lleva prioridad, título, responsable con sus iniciales, fecha y flechas para
moverla; también se arrastra. La vencida tiene una franja roja. Arriba, contadores en píldora.

## Mapa (`/herramientas/mapa`)

![Mapa](../../v1.5.2/capturas/mapa-claro.jpg)

Pestañas Mapa, Rutas y Configuración. Desde la 1.7.0, «Rutas» reúne las antiguas «Rutas por OPL» y «OPL por
rutas»: un segmentado al inicio de la barra de campos cambia entre «Por OPL» y «Por ruta». El país en gris claro y la lista de
departamentos al lado. Al pasar se marca la zona; al pulsar se acerca con una animación y muestra sus
provincias, y después sus distritos. En «Por OPL» cada OPL tiene su color y cada zona un tono de él, y la
ruta del distrito elegido se sombrea en la lista (fondo primario suave y raya primaria a la izquierda) sin
ocultar las demás; en «Por ruta» la intensidad del primario dice cuántos OPL llegan. La barra de «Por ruta»
lleva Distrito (Comuna en Chile), Grupo(s) y «Actualizar rutas», con la última actualización en una línea
propia debajo; al elegir un distrito, el panel lista sus OPL en una sección plegable por grupo.
Desde la 1.8.1, la tarjeta de avance de «Actualizar rutas» lleva una etiqueta por grupo, no por OPL.

Desde la 1.10.0, «Rutas» se abre en «Por ruta» (primero en el segmentado) y cada ruta del cuadro se edita ahí mismo
(`.mr-r`): nombre y zona a la izquierda, el estado como etiqueta que se pulsa y el menú «⋯» a la derecha; debajo, los
siete días en cuadros de 26 px (los que reparte, en el color primario), la última milla y el volumen con su barra. Los
controles van sobre `--superficie-2`, sin borde hasta pasar por ellos. Lo cambiado lleva un aro `--alerta` y la fila, un
fondo y un filo del mismo color, y abajo sale la barra de pendientes de «Rutas de despacho». Una ruta inactiva apaga sus
días y su barra. Los puntos de color son solo de «Por OPL».
Desde la 1.9.0, en «Por ruta», a la derecha del camino hay un botón secundario pequeño que nombra el lugar abierto
(«Exportar provincia»); con todo el país a la vista no sale.
Desde la 1.7.1, la Configuración sigue a la del G12: índice con el resumen y los grupos (sin sus OPL), una tarjeta
con el nombre y el buscador para agregar, y la tabla de OPL editable en cada fila (color, zonas, grupo y orden).
Desde la 1.8.0, la barra de guardado lleva «Excel» (importar y exportar), el mismo menú que en los reportes, y el
índice suma «Ids de Ripley» bajo el resumen: la barra de avance de las conexiones, una tabla con un botón para
actualizar en cada fila y «Actualizar ids», secundario, en la cabecera. El único primario sigue siendo «Guardar».

## Simulación (`/herramientas/simulacion`)

![Resultado de una simulación](../../v1.5.2/capturas/simulacion-resultado.jpg)

A la izquierda, un formulario en cuatro pasos numerados: producto, entrega, destino y venta. A la derecha,
vacío, una camioneta y un pin; al simular, la camioneta rueda.

El resultado es una tarjeta por operador: hoja de calendario con la fecha, «La más rápida» en verde y una
línea con las paradas, que va del primario al coral y que la camioneta recorre al aparecer.
