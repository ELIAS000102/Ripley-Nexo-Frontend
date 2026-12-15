# Ripley Track — frontend

El panel web de Ripley Track en Next.js. Habla con el backend NestJS
(`../../ripley-track-backend`) y reemplaza poco a poco al panel de prueba de un solo archivo
(`Ripley-Track-v1.html`). De ese panel solo se toma cómo se comunica con el backend; el diseño
es propio.

## Puesta en marcha

```bash
cp .env.example .env.local   # y ajusta NEXT_PUBLIC_API_URL
npm install
npm run dev                  # http://localhost:3000, o: npm run dev -- -p 3001
```

Si el backend corre en local en el puerto 3000, arranca el frontend en otro puerto
(`-p 3001`). El backend tiene CORS abierto, así que no hace falta ningún proxy.

## Publicarlo en AWS Amplify

Amplify compila el repositorio en cada push a `main`. Al crear la app:

| Campo | Valor |
| --- | --- |
| Root directory | `./` |
| Framework | Next.js |
| Install command | `npm ci` |
| Build command | `npx @aws-amplifygen3/adapter-nextjs` (el que propone Amplify) |
| Output directory | `.amplify` |
| Variable de entorno | `NEXT_PUBLIC_API_URL` = la dirección del backend, con `https://` y sin barra final |

`NEXT_PUBLIC_API_URL` queda fija al compilar: si cambia el backend, hay que cambiarla en Amplify
y volver a desplegar. `next.config.ts` hace fallar la compilación si falta o no es `https://`
(salvo `http://localhost`), para no publicar un panel que no llega al backend.

## Qué hay

| Ruta | Qué es |
| --- | --- |
| `/entrar` | Iniciar sesión y crear una cuenta |
| `/picking`, `/despacho`, `/recepcion`, `/transferencia` | Capacidad por día de cada agenda, con su edición |
| `/reportes/cds`, `/reportes/st`, `/reportes/g12` | Reportes de centros de distribución, ST y G12 |
| `/configuracion/*` | Servicios por OPL, activación masiva y transferencias entre sucursales |
| `/herramientas/*` | Simulación, lead time y atajos |
| `/nora` | Chat con el agente Nora |
| `/ajustes` | Perfil, apariencia, avisos del monitoreo y token de Ripley por país |

Arriba, en todas las pantallas: el país del apartado (Perú o Chile, cada apartado recuerda el
suyo), el tema, la campana con los avisos y el menú de la cuenta.

## Navegación sin recargas

- Con `cacheComponents`, Next no desmonta el apartado que se deja: lo oculta (React
  `<Activity>`) y al volver sigue como estaba (lo escrito, los filtros, la página de la tabla).
  Guarda así los últimos apartados visitados.
- Nora y Ajustes los pinta el propio panel (`src/componentes/panel.tsx`) y nunca se
  desmontan: sus rutas devuelven `null`. Una respuesta de Nora que llega mientras se está en
  otro apartado se ve al volver.
- Como los efectos se repiten al volver a mostrar un apartado, lo que solo debe pasar cuando
  algo cambia de verdad (consultar, volver a la página 1) usa `useAlCambiar`
  (`src/hooks/use-al-cambiar.ts`).
- Efectos visuales (Ajustes › Apariencia): en «Automático», un equipo sin aceleración gráfica o
  con pocos núcleos o poca memoria usa los «Ligeros» (fondo quieto, sin desenfoque), que no
  repintan la pantalla en cada cuadro (`src/lib/efectos.ts`).

## Cómo habla con el backend

Todo pasa por `src/lib/api/cliente.ts`:

- La dirección sale de `NEXT_PUBLIC_API_URL`.
- Cada petición lleva `Authorization: Bearer <accessToken>`. Ante un `401`, el cliente renueva
  la sesión con `/auth/refresh` una sola vez (aunque fallen varias peticiones a la vez) y repite
  la petición. Si no puede renovarla, olvida la sesión y la app vuelve a «Entrar».
- Los errores de NestJS (`message` como texto o como lista) llegan como `ApiError` con un texto
  legible.
- Incluye `descargar()`, para los Excel (el nombre sale de `Content-Disposition`), y
  `leerFlujo()`, para los flujos NDJSON de la v3 de Silvana.

Las rutas tipadas están en `src/lib/api/rutas.ts`, y las conversiones de fecha que pide cada
ruta, en `src/lib/fechas.ts`.

## Pila

Next.js 16 (App Router con `cacheComponents`; la sesión vive en el navegador, así que las
pantallas del panel son componentes de cliente), React 19, TanStack Query, CSS propio
(`src/estilos/`) y la familia IBM Plex.

## Scripts

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Compila para producción |
| `npm run start` | Sirve lo compilado |
| `npm run lint` | ESLint |
