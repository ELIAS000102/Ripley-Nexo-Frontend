# Funciones y animaciones de Nexo

Inventario de la v1.5.2, revisado el 30 de diciembre de 2026 en el código y en un panel de prueba.
Sirve para que la remodelación no pierda nada. Todo lo de aquí tiene su sitio en el boceto, salvo
lo que se indica al final y en la última columna de las animaciones.

## Reportes

| Apartado | Funciones |
| --- | --- |
| CDs | Días y fecha de inicio; clic derecho para cambiar, sumar, reasignar, activar o cerrar, también en todas las jornadas; cambios sin guardar; copiar imagen; Excel; agendas que no respondieron |
| CDs, pestañas | Solicitudes de cada actualización y configuración de los CDs, jornadas e ids |
| ST | Detallada o resumida; recepción o transferencia; 1 a 4 semanas; buscar; ver días cerrados; recuadro de cada día; fecha teórica, real y desfase; actualizar todo o por partes |
| RT y DT | Tabla por tienda con clic derecho para cambiar o cerrar |
| ST, pestañas | Consultar fechas en los dos sentidos, solicitudes y configuración |
| G12, PQT y GV - BT | Elegir fila (simulación y capacidad); ampliar o actualizar un cuadro; copiar y descargar; Oracle; monitoreo de DD Lima al 90, 95 y 100 % |
| G12, pestañas | Peticiones con reintento; datos de simulación, capacidad y Oracle; solicitudes por umbral; lead time teórico y real por etapas; configuración de cuadros, cupos, horas de corte y umbrales |

## Capacidades y configuración

| Apartado | Funciones |
| --- | --- |
| Picking, Transferencia, Recepción, Despacho | 60 días; cambiar con ±, deslizador o igual a lo ocupado; activar; varios días a la vez; semana base; por clúster en Transferencia; volver a leer; Excel |
| Servicios por OPL | Activo, en checkout, ocurrencias, holgura y hora de corte por día |
| Rutas de despacho | Días de reparto, última milla, volumen y estado, de una o de varias |
| Activación masiva | Filtrar, marcar y activar u ofrecer en el checkout |
| Transferencias | Días de tránsito, pre-transferencia y días de la semana por destino |

## Herramientas y cuenta

| Apartado | Funciones |
| --- | --- |
| Lead time | Grupos por tienda u OPL; versiones y eventos con vigencia; cargar y descargar Excel; recorrido por fecha |
| Atajos | Ejecutar, probar, editar los pasos, retirar y recuperar; reintentar lo que falló |
| Tareas | Cuatro columnas, arrastrar, responsable, prioridad y vencimiento |
| Mapa | Buscar y entrar a una región; rutas por OPL; OPL por rutas; configuración de grupos |
| Nora | Conversaciones; modo consulta o editor por 30 minutos; tablas; confirmar un cambio; responder; detener |
| Simulación | Producto, entrega, destino, fecha y hora; resultado por operador con reglas |
| Ajustes | Perfil, apariencia, apariencia para todos, avisos, credenciales, sesión |
| Novedades y campana | Índice de versiones y lo que falta leer |
| Entrada | Entrar, crear cuenta y ver la contraseña |

## Animaciones

Casi todas usan la curva `cubic-bezier(.2, .8, .2, 1)`.

| Dónde | Qué hace | Dura | En Nexo 2 |
| --- | --- | --- | --- |
| Entrada | El mapa se traza, salen las rutas y late el CD | 7,5 s | Igual |
| Tras entrar | Velo «Hola» | | Igual |
| Capacidades y lead time | Las filas entran en cascada | 0,25 a 0,3 s | Se llenan las barras y la tira de días |
| Reportes | Destello al guardar | 1,2 s | Igual |
| Selector de país | Destello en el selector | 1,6 s | Sin destello: cambia el botón y los datos |
| ST | Recuadro que sigue al día | | Igual |
| G12, panel de la fila | Entra y sale por la derecha | 0,46 s y 0,23 s | Igual |
| G12, un cuadro | Brillo mientras lee y destello al llegar | 1,3 s y 1,2 s | Igual |
| G12, monitoreo | Pulso del aviso | continuo | Pulso en el punto del menú |
| Actualizar | El progreso se despliega y llena | 0,3 s | Igual |
| Capacidades | Las barras crecen | | Igual |
| Simulación | La camioneta recorre la ruta | | Igual |
| Nora | Arco que gira y pasos | continuo | Igual |
| Atajos | Barra que corre y resultados en cascada | | Igual |
| Novedades | Resalta la versión elegida | 2,4 s | Igual |
| Cargando | Esqueleto y giro | 1,4 s y 0,8 s | Igual |
| Navidad | Nieve, luces y gorro | continuo | Igual, en el marco |

Con movimiento reducido no hay ninguna.

## Lo que el boceto no hace

Descargar o copiar archivos, los sonidos, los avisos fuera del navegador, la edición de datos entre
varias personas a la vez y las respuestas reales de Nora.
