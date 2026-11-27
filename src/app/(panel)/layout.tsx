"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Icono } from "@/componentes/icono";
import { Segmento } from "@/componentes/controles";
import { BotonTema } from "@/componentes/boton-tema";
import { useNotificar } from "@/componentes/notas";
import { cerrarTodos } from "@/componentes/flotante";
import { useSesion } from "@/hooks/use-sesion";
import { NOMBRE_PAIS, usePais } from "@/hooks/use-pais";
import { auth, notificaciones } from "@/lib/api/rutas";
import { olvidarSesion } from "@/lib/api/sesion";
import { buscarEnMenu, MENU } from "@/lib/menu";
import { hace } from "@/lib/fechas";
import { Marca } from "@/componentes/marca";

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
          {!donde?.item.sinPais && <SelectorPais />}
          <BotonTema />
          <Campana />
        </header>
        <div className="contenido" key={ruta}>
          {children}
        </div>
      </div>
    </div>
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

/* Los avisos de las rutinas: la campana con los que no se han leído */
function Campana() {
  const [abierta, setAbierta] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const notificar = useNotificar();
  const consulta = useQuery({ queryKey: ["notificaciones"], queryFn: notificaciones.listar, refetchInterval: 60_000, staleTime: 30_000 });
  const sinLeer = consulta.data?.sinLeer ?? 0;
  const avisos = consulta.data?.avisos.slice(0, 8) ?? [];

  useEffect(() => {
    if (!abierta) return;
    const fuera = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node) && !boton.current?.contains(e.target as Node)) setAbierta(false);
    };
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  }, [abierta]);

  const tono = (t: string) => (/detenida|fall/i.test(t) ? "var(--mal)" : /completada|probada/.test(t) ? "var(--bien)" : "var(--primario)");

  return (
    <>
      <button ref={boton} className="btn icono fantasma campana" aria-label={`Avisos${sinLeer ? `, ${sinLeer} sin leer` : ""}`} aria-expanded={abierta} onClick={() => setAbierta(!abierta)}>
        <Icono nombre="campana" />
        {sinLeer > 0 && <span className="n">{sinLeer > 99 ? "99+" : sinLeer}</span>}
      </button>
      <div ref={caja} className={`bandeja${abierta ? "" : " cerrado"}`} role="dialog" aria-label="Avisos">
        <header>
          <b style={{ fontWeight: 600 }}>Avisos</b>
          <button
            className="btn fantasma chico"
            disabled={!sinLeer}
            onClick={async () => {
              await notificaciones.marcarTodas().catch(() => null);
              await consulta.refetch();
              setAbierta(false);
              notificar("Avisos marcados como leídos");
            }}
          >
            Marcar como leídos
          </button>
        </header>
        {consulta.isError && <div className="aviso apagado">No se pudieron leer los avisos: {(consulta.error as Error).message}</div>}
        {!consulta.isError && !avisos.length && <div className="aviso apagado">No hay avisos.</div>}
        {avisos.map((a) => (
          <div className="aviso" key={a.id} style={a.leida ? { opacity: 0.7 } : undefined}>
            <span className="punto" style={{ background: tono(a.tipo) }} />
            <div>
              <b style={{ fontWeight: 500 }}>{a.titulo}</b>
              <div className="apagado" style={{ fontSize: 12.5 }}>
                {a.mensaje}
              </div>
              <div className="tenue" style={{ fontSize: 12, marginTop: 2 }}>
                {hace(a.creado_en)}
              </div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
