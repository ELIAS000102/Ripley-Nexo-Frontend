# Registro de diseño de Ripley Nexo

Cómo se ve Nexo en cada una de sus apariencias, con sus versiones: colores, letra, componentes,
movimiento, avisos y cada apartado. Sirve para saber cómo era algo, volver a ello o copiarlo en
una apariencia nueva.

Se escribió el 30 de diciembre de 2026 recorriendo Nexo en el navegador (con datos inventados) y
leyendo su código en `b38b14b`. Si un documento y el código no coinciden, manda el código.

## Qué hay

| Carpeta | Qué guarda | Estado |
| --- | --- | --- |
| [normal/](normal/README.md) | La apariencia de todo el año, con su historial | En uso: [v1.6.0](normal/v1.6.0/README.md) |
| [navidad/](navidad/README.md) | La de temporada, que se pone encima de la normal | En uso: [v1](navidad/v1/README.md) |
| [anio-nuevo/](anio-nuevo/README.md) | La de los días de Año Nuevo, también encima de la normal | En uso: [v1](anio-nuevo/v1/README.md) |
| [anteriores/](anteriores/README.md) | Los diseños que hubo antes de Nexo | Retirados |
| [propuestas/](propuestas/nexo-2/README.md) | Diseños dibujados que aún no están en Nexo | Nexo 2: se eligió conservar el diseño original; solo pasaron el menú plegable y el botón de tema |
| [revisiones/](revisiones/2026-12-30.md) | Lo que se encontró al revisar el diseño | Última: 2026-12-30 |

## Las dos capas

- **La base** es la apariencia normal, en tema claro y en oscuro. Todo el diseño sale de ella.
- **Las de temporada** son una capa encima: añaden adornos sin cambiar colores, tamaños ni
  distribución. Al quitarlas queda la normal intacta.

Un desarrollador elige la de todos en Ajustes → Apariencia para todos (`Por fecha`, `Normal`,
`Navidad`, `Año Nuevo`). Cada persona elige además su tema, su tamaño y sus efectos, y puede apagar los
detalles de temporada en su navegador.

## Cómo mantenerlo

- **Un retoque** (un color, un tamaño): corrige el documento de la versión en uso.
- **Un cambio de diseño que se nota**: copia la carpeta de la versión en uso con el número nuevo
  (el de `src/lib/novedades.ts`), cambia lo que toque en la copia y añade su fila al historial.
  La carpeta anterior no se vuelve a tocar.
- **Una apariencia de temporada nueva**: crea `nombre/v1/` con la plantilla de
  [navidad/v1](navidad/v1/README.md). En el código: su entrada en
  `src/lib/apariencia.ts`, su valor en el backend (`src/apariencia/dto`), sus detalles con
  `crearTemporada` (`src/lib/temporada.ts`), su sitio en `src/componentes/temporada.tsx` y su
  hoja de estilos colgada de un atributo de `<html>`.
- **Las capturas** van en `capturas/` dentro de su versión, siempre con datos inventados.
