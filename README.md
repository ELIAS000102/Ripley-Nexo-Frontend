# Ripley Track — frontend

El panel web de Ripley Track en Next.js. Habla con el backend NestJS
(`../../ripley-track-backend`) y reemplaza poco a poco al panel de prueba de un solo archivo
(`Ripley-Track-v1.html`). De ese panel solo se toma cómo se comunica con el backend; el diseño
es propio y está descrito en [DESIGN.md](DESIGN.md).

## Puesta en marcha

```bash
cp .env.example .env.local   # y ajusta NEXT_PUBLIC_API_URL
npm install
npm run dev                  # http://localhost:3000, o: npm run dev -- -p 3001
```

Si el backend corre en local en el puerto 3000, arranca el frontend en otro puerto
(`-p 3001`). El backend tiene CORS abierto, así que no hace falta ningún proxy.

## Qué hay

| Ruta | Estado |
| --- | --- |
| `/entrar` | Iniciar sesión y crear una cuenta |
| `/agendas/picking` | Almacén, agenda, tira de capacidad por día y edición de un día |
| `/ajustes` | Perfil y token de Ripley por país |
| El resto del menú | Pantalla que dice que la sección aún no está aquí |

Arriba, en todas las pantallas: el país (Perú o Chile, se recuerda), la campana con los avisos
de las rutinas (se consulta cada 15 s) y el menú de la cuenta.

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

Next.js 16 (App Router; la sesión vive en el navegador, así que las pantallas del panel son
componentes de cliente), Tailwind CSS 4, shadcn/ui sobre Radix, Aceternity UI (riel lateral y
fondo de la entrada), TanStack Query y la fuente Archivo.

## Scripts

| Script | Qué hace |
| --- | --- |
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Compila para producción |
| `npm run start` | Sirve lo compilado |
| `npm run lint` | ESLint |
