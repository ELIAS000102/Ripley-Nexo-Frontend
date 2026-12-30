# Nexo 2: propuesta de remodelación

Estado: **no se aplica entera**. Tras ver el boceto, el usuario eligió conservar los colores y el
diseño original, y llevar a Nexo solo el menú lateral que se pliega y el botón de tema al pie del
menú, más un cambio de tema con un foco. Después pidió también el diseño de Picking, que ya está en las
[cuatro capacidades](../../normal/v1.6.0/apartados/capacidades.md) con los colores originales. Escrita el 30 de diciembre de 2026 sobre la
[v1.5.2](../../normal/v1.5.2/README.md).

El boceto se abre en `bocetos/v6-nexo-2-completo/` (su
[LEEME](../../../../../bocetos/v6-nexo-2-completo/LEEME.md) dice cómo). Los datos son inventados.
El primero, `bocetos/v5-nexo-2/`, queda como referencia.

![Centros de distribución](capturas/cds.jpg)

## Lo que pidió el usuario

1. Revisar funciones y animaciones de todos los apartados: [inventario](funciones-y-animaciones.md).
2. El **formato de los reportes se queda como está**. Lo demás se puede rediseñar.
3. Colores menos claros y aspecto más corporativo.
4. Mantener el diseño de Picking, al día con el resto.
5. Todos los apartados dibujados.

## La idea

1. **El reporte no se toca.** La tabla de CDs, las de ST, RT y DT y la plantilla del G12 usan los
   estilos de hoy, con su letra, sus colores y su clic derecho. Cambia lo que las rodea: una línea
   con título, pestañas y país, y otra con filtros y acciones.
2. **El azul marino de los reportes pasa a todo Nexo.** Cabeceras de tabla, lo elegido y las fichas
   llevan el mismo color, así una pestaña nueva se ve de la misma familia que el reporte.
3. **Mesa gris acero, papel blanco.** El blanco queda para lo que se lee o se escribe.
4. **Lista, contenido y detalle.** Datos, Peticiones, capacidades, lead time, rutas y tareas se
   usan igual: se elige a la izquierda o en la tabla y se ve o cambia a la derecha.
5. **Lo que falla, primero.** Sin nada elegido, el detalle muestra los errores o los días llenos.
6. **Un botón principal por pantalla.** «Actualizar» se convierte en «Guardar» con cambios sin guardar.

## Colores y letra

| Uso | Claro | Oscuro |
| --- | --- | --- |
| Marco, ciruela | `#35103c` | `#1a0a1e` |
| Datos, azul marino | `#1f2a44` | `#0f1628` |
| Mesa / mesa honda | `#d6dae3` / `#c8cdd9` | `#1b1f2b` / `#252a39` |
| Papel | `#ffffff` | `#141823` |
| Texto / secundario / suave | `#161c2c` / `#38415a` / `#495269` | `#eceff6` / `#c4cad9` / `#9ba5ba` |
| Acción | `#79057e` | `#d592dc` |
| Con espacio (relleno / texto) | `#6fc39a` / `#17653f` | `#2f7d59` / `#79d3a6` |
| Casi lleno | `#f2b544` / `#855000` | `#96690f` / `#f5c15a` |
| Lleno | `#ea7476` / `#a81325` | `#a53640` / `#ff9896` |

**Letra:** Asap en todo menos dentro de las tablas de los reportes, que siguen con IBM Plex Sans.
Tamaños: 12, 13, 14, 16, 20 y 28. Radios: 3, 6 y 10.

**Navidad** vive en el marco (nieve, gorro) y en el borde de la hoja (guirnalda), sin tocar datos.

## Qué cambia en cada apartado

| Apartado | Formato original | Rediseñado |
| --- | --- | --- |
| [CDs](capturas/cds.jpg) | Tabla y clic derecho | Solicitudes y Configuración |
| [ST](capturas/st.jpg) | Detallada, resumida, RT, DT y el recuadro de cada día | Consultar fechas, Solicitudes y Configuración |
| [G12](capturas/g12.jpg) | PQT y GV - BT | [Panel de la fila](capturas/g12-cajon.jpg), [Peticiones](capturas/g12-peticiones.jpg), [Datos](capturas/g12-datos.jpg), Solicitudes, Lead Time, Configuración |
| [Picking](capturas/picking.jpg), Transferencia, Recepción, Despacho | | El Picking del primer boceto, con los colores nuevos. Los cuatro son iguales |
| [Servicios](capturas/servicios.jpg), Rutas, Activación masiva, Transferencias | | Lista y formulario, o tabla con detalle |
| [Lead time](capturas/leadtime.jpg) | | Las etapas dibujadas sobre los días, y las matrices con sus versiones |
| [Atajos](capturas/atajos.jpg), Tareas, [Mapa](capturas/mapa.jpg) | | El resultado o el detalle, a la derecha |
| [Nora](capturas/nora.jpg) | | El cambio se confirma a la derecha, con el antes y el después |
| [Simulación](capturas/simulacion.jpg) | | Formulario fijo y un recorrido por operador |
| Ajustes, Novedades, [Entrada](capturas/entrada.jpg) | | Índice a la izquierda; el mapa ocupa el marco |

También hay [tema oscuro](capturas/oscuro.jpg) y [celular](capturas/celular.jpg). El orden del menú y
el país por apartado no cambian.

## Cómo llevarlo al frontend

Cada fase deja Nexo funcionando y se puede publicar sola.

1. **Colores y letra.** Variables de `estilos.css` y Asap. Las tablas de los reportes se aíslan
   antes, para que no cambien.
2. **Marco.** `componentes/panel.tsx`: menú, cabecera en una línea y barra inferior en el celular.
3. **Piezas comunes.** Lista, detalle, medidor del día, filtros y tabla. Se prueban en Picking y
   pasan a Transferencia, Recepción y Despacho.
4. **Pestañas de los reportes.** CDs, ST y G12, una por una.
5. **Configuración y herramientas.** Servicios, rutas, activación, transferencias, lead time,
   atajos, tareas y mapa.
6. **Nora, simulación, ajustes, novedades y entrada.**
7. **Navidad y limpieza.** Adornos al marco, borrar estilos sin uso y escribir la versión nueva en
   `docs/diseno/normal/`.

En cada fase, copiar como imagen y descargar en Excel deben salir igual que hoy.

## Riesgos

- **Volumen real.** El boceto tiene pocas filas. Hay que probar con los datos de verdad.
- **El detalle quita 284 px.** Por debajo de 1240 px de ancho se abre encima, y en el celular desde
  abajo.
- **El G12 sigue con letra muy pequeña**, porque conserva su formato. Para leerlo está «Ampliar».

## Por decidir

1. Si se aprueba esta dirección.
2. Si en Capacidades cada día se sigue guardando con su propio botón, como hoy y en el boceto, o
   espera a un «Guardar» general, como en CDs.

## Qué se comprobó

En el boceto, por los 20 apartados y todas sus pestañas: tema claro a 1440, 768 y 375 px y oscuro a
1440, sin errores ni textos por debajo de 4,5 de contraste y sin nada que se salga. Las tablas de
los reportes no entran en esa medida, porque conservan sus colores. Se pulsaron 1.474 botones y
filas sin fallos. ST y G12 se compararon a ojo con el panel actual con datos de prueba.

No se probó con lector de pantalla ni con datos reales.
