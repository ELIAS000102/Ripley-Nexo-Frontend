"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Icono } from "@/componentes/icono";
import { Segmento } from "@/componentes/controles";
import { BotonTema } from "@/componentes/boton-tema";
import { useNotificar } from "@/componentes/notas";
import { cerrarTodos } from "@/componentes/flotante";
import { useSesion } from "@/hooks/use-sesion";
import { NOMBRE_PAIS, usePais } from "@/hooks/use-pais";
import { auth } from "@/lib/api/rutas";
import { olvidarSesion } from "@/lib/api/sesion";
import { buscarEnMenu, MENU } from "@/lib/menu";
import { Marca } from "@/componentes/marca";
import { Campana } from "@/componentes/campana";
import { AvisoMonitoreo, MarcaMenuG12, PermisosMonitoreo, VigiaG12Provider } from "@/componentes/vigia-g12";

/**
 * Todo lo que exige sesión. Sin sesión, a «Entrar» (y de vuelta aquí después).
 * El backend decide de verdad: si el token caduca el cliente lo renueva, y si
 * no puede, olvida la sesión y este layout manda a «Entrar».
 */
export default function LayoutPanel({ children }: { children: React.ReactNode }) {
  const { sesion, lista } = useSesion();
  const router = useRouter();
  const ruta = usePathname();
  const [menuAbierto, setMenuAbierto] = useState(false);

  useEffect(() => {
    if (lista && !sesion) router.replace(`/entrar?volver=${encodeURIComponent(ruta)}`);
  }, [lista, sesion, ruta, router]);

  // Al cambiar de página se cierra lo que estuviera flotando
  useEffect(() => {
    cerrarTodos();
    setMenuAbierto(false);
    window.scrollTo({ top: 0 });
  }, [ruta]);

  // En el celular el menú es un cajón: Esc lo cierra
  useEffect(() => {
    if (!menuAbierto) return;
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && setMenuAbierto(false);
    document.addEventListener("keydown", alTeclear);
    return () => document.removeEventListener("keydown", alTeclear);
  }, [menuAbierto]);

  if (!lista || !sesion) return null;
  const u = sesion.usuario;
  const nombre = [u.nombre, u.apellido].filter(Boolean).join(" ") || u.email.split("@")[0];
  const iniciales = (u.nombre?.[0] ?? u.email[0]).toUpperCase() + (u.apellido?.[0] ?? "").toUpperCase();
  const donde = buscarEnMenu(ruta);

  return (
    <VigiaG12Provider>
    <div className={`panel${menuAbierto ? " menu-abierto" : ""}`}>
      <div className="velo-menu" aria-hidden="true" onClick={() => setMenuAbierto(false)} />
      <aside className="lateral" aria-label="Menú">
        <div className="logo">
          <Marca alto={30} />
          <button className="btn icono fantasma chico cerrar-menu" aria-label="Cerrar el menú" onClick={() => setMenuAbierto(false)}>
            <Icono nombre="cerrar" />
          </button>
        </div>
        <nav className="menu" aria-label="Secciones">
          {MENU.map((g) => (
            <div className="menu-grupo" key={g.titulo}>
              <p>
                {g.titulo}
                {g.pendiente && <span className="p">pendiente</span>}
              </p>
              {g.items.map((i) => (
                <Link key={i.ruta} href={i.ruta} className={g.pendiente || i.pendiente ? "pendiente" : ""} aria-current={i.ruta === ruta ? "page" : undefined} title={i.pendiente ? "Pendiente" : undefined}>
                  <Icono nombre={i.icono} />
                  {i.titulo}
                  {i.ruta === "/reportes/g12" && <MarcaMenuG12 />}
                </Link>
              ))}
            </div>
          ))}
        </nav>
        <div className="lateral-pie">
          <span className="avatar">{iniciales}</span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <b style={{ fontWeight: 500, fontSize: 13 }}>{nombre}</b>
            <div className="tenue" style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis" }}>
              {u.email}
            </div>
          </div>
          <BotonSalir />
        </div>
      </aside>

      <div className="principal">
        <header className="barra">
          <button className="btn icono fantasma abrir-menu" aria-label="Abrir el menú" aria-expanded={menuAbierto} onClick={() => setMenuAbierto(true)}>
            <Icono nombre="menu" />
          </button>
          <Marca variante="simbolo" alto={20} clase="marca-barra" />
          <div className="miga">
            {donde ? (
              <>
                <span className="miga-grupo">
                  {donde.grupo.titulo} <Icono nombre="derecha" estilo={{ width: 14, height: 14 }} />
                </span>
                <b>{donde.item.titulo}</b>
              </>
            ) : null}
          </div>
          <span className="espacio" />
          <AvisoMonitoreo />
          {!donde?.item.sinPais && <SelectorPais />}
          <BotonTema />
          <Campana />
        </header>
        <div className="contenido" key={ruta}>
          {children}
        </div>
        <PermisosMonitoreo />
      </div>
    </div>
    </VigiaG12Provider>
  );
}

function SelectorPais() {
  const { pais, setPais } = usePais();
  const notificar = useNotificar();
  return (
    <Segmento
      etiqueta="País"
      valor={pais}
      onCambio={(p) => {
        if (p === pais) return;
        setPais(p);
        notificar(`Consultando ${NOMBRE_PAIS[p]}`, "Las búsquedas usan el token de Ripley de ese país.", "primario");
      }}
      opciones={[
        { valor: "PE", texto: <TextoPais largo="Perú" corto="PE" /> },
        { valor: "CL", texto: <TextoPais largo="Chile" corto="CL" /> },
      ]}
    />
  );
}

/** En el celular el país se abrevia (PE / CL) para que la barra quepa */
const TextoPais = ({ largo, corto }: { largo: string; corto: string }) => (
  <>
    <span className="pais-largo">{largo}</span>
    <span className="pais-corto">{corto}</span>
  </>
);

function BotonSalir() {
  const router = useRouter();
  const notificar = useNotificar();
  const cliente = useQueryClient();
  return (
    <button
      className="btn icono fantasma chico"
      aria-label="Cerrar sesión"
      onClick={async () => {
        await auth.salir().catch(() => null);
        olvidarSesion();
        cliente.clear();
        router.replace("/entrar");
        notificar("Sesión cerrada");
      }}
    >
      <Icono nombre="salir" />
    </button>
  );
}
