# Capacidades y configuración

## Las cuatro capacidades

Rutas `/picking`, `/despacho`, `/recepcion` y `/transferencia`.

![Picking con un día elegido](../capturas/picking-un-dia.jpg)

La distribución es la del Picking del [boceto Nexo 2](../../../propuestas/nexo-2/README.md), con los
colores de siempre. La anterior está en la
[1.5.2](../../v1.5.2/apartados/capacidades.md).

**Distribución**

1. Cabecera, con «Exportar a Excel» a la derecha.
2. Filtros en una tarjeta y «Consultar» como primario.
3. La lista, en una tarjeta: los datos de la agenda en una línea, la tira y los días.
4. A la derecha, un panel de 336 px que acompaña al bajar.

**La tira**: los 60 días por meses. Cada barrita sube según el uso: verde, ámbar desde el 80 % y rojo
lleno; los cerrados van rayados. Hoy y lo elegido, en primario. Al pulsar un día se elige y la lista
baja hasta él.

**Una fila**: casilla, día, asignado, ocupado, libre y una barra de 24 px con el porcentaje dentro
(o «Cerrado»). Los lunes llevan una línea más marcada. Se elige pulsando en cualquier parte; en el
asignado, el panel queda listo para escribir. Con el teclado, flechas y Entrar.

**El panel**

| Elegido | Qué muestra |
| --- | --- |
| Nada | [Resumen](../capturas/transferencia-resumen.jpg): uso total, los días llenos (se pulsan), los cerrados y las mini semanas |
| Un día | Medidor que se llena, ocupado, asignado y libre; la capacidad con − y +, deslizador, atajos, interruptor y «Guardar día». En «⋯», añadir al grupo y usar el cupo en los mismos días de la semana |
| [Varios](../capturas/picking-varios-dias.jpg) | Fijar, sumar, restar o por ciento; el estado; cómo quedan; «Aplicar a n días» |

Cada día se guarda con su botón. Si se cambia uno y se pasa a otro sin guardar, el valor se conserva y
la fila dice «Sin guardar»; al volver a consultar se descarta. Cerrar varios días a la vez pregunta
antes. Esc cierra el día o suelta el grupo.

**Pantallas angostas**: hasta 1200 px el resumen va arriba y el panel se abre encima, desde la derecha;
hasta 640 px sube desde abajo, la tira se desliza y se quita «Ocupado». Ahí, con varios días, sale la
barra oscura de abajo y «Editar» abre el panel.

![Despacho en oscuro](../capturas/despacho-oscuro.jpg)

| Apartado | Filtros | Lo propio |
| --- | --- | --- |
| Picking | Almacén, tipo de servicio, desde | — |
| Despacho | Operador, zona, agenda, fecha | — |
| Recepción | Oficina, agenda, desde | Capacidad base y corte de cada día de la semana |
| Transferencia | Sucursal de stock o clúster de destino, agenda, desde | Segmento para elegir por cuál buscar |

## Configuración

Rutas `/configuracion/servicios`, `/rutas`, `/masivo` y `/relaciones`.

| Apartado | Cómo se ve |
| --- | --- |
| Servicios por OPL | Una tarjeta por servicio, en dos columnas, con interruptores y horas por día |
| Rutas de despacho | Tabla ancha con el distrito fijo; los días de reparto son círculos verdes y todo se edita en la fila |
| Activación masiva | Filtros con varias agendas a la vez (vista sin resultados) |
| Transferencias | Tabla de relaciones con interruptor y casillas por día de la semana |

En rutas, una fila con cambios sin guardar lleva una franja ámbar a la izquierda.
