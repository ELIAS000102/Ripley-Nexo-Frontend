"use client";

import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Icono } from "@/componentes/icono";
import { Segmento } from "@/componentes/controles";
import { useNotificar } from "@/componentes/notas";
import { BotonTema } from "@/componentes/boton-tema";
import { MapaPeru } from "@/componentes/mapa-peru";
import { auth } from "@/lib/api/rutas";
import { CLAVE_EXPIRADA } from "@/lib/api/cliente";
import { guardarSesion, type Sesion } from "@/lib/api/sesion";
import { useSesion } from "@/hooks/use-sesion";
import { hora } from "@/lib/formato";
import { Marca } from "@/componentes/marca";
import { CieloEntrada, CuentaAnio } from "@/componentes/anio-nuevo";
import { anioCelebrado, anioNuevoActivo } from "@/lib/anio-nuevo";

/**
 * A dónde volver después de entrar: solo una ruta de este mismo panel. Una
 * dirección de otro sitio («https://…», «//…» o «/\…») se descarta para que un
 * enlace preparado no saque a nadie del panel.
 */
function rutaInterna(volver: string | null) {
  if (!volver || !volver.startsWith("/") || volver.startsWith("//") || volver.startsWith("/\\")) return "/picking";
  return volver;
}

export default function PaginaEntrar() {
  return (
    <Suspense>
      <Entrar />
    </Suspense>
  );
}

function CampoClave({ id, valor, onCambio, autoComplete }: { id: string; valor: string; onCambio: (v: string) => void; autoComplete: string }) {
  const [ver, setVer] = useState(false);
  return (
    <div className="control">
      <input id={id} type={ver ? "text" : "password"} autoComplete={autoComplete} value={valor} onChange={(e) => onCambio(e.target.value)} required />
      <button type="button" className="ver-clave" aria-label={ver ? "Ocultar la contraseña" : "Mostrar la contraseña"} onClick={() => setVer(!ver)}>
        <Icono nombre={ver ? "ojo_no" : "ojo"} />
      </button>
    </div>
  );
}

function Entrar() {
  const router = useRouter();
  const params = useSearchParams();
  const notificar = useNotificar();
  const { sesion, lista } = useSesion();
  const volver = rutaInterna(params.get("volver"));

  const [vista, setVista] = useState<"login" | "registro">("login");
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [reg, setReg] = useState({ nombre: "", apellido: "", email: "", password: "", tienda: "" });
  const [error, setError] = useState<string | null>(null);
  const [validando, setValidando] = useState<{ titulo: string; sub: string; lleno: boolean } | null>(null);
  const [expirada, setExpirada] = useState<string | null>(null);
  const entrando = useRef(false);

  // «Tu sesión se cerró a las …»: lo deja el cliente cuando no pudo renovarla
  useEffect(() => {
    try {
      const cuando = sessionStorage.getItem(CLAVE_EXPIRADA);
      if (cuando) setExpirada(hora(new Date(cuando)));
    } catch {
      /* modo privado */
    }
  }, []);

  // Con la sesión abierta no hay nada que hacer aquí
  useEffect(() => {
    if (lista && sesion && !entrando.current) router.replace(volver);
  }, [lista, sesion, router, volver]);

  const pasarAlPanel = (s: Sesion, titulo: string) => {
    entrando.current = true;
    guardarSesion(s);
    try {
      sessionStorage.removeItem(CLAVE_EXPIRADA);
    } catch {
      /* modo privado */
    }
    setValidando({ titulo, sub: anioNuevoActivo() ? `¡Feliz ${anioCelebrado()}! Preparando tu panel…` : "Preparando tu panel…", lleno: true });
    setTimeout(() => router.replace(volver), 900);
  };

  const entrar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setValidando({ titulo: "Validando tu sesión", sub: "Un momento…", lleno: false });
    try {
      const s = await auth.entrar(correo.trim(), clave);
      pasarAlPanel(s, `Hola, ${s.usuario.nombre || s.usuario.email.split("@")[0]}`);
    } catch (err) {
      setValidando(null);
      setError((err as Error).message);
    }
  };

  const registrar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (reg.password.length < 8) {
      notificar("La contraseña es muy corta", "Necesita al menos 8 caracteres.", "mal");
      return;
    }
    setValidando({ titulo: "Creando tu cuenta", sub: "Un momento…", lleno: false });
    try {
      const r = await auth.registrar({ ...reg, email: reg.email.trim(), tienda: reg.tienda.trim() || undefined });
      if ("accessToken" in r) pasarAlPanel(r, `Cuenta creada, ${reg.nombre || "bienvenida"}`);
      else {
        setValidando(null);
        notificar("Cuenta creada", r.mensaje, "primario");
        setCorreo(reg.email);
        setVista("login");
      }
    } catch (err) {
      setValidando(null);
      setError((err as Error).message);
    }
  };

  const login = vista === "login";
  return (
    <>
      <main className="entrada">
        <section className="entrada-marca" aria-label="Ripley Nexo">
          <CieloEntrada />
          <MapaPeru />
          <div className="logo">
            <Marca alto={46} />
          </div>
          <CuentaAnio sitio="entrada" />
          <div className="texto">
            <h1>La capacidad de cada agenda, día por día.</h1>
            <p>Consulta y ajusta la capacidad de picking, despacho, recepción y transferencia de Perú y Chile, leída en vivo de Ripley.</p>
          </div>
          <div className="pie-entrada">
            <span>Uso interno de la operación logística</span>
            <span>Soporte: mesa de ayuda TI</span>
          </div>
        </section>

        <section className="entrada-form">
          <div className="tarjeta-form">
            <Marca alto={38} clase="marca-entrada-movil" />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2>{login ? "Entra a tu cuenta" : "Crea tu cuenta"}</h2>
              <BotonTema />
            </div>
            <p className="apagado" style={{ marginTop: 4 }}>
              {login ? "Usa tu correo de la empresa." : "Te damos acceso de consulta y edición de capacidades."}
            </p>

            {expirada && (
              <div className="aviso-sesion" role="status">
                <Icono nombre="reloj" />
                <div>
                  <b style={{ fontWeight: 600 }}>Tu sesión se cerró a las {expirada}</b>
                  <br />
                  Por seguridad. Escribe tu contraseña y sigues donde estabas.
                </div>
              </div>
            )}

            <div style={{ marginTop: 22, display: "flex" }}>
              <Segmento
                ancho
                etiqueta="Entrar o crear cuenta"
                valor={vista}
                onCambio={(v) => {
                  setVista(v);
                  setError(null);
                }}
                opciones={[
                  { valor: "login", texto: "Entrar" },
                  { valor: "registro", texto: "Crear cuenta" },
                ]}
              />
            </div>

            {error && (
              <div className="aviso-linea error" role="alert" style={{ marginTop: 14, marginBottom: 0 }}>
                <Icono nombre="info" estilo={{ width: 16 }} />
                <span>{error}</span>
              </div>
            )}

            <div className="carrusel" data-vista={vista}>
              <div className="carrusel-pista">
                <form onSubmit={entrar} inert={!login}>
                  <div className="campo">
                    <label htmlFor="l-correo">Correo</label>
                    <div className="control">
                      <input id="l-correo" type="email" autoComplete="email" value={correo} onChange={(e) => setCorreo(e.target.value)} required placeholder="nombre@ripley.com.pe" />
                    </div>
                  </div>
                  <div className="campo">
                    <label htmlFor="l-clave">Contraseña</label>
                    <CampoClave id="l-clave" valor={clave} onCambio={setClave} autoComplete="current-password" />
                  </div>
                  <button className="btn primario" type="submit" style={{ height: 40, marginTop: 6 }}>
                    Entrar
                  </button>
                </form>
                <form onSubmit={registrar} inert={login}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div className="campo">
                      <label htmlFor="r-nombre">Nombre</label>
                      <div className="control">
                        <input id="r-nombre" autoComplete="given-name" value={reg.nombre} onChange={(e) => setReg({ ...reg, nombre: e.target.value })} required />
                      </div>
                    </div>
                    <div className="campo">
                      <label htmlFor="r-apellido">Apellido</label>
                      <div className="control">
                        <input id="r-apellido" autoComplete="family-name" value={reg.apellido} onChange={(e) => setReg({ ...reg, apellido: e.target.value })} required />
                      </div>
                    </div>
                  </div>
                  <div className="campo">
                    <label htmlFor="r-correo">Correo</label>
                    <div className="control">
                      <input id="r-correo" type="email" autoComplete="email" placeholder="nombre@ripley.com.pe" value={reg.email} onChange={(e) => setReg({ ...reg, email: e.target.value })} required />
                    </div>
                  </div>
                  <div className="campo">
                    <label htmlFor="r-clave">Contraseña</label>
                    <CampoClave id="r-clave" valor={reg.password} onCambio={(v) => setReg({ ...reg, password: v })} autoComplete="new-password" />
                    <span className="ayuda">Al menos 8 caracteres.</span>
                  </div>
                  <div className="campo">
                    <label htmlFor="r-tienda">Tienda (opcional)</label>
                    <div className="control">
                      <input id="r-tienda" inputMode="numeric" placeholder="20026" value={reg.tienda} onChange={(e) => setReg({ ...reg, tienda: e.target.value })} />
                    </div>
                    <span className="ayuda">El código de tu tienda o CD.</span>
                  </div>
                  <button className="btn primario" type="submit" style={{ height: 40, marginTop: 6 }}>
                    Crear cuenta
                  </button>
                </form>
              </div>
            </div>
            <CuentaAnio sitio="formulario" />
          </div>
        </section>
      </main>

      <div className={`validando${validando ? "" : " cerrado"}`} role="status" aria-live="polite">
        <div className="caja">
          <div className="giro" />
          <b style={{ fontSize: 16, fontWeight: 600 }}>{validando?.titulo}</b>
          <span className="apagado">{validando?.sub}</span>
          <div className="barra-progreso">
            <i style={{ width: validando?.lleno ? "100%" : 0 }} />
          </div>
        </div>
      </div>
    </>
  );
}
