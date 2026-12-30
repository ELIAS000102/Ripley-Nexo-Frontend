"use client";

import { Activity, useEffect, useRef, useState, type ComponentType } from "react";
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
import { Bandera } from "@/componentes/bandera";
import { auth } from "@/lib/api/rutas";
import { olvidarSesion } from "@/lib/api/sesion";
import { conDeslizamiento } from "@/lib/deslizar";
import { escala } from "@/lib/escala";
import { buscarEnMenu, estaEnMas, MENU_ABAJO, MENU_ARRIBA, MENU_MAS, type GrupoMenu } from "@/lib/menu";
import { Marca } from "@/componentes/marca";
import { Campana } from "@/componentes/campana";
import { Relojes } from "@/componentes/relojes";
import { CuentaAnio } from "@/componentes/anio-nuevo";
import { AvisoMonitoreo, MarcaMenuG12, PermisosMonitoreo, VigiaG12Provider } from "@/componentes/vigia-g12";
import { EnVivoProvider } from "@/componentes/en-vivo";
import { PaginaNora } from "@/componentes/silvana/pagina-nora";
import { PaginaAjustes } from "@/componentes/ajustes/pagina-ajustes";

/** Los apartados que el layout pinta él mismo y nunca desmonta (sus rutas devuelven null) */
const SIEMPRE_VIVAS: Record<string, ComponentType> = { "/nora": PaginaNora, "/ajustes": PaginaAjustes };

/**
 * Todo lo que exige sesión. Sin sesión, a «Entrar» (y de vuelta aquí después).
 * El backend decide de verdad: si el token caduca el cliente lo renueva, y si
 * no puede, olvida la sesión y este layout manda a «Entrar».
 */
export function Panel({ children }: { children: React.ReactNode }) {
  const { sesion, lista } = useSesion();
  const router = useRouter();
  const ruta = usePathname();
  const [menuAbierto, setMenuAbierto] = useState(false);
  const [plegado, setPlegado] = useState(menuPlegado);
  const principal = useRef<HTMLDivElement>(null);
  /*
   * Nora y Ajustes se montan la primera vez que se abren y ya no se desmontan:
   * al irse a otro apartado quedan ocultas con lo escrito, el chat abierto y la
   * respuesta que esté llegando. (Los demás apartados los conserva Next, los
   * últimos que se visitaron: ver next.config.ts.)
   */
  const [vivas, setVivas] = useState<string[]>(() => (SIEMPRE_VIVAS[ruta] ? [ruta] : []));
  if (SIEMPRE_VIVAS[ruta] && !vivas.includes(ruta)) setVivas([...vivas, ruta]);

  useEffect(() => {
    if (lista && !sesion) router.replace(`/entrar?volver=${encodeURIComponent(ruta)}`);
  }, [lista, sesion, ruta, router]);

  // Al cambiar de página se cierra el cajón del menú (en el render, no en un efecto)…
  const [rutaDelMenu, setRutaDelMenu] = useState(ruta);
  if (rutaDelMenu !== ruta) {
    setRutaDelMenu(ruta);
    setMenuAbierto(false);
  }

  // …y lo que estuviera flotando, y se vuelve arriba
  useEffect(() => {
    cerrarTodos();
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
  const alternarPlegado = () => {
    const nuevo = !plegado;
    conDeslizamiento(principal.current, () => setPlegado(nuevo));
    try {
      localStorage.setItem(CLAVE_PLEGADO, nuevo ? "si" : "no");
    } catch {
      /* sin localStorage solo no se recuerda */
    }
  };

  return (
    <EnVivoProvider>
    <VigiaG12Provider>
    <div className={`panel${menuAbierto ? " menu-abierto" : ""}${plegado ? " plegado" : ""}`}>
      <div className="velo-menu" aria-hidden="true" onClick={() => setMenuAbierto(false)} />
      <Lateral>
        <div className="logo">
          <Marca alto={30} />
          <Marca variante="simbolo" alto={26} clase="marca-plegada" />
          <button type="button" className="plegar-menu" aria-label={plegado ? "Desplegar el menú" : "Plegar el menú"} aria-expanded={!plegado} data-etiqueta="Desplegar el menú" title={plegado ? undefined : "Plegar el menú"} onClick={alternarPlegado}>
            <Icono nombre="izquierda" />
          </button>
          <button className="btn icono fantasma chico cerrar-menu" aria-label="Cerrar el menú" onClick={() => setMenuAbierto(false)}>
            <Icono nombre="cerrar" />
          </button>
        </div>
        <nav className="menu" aria-label="Secciones">
          {MENU_ARRIBA.map((g) => (
            <GrupoDelMenu key={g.titulo} grupo={g} ruta={ruta} />
          ))}
          <GrupoMas ruta={ruta} />
          {MENU_ABAJO.map((g) => (
            <GrupoDelMenu key={g.titulo} grupo={g} ruta={ruta} />
          ))}
        </nav>
        <Relojes clase="en-menu" />
        <CuentaAnio sitio="menu" />
        <div className="lateral-pie">
          <span className="avatar" data-etiqueta={nombre}>
            {iniciales}
          </span>
          <div className="lateral-quien">
            <b>{nombre}</b>
            <div className="tenue">{u.email}</div>
          </div>
          <BotonTema chico />
          <BotonSalir />
        </div>
      </Lateral>

      <div ref={principal} className="principal">
        <header className="barra">
          <button className="btn icono fantasma abrir-menu" aria-label="Abrir el menú" aria-expanded={menuAbierto} onClick={() => setMenuAbierto(true)}>
            <Icono nombre="menu" />
          </button>
          <Marca variante="simbolo" alto={20} clase="marca-barra" />
          <div className="miga">
            {donde ? (
              <>
                {donde.grupo.titulo !== donde.item.titulo && (
                  <span className="miga-grupo">
                    {donde.grupo.titulo} <Icono nombre="derecha" estilo={{ width: 14, height: 14 }} />
                  </span>
                )}
                <b>{donde.item.titulo}</b>
              </>
            ) : null}
          </div>
          <span className="espacio" />
          <AvisoMonitoreo />
          <Relojes clase="en-barra" />
          {!donde?.item.sinPais && <SelectorPais />}
          <Campana />
        </header>
        <div className="contenido">
          {children}
          {vivas.map((r) => {
            const Pagina = SIEMPRE_VIVAS[r];
            return (
              <Activity key={r} mode={r === ruta ? "visible" : "hidden"} name={r}>
                <Pagina />
              </Activity>
            );
          })}
        </div>
        <PermisosMonitoreo />
      </div>
    </div>
    </VigiaG12Provider>
    </EnVivoProvider>
  );
}

const CLAVE_PLEGADO = "nexo:menu-plegado";

/** ¿Se dejó el menú plegado a solo iconos? (En tableta y celular no aplica: ahí es un cajón) */
function menuPlegado() {
  try {
    return localStorage.getItem(CLAVE_PLEGADO) === "si";
  } catch {
    return false;
  }
}

/**
 * El menú lateral. Plegado quedan solo los iconos, y el nombre de cada uno sale
 * al lado al pasar por encima o al llegar con el teclado (`data-etiqueta`).
 */
function Lateral({ children }: { children: React.ReactNode }) {
  const caja = useRef<HTMLElement>(null);
  const [pista, setPista] = useState<{ texto: string; y: number } | null>(null);

  const mostrar = (destino: EventTarget) => {
    const el = (destino as Element).closest<HTMLElement>("[data-etiqueta]");
    if (!el || !caja.current) return setPista(null);
    const r = el.getBoundingClientRect();
    setPista({ texto: el.dataset.etiqueta ?? "", y: (r.top + r.height / 2 - caja.current.getBoundingClientRect().top) / escala() });
  };
  const quitar = () => setPista(null);

  return (
    <aside ref={caja} className="lateral" aria-label="Menú" onPointerOver={(e) => mostrar(e.target)} onPointerLeave={quitar} onFocus={(e) => mostrar(e.target)} onBlur={quitar} onClick={quitar} onScrollCapture={quitar}>
      {children}
      {pista && (
        <span className="menu-pista" aria-hidden="true" style={{ top: pista.y }}>
          {pista.texto}
        </span>
      )}
    </aside>
  );
}

function GrupoDelMenu({ grupo, ruta }: { grupo: GrupoMenu; ruta: string }) {
  return (
    <div className="menu-grupo">
      <p>
        {grupo.titulo}
        {grupo.pendiente && <span className="p">pendiente</span>}
      </p>
      {grupo.items.map((i) => (
        <Link key={i.ruta} href={i.ruta} className={grupo.pendiente || i.pendiente ? "pendiente" : ""} aria-current={i.ruta === ruta ? "page" : undefined} title={i.pendiente ? "Pendiente" : undefined} data-etiqueta={i.titulo}>
          <Icono nombre={i.icono} />
          <span className="menu-texto">{i.titulo}</span>
          {i.ruta === "/reportes/g12" && <MarcaMenuG12 />}
        </Link>
      ))}
    </div>
  );
}

const CLAVE_MAS = "nexo:menu-mas";

/**
 * «Más»: lo de menos uso, plegado. Recuerda si se dejó abierto, y se abre solo
 * al llegar a una página que está dentro (sin cambiar lo recordado).
 */
function GrupoMas({ ruta }: { ruta: string }) {
  const [abierto, setAbierto] = useState(() => {
    if (estaEnMas(ruta)) return true;
    try {
      return localStorage.getItem(CLAVE_MAS) === "abierto";
    } catch {
      return false;
    }
  });
  const [rutaVista, setRutaVista] = useState(ruta);
  if (rutaVista !== ruta) {
    setRutaVista(ruta);
    if (estaEnMas(ruta) && !abierto) setAbierto(true);
  }

  const alternar = () => {
    const nuevo = !abierto;
    setAbierto(nuevo);
    try {
      localStorage.setItem(CLAVE_MAS, nuevo ? "abierto" : "cerrado");
    } catch {
      /* sin localStorage solo no se recuerda */
    }
  };

  return (
    <div className={`menu-mas${abierto ? " abierto" : ""}`}>
      <button type="button" className="menu-mas-boton" aria-expanded={abierto} aria-controls="menu-mas-grupos" data-etiqueta={abierto ? "Ver menos" : "Más"} onClick={alternar}>
        <span className="menu-texto">Más</span>
        <Icono nombre="abajo" clase="menu-mas-flecha" />
      </button>
      {abierto && (
        <div className="menu-mas-grupos" id="menu-mas-grupos">
          {MENU_MAS.map((g) => (
            <GrupoDelMenu key={g.titulo} grupo={g} ruta={ruta} />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * El país del apartado que se ve: cada uno recuerda el suyo. Al llegar a un
 * apartado que está en otro país que el anterior, el selector se ilumina un
 * momento para que se note el cambio.
 */
function SelectorPais() {
  const { pais, setPais } = usePais();
  const notificar = useNotificar();
  const ruta = usePathname();
  const antes = useRef<{ ruta: string; pais: string } | null>(null);
  const [aviso, setAviso] = useState(false);

  useEffect(() => {
    const previo = antes.current;
    antes.current = { ruta, pais };
    if (!previo || previo.ruta === ruta || previo.pais === pais) return;
    setAviso(true);
    const t = setTimeout(() => setAviso(false), 1600);
    return () => clearTimeout(t);
  }, [ruta, pais]);

  return (
    <div className={`selector-pais pais-${pais.toLowerCase()}${aviso ? " cambio" : ""}`} title={`Este apartado consulta ${NOMBRE_PAIS[pais]}. Cada apartado recuerda su país.`}>
      <Segmento
        etiqueta="País de este apartado"
        valor={pais}
        onCambio={(p) => {
          if (p === pais) return;
          setPais(p);
          notificar(`${buscarEnMenu(ruta)?.item.titulo ?? "Este apartado"} en ${NOMBRE_PAIS[p]}`, "Solo cambia este apartado; los demás siguen en el suyo.", "primario");
        }}
        opciones={[
          { valor: "PE", texto: <TextoPais pais="PE" largo="Perú" corto="PE" /> },
          { valor: "CL", texto: <TextoPais pais="CL" largo="Chile" corto="CL" /> },
        ]}
      />
    </div>
  );
}

/** En el celular el país se abrevia (PE / CL) para que la barra quepa */
const TextoPais = ({ pais, largo, corto }: { pais: "PE" | "CL"; largo: string; corto: string }) => (
  <span className="texto-pais">
    <Bandera pais={pais} ancho={15} />
    <span className="pais-largo">{largo}</span>
    <span className="pais-corto">{corto}</span>
  </span>
);

function BotonSalir() {
  const router = useRouter();
  const notificar = useNotificar();
  const cliente = useQueryClient();
  return (
    <button
      className="btn icono fantasma chico"
      aria-label="Cerrar sesión"
      data-etiqueta="Cerrar sesión"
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
