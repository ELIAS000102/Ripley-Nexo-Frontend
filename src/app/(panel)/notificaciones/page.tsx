"use client";

import { Fragment, Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Usuario } from "@/lib/api/sesion";
import { useSesion } from "@/hooks/use-sesion";
import { celebrar } from "@/lib/anio-nuevo";
import { fechaSaludo, marcarSaludoLeido, saludoPara, useSaludoAnio } from "@/lib/saludo-anio";
import { anclaNovedad, fechaNovedad, marcarNovedadesVistas, NOVEDADES, novedadesSinVer, VERSION, type TipoCambio } from "@/lib/novedades";

/*
 * Novedades: lo que se ha ido mejorando en Nexo, versión a versión, igual para
 * todos. No está en el menú: se llega desde la campana y desde Ajustes. Con
 * `?version=` se va a esa versión y se resalta.
 */
export default function PaginaNovedades() {
  return (
    <>
      <div className="cabecera">
        <div>
          <h1>Novedades</h1>
          <p>Lo nuevo en Nexo · versión {VERSION}</p>
        </div>
      </div>
      <Suspense>
        <Novedades />
      </Suspense>
    </>
  );
}

const GRUPOS: { tipo: TipoCambio; titulo: string }[] = [
  { tipo: "nuevo", titulo: "Novedades" },
  { tipo: "mejora", titulo: "Mejoras" },
  { tipo: "arreglo", titulo: "Correcciones" },
];
const formatoCorto = new Intl.DateTimeFormat("es-PE", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const fechaCorta = (iso: string) => formatoCorto.format(new Date(`${iso}T00:00:00Z`)).replace(".", "");

/**
 * Las versiones como notas de publicación: a la izquierda el índice (marca la
 * que se está leyendo); a la derecha una línea de tiempo, de la más nueva a la
 * primera, con los cambios agrupados en novedades, mejoras y correcciones.
 */
function Novedades() {
  const version = useSearchParams().get("version");
  // Lo que había sin ver al entrar sigue marcado mientras se mira
  const [nuevas] = useState(() => new Set(novedadesSinVer().map((n) => n.version)));
  const [activa, setActiva] = useState(NOVEDADES[0].version);
  // El saludo de Año Nuevo va en la línea, en su fecha: antes de la primera versión anterior a ella
  const usuario = useSesion().sesion?.usuario;
  const id = usuario?.id;
  const conSaludo = useSaludoAnio(id) !== "no";
  const antesDe = conSaludo ? NOVEDADES.find((n) => n.fecha < fechaSaludo())?.version : undefined;
  useEffect(() => {
    marcarNovedadesVistas();
    marcarSaludoLeido(id);
  }, [id]);

  // Lleva a la versión de la URL y la resalta un momento
  useEffect(() => {
    const el = version && document.getElementById(anclaNovedad(version));
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: "smooth" });
    el.classList.add("nov-resaltada");
    const t = setTimeout(() => el.classList.remove("nov-resaltada"), 2400);
    return () => clearTimeout(t);
  }, [version]);

  useEffect(() => {
    const obs = new IntersectionObserver(
      (entradas) => {
        const vista = entradas.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (vista) setActiva(vista.target.getAttribute("data-version") ?? NOVEDADES[0].version);
      },
      { rootMargin: "-90px 0px -60% 0px" },
    );
    document.querySelectorAll(".nov-version[data-version]").forEach((el) => obs.observe(el));
    return () => obs.disconnect();
  }, []);

  const ir = (version: string) => document.getElementById(anclaNovedad(version))?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <div className="nov">
      <nav className="nov-indice" aria-label="Versiones">
        <span className="nov-indice-titulo">Versiones</span>
        {NOVEDADES.map((n) => (
          <a
            key={n.version}
            href={`#${anclaNovedad(n.version)}`}
            aria-current={activa === n.version ? "true" : undefined}
            onClick={(e) => {
              e.preventDefault();
              ir(n.version);
            }}
          >
            <span className="nov-indice-v">{n.version}</span>
            <span className="nov-indice-f">{fechaCorta(n.fecha)}</span>
            {nuevas.has(n.version) && <i className="nov-indice-nueva" title="Nueva para ti" />}
          </a>
        ))}
      </nav>

      <ol className="nov-linea" aria-label="Novedades de Nexo">
        {NOVEDADES.map((n, i) => (
          <Fragment key={n.version}>
            {usuario && n.version === antesDe && <SaludoGuardado usuario={usuario} />}
            <li id={anclaNovedad(n.version)} data-version={n.version} className={`nov-version${i === 0 ? " actual" : ""}`}>
              <span className="nov-nodo" aria-hidden="true" />
              <article className="bloque nov-tarjeta">
                <header className="nov-cab">
                  <div className="nov-meta">
                    <span className="nov-v">v{n.version}</span>
                    {i === 0 && <span className="nov-chip actual">Última versión</span>}
                    {nuevas.has(n.version) && <span className="nov-chip nueva">Nueva para ti</span>}
                    <time dateTime={n.fecha}>{fechaNovedad(n.fecha)}</time>
                  </div>
                  <h2>{n.titulo}</h2>
                  <p>{n.resumen}</p>
                </header>
                {GRUPOS.map((g) => {
                  const lista = n.cambios.filter((c) => c.tipo === g.tipo);
                  if (!lista.length) return null;
                  return (
                    <section key={g.tipo} className={`nov-grupo ${g.tipo}`} aria-label={g.titulo}>
                      <h3>
                        {g.titulo}
                        <span>{lista.length}</span>
                      </h3>
                      <ul>
                        {lista.map((c) => (
                          <li key={c.titulo} className={c.imagen ? "con-imagen" : undefined}>
                            <b>{c.titulo}</b>
                            <p>{c.texto}</p>
                            {c.imagen && (
                              <figure className="nov-figura">
                                {/* eslint-disable-next-line @next/next/no-img-element -- capturas estáticas de public/, sin optimizar */}
                                <img src={c.imagen.src} alt={c.imagen.alt} loading="lazy" />
                              </figure>
                            )}
                          </li>
                        ))}
                      </ul>
                    </section>
                  );
                })}
              </article>
            </li>
          </Fragment>
        ))}
      </ol>
    </div>
  );
}

/** El saludo de Año Nuevo de la persona, para ver la celebración cuando quiera */
function SaludoGuardado({ usuario }: { usuario: Usuario }) {
  const saludo = saludoPara(usuario);
  return (
    <li className="nov-version nov-saludo">
      <span className="nov-nodo" aria-hidden="true" />
      <article className="bloque nov-tarjeta">
        <header className="nov-cab">
          <div className="nov-meta">
            <span className="nov-chip actual">Para ti</span>
            <time dateTime={fechaSaludo()}>{fechaNovedad(fechaSaludo())}</time>
          </div>
          <h2>{saludo.titulo}</h2>
          <p>{saludo.texto}</p>
          <button type="button" className="btn secundario chico" onClick={() => celebrar(saludo)}>
            Ver la celebración de nuevo
          </button>
        </header>
      </article>
    </li>
  );
}
