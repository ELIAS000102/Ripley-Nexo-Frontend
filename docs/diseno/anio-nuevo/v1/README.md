# Apariencia de Año Nuevo, versión 1

Sobre la [normal 1.6.0](../../normal/v1.6.0/README.md). Vista el 30 de diciembre de 2026, con datos inventados.

![La entrada](capturas/entrada-claro.jpg)

![El G12 en tema oscuro](capturas/g12-oscuro.jpg)

![La celebración de medianoche](capturas/celebracion.jpg)

## La idea

La noche en que Chile y Perú cambian de año, con dos horas de diferencia. Los adornos van en los bordes, en
el fondo y en las cargas; ninguno se pone sobre los datos. Colores, letra, tamaños y distribución son los
de la normal, y los reportes no cambian.

## Colores

| Variable | Claro | Oscuro |
| --- | --- | --- |
| `--an-oro` (el año) | `#a86f14` | `#ffd27a` |
| `--an-champan` (cargas) | `#e0a63a` | `#ffd27a` |
| `--an-fucsia` | `#c2317f` | `#ff86bd` |
| Fuegos (`lib/fuegos.ts`) | ciruela, oro, fucsia, turquesa y violeta hondos | los mismos, claros |

En el tema claro los fuegos son oscuros porque los pastel no se verían sobre el gris.

## Los adornos

| Dónde | Qué | Movimiento |
| --- | --- | --- |
| Fondo | Burbujas de champán que suben y, cada 3 a 7 s, un fuego. Detrás de los paneles y lejos de los títulos | Continuo |
| Entrada, panel del mapa | Fuegos en el mar y a los lados del país, cada 1,5 a 3,5 s | Continuo |
| Entrada, bajo el logo | El año en grande y lo que falta en Chile y en Perú. En el celular, bajo el formulario | La última cifra rueda del 6 al 7 al abrir |
| Logo de Nexo y de Nora | Gorro de fiesta | Se mece 0,9 s al pasar |
| Icono de la pestaña | La «N» con el gorro | — |
| Barra superior | Banderines, con brillos entre ellos | Los brillos laten cada 2,8 s |
| Título del apartado | Dos copas | Brindan una vez al llegar |
| Menú, arriba | Una bola de espejos y dos estrellas | Se mecen cada 6 s |
| Menú, página actual | La marca va de oro a violeta | — |
| Menú, abajo | Fuegos quietos, muy tenues, y la cuenta atrás de los dos países | Cada segundo el último día |
| Estados vacíos | [Un reloj en las doce](capturas/cds-vacio-claro.jpg) | — |
| Al entrar | «¡Feliz 2027! Preparando tu panel…» | — |

[Así queda el menú en el celular](capturas/menu-celular.jpg).

## Las cargas

| Normal | En Año Nuevo |
| --- | --- |
| Esqueleto gris | Con brillo de champán y violeta |
| Barra de avance en primario | Una mecha: la chispa corre hacia la punta |
| Giro | Un fuego que estalla, cada 1,25 s |
| Punto de «Actualizando» | Una chispa |

## La celebración

A la medianoche de Chile y, dos horas después, a la de Perú, si Nexo está abierto y a la vista:

1. Cae la noche sobre todo el panel y suben dos cohetes.
2. Un estallido se ordena hasta escribir el año con chispas, y caen papelitos.
3. Aparece «¡Feliz 2027, Chile!», o «Perú».
4. El año [se deshace](capturas/celebracion-final.jpg) entre los últimos fuegos.

Dura 10,5 s. No detiene el trabajo: un clic o una tecla la cierra y llega a lo que había debajo. Se puede
ver antes en Ajustes → Apariencia → «Ver la celebración».

## El saludo de cada persona

Quien no estaba a la medianoche recibe la celebración la primera vez que vuelve al panel, con su nombre:
«¡Feliz 2027, Ana!». Quien sí estaba la ve con su nombre a la medianoche de su equipo, y ya no se repite.

- **Una sola vez** por persona y navegador. Quien entre desde otro equipo la verá también ahí.
- **Todo enero**, a la hora del equipo de la persona. Después ya no sale sola.
- **Con cualquier apariencia**: también si ya volvió la navideña o la normal, o si está fijada la Normal.
- **Sin nombre** en el perfil, dice «¡Feliz 2027!».
- **Queda guardada**: en enero en [la campana](capturas/saludo-campana.jpg), con «Ver la celebración de
  nuevo», y el resto del año en la página de Novedades, en su fecha.
- **Si apagó el Año Nuevo** en sus Ajustes no le sale sola, pero la tiene en la campana, sin ver.

## Cómo se apaga

- **Para todos**: Ajustes → Apariencia para todos → Normal. Quita los adornos; la celebración y el saludo
  de enero siguen saliendo una vez.
- **Para uno**: Ajustes → Apariencia → Año Nuevo. Se recuerda en ese navegador.
- **Sin movimiento**: con «Efectos ligeros» o «reducir movimiento» no hay fuegos ni burbujas y los
  adornos quedan quietos; a medianoche sale solo el saludo.

## Dónde está en el código

| Archivo | Qué hace |
| --- | --- |
| `src/estilos/anio-nuevo.css` | Los adornos, colgados de `html[data-anio-nuevo="si"]` |
| `src/componentes/anio-nuevo.tsx` | Los fuegos del fondo y de la entrada, la cuenta atrás y la celebración |
| `src/lib/saludo-anio.ts` | El saludo de cada persona: el mensaje, si ya le salió y si lo ha visto |
| `src/lib/fuegos.ts` | El dibujo: fuegos, burbujas, papelitos y la cifra de chispas |
| `src/lib/anio-nuevo.ts` | Qué año se celebra, la medianoche de cada país y si se ve en este navegador |
| `src/lib/temporada.ts` | Lo común a las apariencias de temporada: activarse, apagarse y recordarlo |
| `src/componentes/temporada.tsx` | Pone la marca en `<html>` y el icono con gorro |
| `src/lib/apariencia.ts` | La elegida para todos y las fechas |
| `public/marca/gorro-fiesta.svg` | El gorro |
