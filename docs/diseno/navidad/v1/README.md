# Apariencia navideña, versión 1

Sobre la [normal 1.5.2](../../normal/v1.5.2/README.md). Vista el 30 de diciembre de 2026.

![Navidad en tema claro](capturas/cds-claro.jpg)

![Navidad en tema oscuro](capturas/g12-oscuro.jpg)

## La idea

Que se note la fiesta sin estorbar el trabajo. Los adornos van en los bordes y en las cargas; ninguno se
pone sobre los datos. Colores, letra, tamaños y distribución son los de la normal.

## Colores

| Variable | Valor |
| --- | --- |
| `--nv-rojo` | `#e41728` |
| `--nv-verde` | `#1f9d55` |
| `--nv-oro` | `#ffc807` |
| `--nieve` | `84, 108, 158` en claro; `255, 255, 255` en oscuro |

La nieve es azulada en el tema claro porque blanca no se vería.

## Los adornos

| Dónde | Qué | Movimiento |
| --- | --- | --- |
| Fondo | Nieve, detrás de los paneles. Hasta 140 copos; los grandes tienen seis brazos y caen más rápido | Continuo |
| Logo de Nexo y de Nora | Gorro en la «N» | Se mece 0,9 s al pasar |
| Icono de la pestaña | La «N» con gorro | — |
| Barra superior | Guirnalda de luces | Titila cada 2,4 s, en dos tandas |
| Título del apartado | Acebo al lado | — |
| Menú, arriba | Tres bolas colgando | Se mecen cada 7 s |
| Menú, página actual | La marca es un bastón de caramelo | — |
| Menú, abajo | Copos quietos y nieve sobre el pie | — |
| Estados vacíos | Un arbolito | — |
| Sonido de los avisos | «Campanas navideñas» | — |

## Las cargas

| Normal | En Navidad |
| --- | --- |
| Esqueleto gris | Con brillo rojo y verde |
| [Barra de avance](capturas/g12-actualizando-y-monitoreo.jpg) en primario | Bastón de caramelo que avanza |
| Giro | Copo de nieve, 2,4 s por vuelta |
| Punto de «Actualizando» | Bola de árbol que se mece |

La [entrada](capturas/entrada-oscuro.jpg) lleva el gorro en el logo y la nieve del lado del formulario.

## Cómo se apaga

- **Para todos**: Ajustes → Apariencia para todos → Normal.
- **Para uno**: Ajustes → Apariencia. Se recuerda en ese navegador.
- **Sin movimiento**: con «Efectos ligeros» o «reducir movimiento» no hay nieve y los adornos quedan
  quietos.

## Dónde está en el código

| Archivo | Qué hace |
| --- | --- |
| `src/estilos/navidad.css` | Los adornos, colgados de `html[data-navidad="si"]` |
| `src/componentes/navidad.tsx` | La nieve |
| `src/componentes/temporada.tsx` | Pone la marca en `<html>` y el icono con gorro |
| `src/lib/navidad.ts` | Si se ve o no en este navegador |
| `src/lib/apariencia.ts` | La elegida para todos y las fechas |
| `public/marca/gorro-navidad.svg` | El gorro |

Sin ese atributo no queda nada en pantalla: se comprobó pasando de una a otra.

## Plantilla para otra temporada

Un documento como este debería decir: la idea en dos frases, los colores que añade, la tabla de adornos
con su movimiento, qué cambia en las cargas, cómo se apaga y sus archivos.
