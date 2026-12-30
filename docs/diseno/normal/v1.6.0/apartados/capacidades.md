# Capacidades y configuración

## Las cuatro capacidades

Rutas `/picking`, `/despacho`, `/recepcion` y `/transferencia`.

![Panel para editar un día](../../v1.5.2/capturas/picking-panel-del-dia.jpg)

**Distribución**

1. Cabecera, con «Exportar a Excel» a la derecha.
2. Filtros en una tarjeta y «Consultar» como primario.
3. Ficha de la agenda en texto (agenda, servicio, unidad, días) y tres indicadores: ocupado (primario),
   días llenos (rojo) e inactivos (gris).
4. Tabla de días con su leyenda de colores.

**Una fila**: casilla, cuadrito de la fecha (hoy, en primario), día y semana, estado, asignado, ocupado,
disponible, barra de uso con su porcentaje y «⋯».

**Editar un día**: se pulsa el asignado y sale un panel con el número entre − y +, el deslizador con la
marca de lo ocupado, los atajos (−100, −50, +50, +100, «Igual a lo ocupado»), cómo quedan lo disponible y
el uso, el interruptor del día y «Guardar día». Si queda por debajo de lo ocupado, avisa en rojo.

**Varios días**: al marcar casillas aparece abajo la
[barra oscura](../../v1.5.2/capturas/picking-varios-dias.jpg) para editar, activar o cerrar todos.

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
