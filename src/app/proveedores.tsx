"use client";

import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { NotasProvider } from "@/componentes/notas";
import { PreguntarProvider } from "@/componentes/preguntar";
import { PaisProvider } from "@/hooks/use-pais";
import { ApiError } from "@/lib/api/cliente";
import { MantenerDespierto } from "@/componentes/despierto";

export function Proveedores({ children }: { children: React.ReactNode }) {
  const [cliente] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Los datos vienen en vivo de Ripley y el backend ya le habla a un ritmo controlado:
            // no se reintenta un error de validación ni de permisos
            retry: (intentos, error) => intentos < 1 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
            staleTime: 5 * 60_000,
            // Un apartado oculto (no desmontado) deja de observar sus datos: se guardan
            // media hora para que al volver se vea al instante, sin «cargando»
            gcTime: 30 * 60_000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={cliente}>
      <PaisProvider>
        <NotasProvider>
          <PreguntarProvider>
            <MantenerDespierto />
            {children}
          </PreguntarProvider>
        </NotasProvider>
      </PaisProvider>
    </QueryClientProvider>
  );
}
