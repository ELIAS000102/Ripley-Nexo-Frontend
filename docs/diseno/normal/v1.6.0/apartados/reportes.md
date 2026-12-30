# Reportes

Los tres comparten forma: cabecera, pestañas, barra de estado (quién lo generó, cuándo y cuánto tardó) y
un solo primario, «Actualizar». Mientras se actualiza se despliega el panel de progreso.

## Centros de distribución (`/reportes/cds`)

![Reporte de CDs](../../v1.5.2/capturas/cds-claro.jpg)

- **Pestañas**: Reporte, Solicitudes, Configuración.
- **Barra**: días, desde, «Actualizar» y el estado.
- **Bajo la barra**: aviso rojo con lo que no respondió y enlace a «Solicitudes», y tres indicadores:
  ocupación media (primario), celdas al 100 % (rojo) y CDs (gris).
- **Tabla** tipo Excel: CEDI y jornada fijos; por día, utilizado, asignado y porcentaje en escala de
  calor. Los días cerrados, en gris y cursiva; los totales, en fila gris azulada.
- **Clic derecho** en un día para cambiar su capacidad; el cambio queda marcado hasta «Guardar».
- «Copiar como imagen» y «Descargar imagen» sacan el cuadro entero.

## Reporte ST (`/reportes/st`)

![Reporte ST en oscuro](../../v1.5.2/capturas/st-oscuro.jpg)

- **Pestañas**: ST, RT, DT, Consultar fechas, Solicitudes, Configuración.
- **Barra**: segmentos Detallada / Resumida y Recepción / Transferencia, semanas y buscador.
- **Tira de resumen**: rango, tiendas, en la malla, lead time, eventos y la escala de uso.
- **Tabla**: una celda por día, con lo disponible en grande y ocupado / asignado debajo. Esquina primaria
  en los días de evento y línea coral en el día de hoy. A la derecha, fijas, fecha teórica, fecha real y
  desfase. [En claro](../../v1.5.2/capturas/st-claro.jpg) la escala de calor es la misma.
- Al pasar por una celda, un cuadro de 300 px con el detalle y la fecha de la otra agenda.

## G12 (`/reportes/g12`)

![G12 en claro](../../v1.5.2/capturas/g12-claro.jpg)

- **Pestañas**: PQT, GV - BT, Peticiones, Datos, Solicitudes, Lead Time, Configuración.
- **Plantilla**: cuatro columnas de 470 px con los colores del Excel, reducidas para caber.

| Columna | Cuadros |
| --- | --- |
| 1 | Despacho domicilio, Ship from store, Store to store (naranja) |
| 2 | Pickup in store, Lima y provincia (azul) |
| 3 | Site to store, Lima y provincia (morado) |
| 4 | Troncal (rojo), Retiro cercano (celeste), Site to store express (morado), Resumen (amarillo) |

- **Celdas**: la de la fecha y la del porcentaje se rellenan con el color del cuadro según su valor. «OFF»
  en gris y «ERROR» en rojo.
- **Una fila** abre el cajón de la derecha, con el segmento Simulación / Capacidad.
- **Cada cuadro**, al pasar: ampliar, actualizar solo ese y copiar.
- **Pie**: resumen de lo leído, con los errores en rojo.
- [**Solicitudes**](../../v1.5.2/capturas/g12-solicitudes-oscuro.jpg): segmento Picking / Recepción / Despacho,
  cuatro indicadores, filtros como los de una tabla dinámica, tabla por clúster y el detalle a la derecha.
- [**Configuración**](../../v1.5.2/capturas/g12-configuracion-claro.jpg): índice con el color de cada cuadro a la
  izquierda y sus filas a la derecha.
- [**En oscuro**](../../v1.5.2/capturas/g12-oscuro.jpg) los colores de los cuadros se apagan; en
  [**celular**](../../v1.5.2/capturas/celular-g12.jpg) van uno debajo de otro.
