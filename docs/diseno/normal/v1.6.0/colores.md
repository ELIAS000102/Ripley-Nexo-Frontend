# Colores

Todos son variables de `src/estilos/estilos.css`. El oscuro cambia las mismas variables con
`html[data-tema="oscuro"]`.

## Los dos temas

| Variable | Para qué | Claro | Oscuro |
| --- | --- | --- | --- |
| `--lienzo` | Fondo de la página | `#e3e6ec` | `#0e0f13` |
| `--superficie` | Paneles y tarjetas | `#ffffff` | `#17181e` |
| `--superficie-2` | Cabeceras de tabla, zonas hundidas | `#f3f4f7` | `#1e2027` |
| `--campo` | Fondo de los campos | `#f4f5f8` | `#111217` |
| `--linea` | Bordes | `#d6d9e0` | `#2c2f38` |
| `--linea-2` | Separadores suaves | `#e6e8ed` | `#23262e` |
| `--tinta` | Texto principal | `#1b2430` | `#e7eaf0` |
| `--tinta-2` | Texto secundario | `#3f4a59` | `#c3c9d4` |
| `--apagado` | Subtítulos, rótulos, ayudas | `#5f6b7a` | `#99a3b3` |
| `--tenue` | Iconos y texto de menos peso | `#8a94a3` | `#6f7a8b` |
| `--primario` | Acción y selección | `#79057e` | `#b98ae0` |
| `--primario-hover` | Al pasar el ratón | `#600466` | `#c9a2e8` |
| `--primario-suave` | Fondo de lo elegido | `#efedf3` | `#261f32` |
| `--primario-borde` | Borde de lo elegido | `#d9c6e3` | `#4b3a63` |
| `--bien` / `--bien-suave` | Correcto, activo, con holgura | `#2f7d5b` / `#e6f2ec` | `#5cc394` / `#15291f` |
| `--alerta` / `--alerta-suave` | Cuidado, 80 % o más | `#a76a00` / `#fff4d4` | `#ffc83d` / `#2d2410` |
| `--mal` / `--mal-suave` | Error, lleno, borrar | `#c8192b` / `#fde9ea` | `#ff7a78` / `#321a1c` |

El menú lateral es oscuro en los dos temas:

| Variable | Claro | Oscuro |
| --- | --- | --- |
| `--lateral` | `#17181d` | `#0a0b0e` |
| `--lateral-2` (al pasar) | `#22232a` | `#15171c` |
| `--lateral-texto` | `#cdd0d8` | `#bcc1cb` |
| `--lateral-tenue` (rótulos) | `#858a96` | `#6e7482` |
| `--lateral-linea` | `#2a2c34` | `#1d1f26` |

En oscuro el primario es un lila claro, así que su botón lleva texto `#1d0a1f` en vez de blanco.

## La marca

Morado `#79057e`, coral `#fe6461`, rojo `#e41728` y amarillo `#ffc807`. Juntos solo aparecen en los
logos de Nexo y de Nora. El coral se usa además en toques sueltos: el día de hoy en el ST, el pin y la
camioneta de Simulación, y el punto de una novedad sin ver.

## Colores propios de un apartado

| Dónde | Colores |
| --- | --- |
| G12, por cuadro | Naranja `#e36c09` (DD Lima), azul `#4f81bd` (Pickup), morado `#7030a0` (Site to store), rojo `#c0504d` (Troncal), celeste `#2e9bbd` (Retiro cercano), amarillo `#d99a00` (Resumen) |
| CDs y ST, cabecera de tabla | `#1f2a44` y `#283553`; en oscuro, `#0d1220` y `#141b2c` |
| Atajos, por tipo (claro) | Picking `#2f7d5b`, recepción `#2b72b8`, despacho primario, OPL `#b8306e`, masivo `#a76a00`, transferencia `#4a5fae`, simulación `#d0600a` |
| Lead time | Matrices `#d0600a`, mallas primario, Regular verde |
| Mapa, un color por OPL | `#2563eb` `#d97706` `#059669` `#db2777` `#7c3aed` `#0891b2` `#65a30d` `#dc2626` `#4f46e5` `#a16207` |

**Escala de calor** de CDs y ST (`colorExcel` en `src/componentes/st/vistas.tsx`): saturación 70 %,
luz 72 % y un tono que va de verde (120, al 0 %) a amarillo (55, al 40 %) y a rojo (0, desde el
95 %). Es la misma en los dos temas, con la letra siempre oscura.

## Degradados

| Dónde | Degradado |
| --- | --- |
| Marca: avatar, etiqueta «Nueva» y tarjeta de permisos | `linear-gradient(135deg, #5c0461 0%, #79057e 55%, #b8306e 100%)` |
| Menú, página actual | `linear-gradient(90deg, rgba(185,138,224,.24), rgba(185,138,224,.08))`, con marca `#b98ae0` a la izquierda |
| Entrada clara, lado del mapa | `radial-gradient(120% 80% at 68% 38%, #e6e9ee 0%, #dadee6 55%, #ced3dc 100%)` |
| Fondo de la página | Cuatro luces radiales; ver [movimiento.md](movimiento.md) |
| Esqueleto de carga | `--linea-2` → `--superficie-2` → `--linea-2`, que se desliza |
| Celda del G12 | Relleno del color del cuadro al 30 % hasta su porcentaje |
| Día cerrado | Rayado a 135° entre `--superficie-2` y `--linea-2` |
| Más días a un lado | De la tinta al 14 % a transparente, en 56 px |
| Barra de avance de Nora | Del primario a `#d38ad6` |
| Avatar en oscuro | De `#b98ae0` a `#d38ad6` |
| Recorrido en Simulación | Del primario a una mezcla con coral |
| Novedades | De `--primario-suave` a transparente en la versión actual |

## Sombras

| Variable | Claro | Oscuro |
| --- | --- | --- |
| `--sombra-1` (tarjetas, botones) | `0 1px 2px rgba(27,36,48,.08), 0 2px 8px -4px rgba(27,36,48,.08)` | `0 0 0 1px rgba(255,255,255,.02)` |
| `--sombra-2` (lo que flota) | `0 10px 30px -12px rgba(27,36,48,.18)` | `0 14px 34px -14px rgba(0,0,0,.7)` |

## Contraste medido

La referencia es 4,5 a 1 para texto normal. En negrita, lo que no llega.

| Texto | Claro: panel / hundido / página | Oscuro: panel / hundido / página |
| --- | --- | --- |
| `--tinta` | 15,65 / 14,23 / 12,52 | 14,69 / 13,5 / 15,89 |
| `--apagado` | 5,43 / 4,93 / **4,34** | 6,95 / 6,39 / 7,52 |
| `--tenue` | **3,07** / **2,79** / **2,45** | **4,08** / **3,74** / **4,41** |
| `--primario` | 9,83 / 8,94 / 7,86 | 6,56 / 6,02 / 7,09 |
| `--bien` | 4,99 / 4,54 / **3,99** | 8,17 en panel |
| `--alerta` | **4,46** / **4,06** / **3,57** | 11,45 en panel |
| `--mal` | 5,79 / 5,26 / 4,63 | 7,01 en panel |

Sobre su propio fondo suave, en claro: bien **4,35**, alerta **4,07**, mal 4,96. Texto del botón
primario: 9,83 en claro y 6,97 en oscuro. Rótulos del menú: 5,13 en claro y **4,20** en oscuro.
