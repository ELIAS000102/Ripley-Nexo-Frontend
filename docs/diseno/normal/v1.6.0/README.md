# Apariencia normal, versión 1.6.0

Commit `03200c5`, 30 de diciembre de 2026.

**Qué cambió desde la [1.5.2](../v1.5.2/README.md):** el menú lateral se pliega, el botón de tema pasa
de la barra al pie del menú y el tema cambia como un foco que sale del botón. Los colores, la letra y
los apartados son los mismos.

**Después, el mismo día:** las cuatro [capacidades](apartados/capacidades.md) con tira de días, barras
de uso y panel a la derecha; los relojes de Perú y Chile en la barra; el menú se desliza al plegarse y el foco del tema ya no lleva destello.

![Reporte de CDs en tema claro](../v1.5.2/capturas/cds-claro.jpg)

## En una frase

Una herramienta de trabajo sobria: fondo gris azulado con luces muy lentas, paneles blancos de
borde fino, menú casi negro y ciruela solo donde se actúa o donde uno está.

## Las reglas

1. **Un solo primario por vista.** El botón ciruela es la acción principal; lo demás es blanco con
   borde o solo texto.
2. **El color significa algo.** Verde es bien, ámbar es cuidado, rojo es mal o lleno, gris es
   inactivo y ciruela es selección o acción. Los colores del G12 vienen del Excel y solo se usan ahí.
3. **Las mismas piezas en todas partes**: cabecera, pestañas, barra de estado, tabla y panel
   flotante.
4. **Pocas tarjetas apiladas.** Primero la barra, después las cifras y después la tabla.
5. **El país es de cada apartado** y se elige arriba a la derecha.
6. **Lo que se mueve dice algo**: que carga, que cambió o que hay una alerta. El resto queda quieto.

## Documentos

| Documento | Qué cuenta |
| --- | --- |
| [colores.md](colores.md) | Los dos temas, la marca, los degradados y el contraste medido |
| [tipografia.md](tipografia.md) | Fuentes, tamaños, pesos y escala según la pantalla |
| [distribucion.md](distribucion.md) | El armazón, los tipos de página y el celular |
| [componentes.md](componentes.md) | Botones, campos, tablas, paneles y etiquetas |
| [movimiento.md](movimiento.md) | Transiciones, animaciones, fondo y efectos |
| [avisos.md](avisos.md) | Notas, campana, monitoreo, confirmaciones, errores y cargas |
| [apartados/](apartados/entrada.md) | [Entrada](apartados/entrada.md), [reportes](apartados/reportes.md), [capacidades y configuración](apartados/capacidades.md), [herramientas](apartados/herramientas.md) y [Nora y cuenta](apartados/nora-y-cuenta.md) |

Las [capturas](../v1.5.2/capturas/) son de 1440 × 900 (celular, 375 × 812), con datos inventados. En algunas
sale abajo a la derecha un círculo negro con una «N»: es el distintivo de Next.js en desarrollo, no
forma parte de Nexo. Son las de la 1.5.2: el botón de tema sale todavía en la barra.

## Dónde está en el código

Dieciocho hojas de CSS propio en `src/estilos/`, sin Tailwind ni librería de componentes.

| Hoja | Qué lleva |
| --- | --- |
| `estilos.css` | Variables de los dos temas, fondo, botones, campos, entrada, menú, barra, notas |
| `capacidad.css` | Las cuatro capacidades: tira, lista de días y panel |
| `lista.css`, `calendario.css` | Paneles flotantes, desplegables, calendario, casillas, deslizador y barra de grupo |
| `reporte.css`, `st.css` | Reporte de CDs y Reporte ST |
| `g12.css`, `g12-pestanas.css` | G12: plantilla, cajón, progreso, pestañas y confirmaciones |
| `leadtime.css`, `atajos.css`, `tareas.css`, `simulacion.css` | Una por herramienta |
| `secciones.css` | Nora, Ajustes, Novedades, píldora del monitoreo y permisos |
| `responsivo.css` | Ajustes de pantallas chicas |
| `menu.css` | Menú plegado y cambio de tema con foco |
| `relojes.css` | La hora de Perú y Chile |
| `navidad.css` | La [apariencia navideña](../../navidad/v1/README.md) |
| `anio-nuevo.css` | La [apariencia de Año Nuevo](../../anio-nuevo/v1/README.md) |

El tema se fija antes de pintar (`SCRIPT_TEMA` en `src/app/layout.tsx`), así que no hay destello de
claro a oscuro al abrir.
