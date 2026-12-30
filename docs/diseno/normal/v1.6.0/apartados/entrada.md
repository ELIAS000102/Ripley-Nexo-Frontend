# Entrada y registro

Ruta `/entrar`. Es la única página sin el armazón del panel.

![Entrada en tema claro](../../v1.5.2/capturas/entrada-claro.jpg)

**Distribución.** Dos mitades. A la izquierda, el logo arriba, el mapa del Perú y abajo el titular «La
capacidad de cada agenda, día por día.» (30 px). A la derecha, el formulario centrado. En pantallas
estrechas queda solo el formulario, con el logo encima.

**Fondo del mapa.** En claro, gris azulado con el país en gris muy claro; en oscuro, casi negro. Solo las
rutas van en primario.

**Formulario.** Título, frase de ayuda, botón de tema y el segmento «Entrar / Crear cuenta». Entrar pide
correo y contraseña. [Crear cuenta](../../v1.5.2/capturas/registro-claro.jpg) pide nombre, apellido, correo,
contraseña (8 caracteres como mínimo) y tienda, que es opcional. Un solo botón, a todo el ancho.

**Movimiento.** El mapa se traza en 2,2 s y salen las rutas desde el CD Villa El Salvador. Una estela
recorre cada una y al llegar deja una onda. La de Iquitos va punteada: es la aérea.

**Estados**

| Estado | Cómo se ve |
| --- | --- |
| [Error](../../v1.5.2/capturas/entrada-oscuro-error.jpg) | Franja roja suave sobre los campos: «Correo o contraseña incorrectos.» |
| Sesión vencida | Franja ámbar que explica por qué hay que volver a entrar (visto solo en el código) |
| [Entrando](../../v1.5.2/capturas/entrada-preparando.jpg) | La página se vela y desenfoca; giro, «Hola, Ana», «Preparando tu panel…» y una barra |
