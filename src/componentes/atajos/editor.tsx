"use client";

import { useEffect, useRef, useState } from "react";
import { Desplegable, SelectorFecha } from "../controles";
import { Flotante, navegarConFlechas, useFlotante } from "../flotante";
import { Icono } from "../icono";
import { usePreguntar } from "../preguntar";
import { atajos, type Atajo, type BloqueNuevo, type TipoBloque } from "@/lib/api/rutas";
import { CAMPOS_POR_TIPO, CATALOGOS, camposParaGuardar, dependientesDe, itemDeTabla, itemVacio, NOMBRE_TIPO, TIPOS, type Campo, type Catalogo, type CamposItem, type ItemEditor, type Sugerida } from "./campos";

/*
 * El editor de un atajo: nombre, descripción y sus bloques. Cada bloque es de
 * una operación y lleva una tabla de ítems con los campos de esa operación;
 * los campos con catálogo sugieren lo que hay en Ripley pero aceptan cualquier
 * texto. Los campos se comprueban al ejecutar; aquí solo lo que exige la base.
 */

const MAX_BLOQUES = 10;
const MAX_ITEMS = 40;

interface BloqueEditor {
  clave: number;
  tipo: TipoBloque;
  nota: string;
  items: ItemEditor[];
}
let siguienteBloque = 0;
const bloqueVacio = (tipo: TipoBloque = "despacho"): BloqueEditor => ({ clave: ++siguienteBloque, tipo, nota: "", items: [itemVacio()] });
const mover = <T,>(l: T[], i: number, d: number) => {
  const j = i + d;
  if (j < 0 || j >= l.length) return l;
  const c = [...l];
  [c[i], c[j]] = [c[j], c[i]];
  return c;
};

export function EditorAtajo({ atajo, onGuardado, onCancelar }: { atajo: Atajo | null; onGuardado: (a: Atajo) => void; onCancelar: () => void }) {
  const preguntar = usePreguntar();
  const [nombre, setNombre] = useState(atajo?.nombre ?? "");
  const [descripcion, setDescripcion] = useState(atajo?.descripcion ?? "");
  const [bloques, setBloques] = useState<BloqueEditor[]>(() =>
    atajo?.bloques?.length ? atajo.bloques.map((b) => ({ clave: ++siguienteBloque, tipo: b.tipo, nota: b.nota ?? "", items: (b.items ?? []).length ? b.items!.map(itemDeTabla) : [itemVacio()] })) : [bloqueVacio()],
  );
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const arriba = useRef<HTMLDivElement>(null);

  const cambiarBloque = (clave: number, f: (b: BloqueEditor) => BloqueEditor) => setBloques((l) => l.map((b) => (b.clave === clave ? f(b) : b)));

  const cambiarTipo = async (b: BloqueEditor, tipo: TipoBloque) => {
    if (tipo === b.tipo) return;
    const conDatos = b.items.filter((t) => t.nota || Object.values(t.campos).some(Boolean)).length;
    // Solo se pregunta si hay algo escrito: elegir la operación es lo primero que se hace en un bloque nuevo
    if (conDatos && !(await preguntar("Cambiar la operación del bloque", [`${conDatos === 1 ? "Su ítem con datos se descarta" : `Sus ${conDatos} ítems con datos se descartan`}: cada operación guarda campos distintos.`], { si: "Cambiar", no: "Dejarlo", peligro: true }))) return;
    cambiarBloque(b.clave, (x) => ({ ...x, tipo, items: [itemVacio()] }));
  };

  const guardar = async () => {
    setError(null);
    const n = nombre.trim();
    if (n.length < 3) return setError("El nombre necesita al menos 3 caracteres.");
    // Lo que la base exige se avisa aquí, diciendo en qué fila: el error de Postgres no lo dice
    for (const [i, b] of bloques.entries()) {
      const faltan = b.items.flatMap((t, k) => CAMPOS_POR_TIPO[b.tipo].filter((c) => c.req && !(t.campos[c.clave] ?? "").trim()).map((c) => `ítem ${k + 1}: falta ${c.et}`));
      if (faltan.length) return setError(`Bloque ${i + 1} (${NOMBRE_TIPO[b.tipo]}) — ${faltan.join(" · ")}`);
    }
    const cuerpo: BloqueNuevo[] = bloques.map((b) => ({
      tipo: b.tipo,
      accion: "consultar",
      ...(b.nota.trim() ? { nota: b.nota.trim() } : {}),
      items: b.items.map((t) => ({ ...(t.nota.trim() ? { nota: t.nota.trim() } : {}), campos: camposParaGuardar(b.tipo, t.campos) })),
    }));
    const d = descripcion.trim();
    setGuardando(true);
    try {
      // Al editar, una descripción vacía va como null (así se borra); al crear, no se manda
      const guardado = atajo ? await atajos.editar(atajo.id, { nombre: n, descripcion: d || null, bloques: cuerpo }) : await atajos.crear({ nombre: n, ...(d ? { descripcion: d } : {}), bloques: cuerpo });
      onGuardado(guardado);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setGuardando(false);
    }
  };

  useEffect(() => {
    if (error) arriba.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [error]);

  const totalItems = bloques.reduce((s, b) => s + b.items.length, 0);

  return (
    <div className="at-editor" ref={arriba}>
      <header className="at-editor-cab">
        <div>
          <span className="at-editor-que">{atajo ? "Editar atajo" : "Nuevo atajo"}</span>
          <h2>{nombre.trim() || (atajo ? atajo.nombre : "Sin nombre")}</h2>
          <small>
            {bloques.length} {bloques.length === 1 ? "bloque" : "bloques"} · {totalItems} {totalItems === 1 ? "ítem" : "ítems"} · los campos de cada ítem se comprueban al ejecutar
          </small>
        </div>
        <div className="at-editor-botones">
          <button type="button" className="btn fantasma" onClick={onCancelar} disabled={guardando}>
            Cancelar
          </button>
          <button type="button" className="btn primario" onClick={guardar} disabled={guardando}>
            {guardando ? (
              <>
                <span className="giro-chico" />
                Guardando…
              </>
            ) : (
              <>
                <Icono nombre="check" />
                Guardar
              </>
            )}
          </button>
        </div>
      </header>

      {error && (
        <div className="aviso-linea error" role="alert">
          <Icono nombre="info" estilo={{ width: 16 }} />
          <span>{error}</span>
        </div>
      )}

      <section className="bloque at-datos">
        <div className="campo">
          <label htmlFor="at-nombre">Nombre</label>
          <div className="control">
            <input id="at-nombre" maxLength={80} placeholder="BT LIMA, Simulación SD…" value={nombre} onChange={(e) => setNombre(e.target.value)} />
          </div>
        </div>
        <div className="campo">
          <label htmlFor="at-desc">
            Descripción <span className="tenue">(opcional)</span>
          </label>
          <div className="control">
            <input id="at-desc" maxLength={500} placeholder="Para qué es y cuándo se usa" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
          </div>
        </div>
      </section>

      {bloques.map((b, i) => (
        <section key={b.clave} className="bloque at-bloque-ed">
          <header className="at-bloque-cab">
            <span className="at-bloque-n">{i + 1}</span>
            <div className="campo at-bloque-tipo">
              <label>Operación</label>
              <Desplegable valor={b.tipo} opciones={TIPOS.map((t) => ({ valor: t, texto: NOMBRE_TIPO[t] }))} onCambio={(t) => cambiarTipo(b, t as TipoBloque)} />
            </div>
            <div className="campo at-bloque-nota">
              <label>
                Nota <span className="tenue">(opcional)</span>
              </label>
              <div className="control">
                <input maxLength={120} placeholder="Para qué es este bloque" value={b.nota} onChange={(e) => cambiarBloque(b.clave, (x) => ({ ...x, nota: e.target.value }))} />
              </div>
            </div>
            <div className="at-bloque-acciones">
              <button type="button" className="btn icono fantasma chico" title="Subir el bloque" disabled={i === 0} onClick={() => setBloques((l) => mover(l, i, -1))}>
                <Icono nombre="arriba" />
              </button>
              <button type="button" className="btn icono fantasma chico" title="Bajar el bloque" disabled={i === bloques.length - 1} onClick={() => setBloques((l) => mover(l, i, 1))}>
                <Icono nombre="abajo" />
              </button>
              <button type="button" className="btn icono fantasma chico peligro-suave" title="Quitar el bloque" disabled={bloques.length === 1} onClick={() => setBloques((l) => l.filter((x) => x.clave !== b.clave))}>
                <Icono nombre="quitar" />
              </button>
            </div>
          </header>
          <TablaItems tipo={b.tipo} items={b.items} onCambio={(items) => cambiarBloque(b.clave, (x) => ({ ...x, items }))} />
        </section>
      ))}

      <button type="button" className="at-agregar-bloque" disabled={bloques.length >= MAX_BLOQUES} onClick={() => setBloques((l) => [...l, bloqueVacio(l.at(-1)?.tipo)])}>
        <Icono nombre="mas" />
        {bloques.length >= MAX_BLOQUES ? `Máximo ${MAX_BLOQUES} bloques` : "Añadir bloque"}
      </button>
    </div>
  );
}

/** Los ítems de un bloque: una fila por ítem con la nota y los campos de su operación */
function TablaItems({ tipo, items, onCambio }: { tipo: TipoBloque; items: ItemEditor[]; onCambio: (items: ItemEditor[]) => void }) {
  const campos = CAMPOS_POR_TIPO[tipo];
  const cambiar = (i: number, f: (t: ItemEditor) => ItemEditor) => onCambio(items.map((t, k) => (k === i ? f(t) : t)));
  const cambiarCampo = (i: number, clave: string, valor: string) =>
    cambiar(i, (t) => {
      const c: CamposItem = { ...t.campos, [clave]: valor };
      // Lo que cuelga de este campo ya no vale: la zona del operador anterior no es de este
      if (valor !== (t.campos[clave] ?? "")) for (const hijo of dependientesDe(tipo, clave)) if (c[hijo] && clave !== "pais") delete c[hijo];
      return { ...t, campos: c };
    });

  return (
    <div className="at-items">
      <div className="at-items-caja">
        <table className="at-items-tabla">
          <thead>
            <tr>
              <th className="at-col-n">#</th>
              <th className="at-col-nota">Nota</th>
              {campos.map((c) => (
                <th key={c.clave} className={c.ancho ? "ancho" : ""}>
                  {c.et}
                  {c.req && <span className="at-req" title="Obligatorio">*</span>}
                </th>
              ))}
              <th className="at-col-acc" />
            </tr>
          </thead>
          <tbody>
            {items.map((t, i) => (
              <tr key={t.clave}>
                <td className="at-col-n">{i + 1}</td>
                <td className="at-col-nota">
                  <div className="control at-control">
                    <input maxLength={120} placeholder="1111 San Borja" value={t.nota} onChange={(e) => cambiar(i, (x) => ({ ...x, nota: e.target.value }))} />
                  </div>
                </td>
                {campos.map((c) => (
                  <td key={c.clave} className={c.ancho ? "ancho" : ""}>
                    <CampoItem tipo={tipo} campo={c} campos={t.campos} onCambio={(v) => cambiarCampo(i, c.clave, v)} />
                  </td>
                ))}
                <td className="at-col-acc">
                  <div className="at-item-acciones">
                    <button type="button" className="btn icono fantasma chico" title="Subir" disabled={i === 0} onClick={() => onCambio(mover(items, i, -1))}>
                      <Icono nombre="arriba" />
                    </button>
                    <button type="button" className="btn icono fantasma chico" title="Bajar" disabled={i === items.length - 1} onClick={() => onCambio(mover(items, i, 1))}>
                      <Icono nombre="abajo" />
                    </button>
                    <button
                      type="button"
                      className="btn icono fantasma chico"
                      title="Duplicar (para cambiar solo lo que difiere)"
                      disabled={items.length >= MAX_ITEMS}
                      onClick={() => onCambio([...items.slice(0, i + 1), { ...itemVacio(), nota: t.nota, campos: { ...t.campos } }, ...items.slice(i + 1)])}
                    >
                      <Icono nombre="copiar" />
                    </button>
                    <button type="button" className="btn icono fantasma chico peligro-suave" title="Quitar" onClick={() => onCambio(items.length === 1 ? [itemVacio()] : items.filter((_, k) => k !== i))}>
                      <Icono nombre="quitar" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="btn fantasma chico at-agregar-item" disabled={items.length >= MAX_ITEMS} onClick={() => onCambio([...items, itemVacio()])}>
        <Icono nombre="mas" />
        {items.length >= MAX_ITEMS ? `Máximo ${MAX_ITEMS} ítems` : "Añadir ítem"}
      </button>
    </div>
  );
}

const PAISES = [
  { valor: "", texto: "—" },
  { valor: "PE", texto: "PE" },
  { valor: "CL", texto: "CL" },
];
const SI_NO = [
  { valor: "", texto: "—" },
  { valor: "true", texto: "Sí" },
  { valor: "false", texto: "No" },
];

/** Un campo de un ítem, según su tipo */
function CampoItem({ tipo, campo, campos, onCambio }: { tipo: TipoBloque; campo: Campo; campos: CamposItem; onCambio: (v: string) => void }) {
  const v = campos[campo.clave] ?? "";
  if (campo.tipo === "pais") return <Desplegable valor={v} opciones={PAISES} onCambio={onCambio} ancho={90} />;
  if (campo.tipo === "bool") return <Desplegable valor={v} opciones={SI_NO} onCambio={onCambio} ancho={90} />;
  if (campo.tipo === "fecha")
    return (
      <div className="at-fecha">
        <SelectorFecha valor={v.slice(0, 10)} onCambio={onCambio} />
        {v && (
          <button type="button" className="enlace-mini" onClick={() => onCambio("")}>
            Quitar
          </button>
        )}
      </div>
    );
  if (campo.tipo === "entero")
    return (
      <div className="control at-control">
        <input inputMode="numeric" value={v} onChange={(e) => onCambio(e.target.value.replace(/\D/g, ""))} />
      </div>
    );
  return <CampoSugerido valor={v} onCambio={onCambio} catalogo={CATALOGOS[tipo]?.[campo.clave]} clave={campo.clave} contexto={campos} />;
}

/**
 * Texto libre con las coincidencias del catálogo de Ripley debajo. Se cargan al
 * entrar al campo (los grandes, con lo escrito) y se piden una vez por consulta.
 * Si el catálogo falla, el campo sigue aceptando lo escrito. Lo usan también
 * otras pantallas (la configuración del Reporte ST) con sus propios catálogos;
 * `onElegir` recibe la opción elegida de la lista, con sus datos.
 */
export function CampoSugerido({
  valor,
  onCambio,
  catalogo: cat,
  clave,
  contexto,
  onElegir,
  placeholder,
  etiqueta,
}: {
  valor: string;
  onCambio: (v: string) => void;
  catalogo: Catalogo | undefined;
  clave: string;
  contexto: Record<string, string>;
  onElegir?: (o: Sugerida) => void;
  placeholder?: string;
  etiqueta?: string;
}) {
  const f = useFlotante<HTMLDivElement>();
  const lista = useRef<HTMLDivElement>(null);
  const [opciones, setOpciones] = useState<Sugerida[] | null>(null);
  const [cargando, setCargando] = useState(false);
  const padre = cat?.depende ? (contexto[cat.depende] ?? "") : "";
  // De qué depende lo que hay que ofrecer: el país, el campo padre (y sus padres) y, en los que buscan, lo escrito
  const llave = JSON.stringify(cat?.busca ? contexto : { ...contexto, [clave]: undefined });

  useEffect(() => {
    if (!f.abierto || !cat) return;
    if ((cat.depende && !padre) || (cat.busca && valor.trim().length < 2)) {
      setOpciones(null);
      return;
    }
    let vigente = true;
    setCargando(true);
    const t = setTimeout(
      () =>
        cat
          .cargar({ ...contexto })
          .then((r) => vigente && setOpciones(r.filter((o) => o.valor)))
          .catch(() => vigente && setOpciones([]))
          .finally(() => vigente && setCargando(false)),
      cat.busca ? 350 : 0,
    );
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [f.abierto, llave]); // eslint-disable-line react-hooks/exhaustive-deps

  const q = valor.trim().toLowerCase();
  const exacto = opciones?.some((o) => o.valor.toLowerCase() === q);
  const vistas = (opciones ?? []).filter((o) => cat?.busca || !q || exacto || o.valor.toLowerCase().includes(q) || (o.texto ?? "").toLowerCase().includes(q)).slice(0, 60);

  let cuerpo: React.ReactNode = null;
  if (cat?.depende && !padre) cuerpo = <div className="opciones-vacio">Primero el campo del que depende.</div>;
  else if (cat?.busca && q.length < 2) cuerpo = <div className="opciones-vacio">Escribe al menos 2 letras o el código.</div>;
  else if (cargando && !vistas.length) cuerpo = <div className="opciones-vacio">Buscando…</div>;
  else if (!vistas.length) cuerpo = <div className="opciones-vacio">Sin coincidencias: se guarda lo escrito.</div>;
  else
    cuerpo = (
      <div role="listbox" className="opciones" ref={lista} onKeyDown={(e) => navegarConFlechas(e, ".opcion")}>
        {vistas.map((o) => (
          <button
            key={`${o.valor}|${o.texto ?? ""}`}
            type="button"
            role="option"
            className="opcion"
            aria-selected={o.valor === valor}
            onMouseDown={(e) => {
              e.preventDefault();
              onCambio(o.valor);
              onElegir?.(o);
              f.cerrar();
            }}
            onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), onCambio(o.valor), onElegir?.(o), f.cerrar())}
          >
            <span className="op-txt">
              {o.valor}
              {o.texto && o.texto !== o.valor && <small className="at-op-texto"> · {o.texto}</small>}
            </span>
          </button>
        ))}
      </div>
    );

  return (
    <>
      <div className="control at-control" ref={f.ancla}>
        <input
          value={valor}
          autoComplete="off"
          aria-label={etiqueta}
          placeholder={placeholder ?? (cat?.busca ? "Escribe para buscar" : "")}
          onFocus={() => cat && f.abrir()}
          onChange={(e) => {
            onCambio(e.target.value);
            if (cat) f.abrir();
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" && f.abierto) {
              e.preventDefault();
              lista.current?.querySelector<HTMLElement>(".opcion")?.focus();
            }
          }}
        />
        {cargando && <span className="giro-chico tenue" />}
      </div>
      {cat && (
        <Flotante abierto={f.abierto} onCerrar={f.cerrar} ancla={f.ancla} clase="panel-opciones" ancho={Math.max(f.ancla.current?.offsetWidth ?? 0, 240)}>
          {cuerpo}
        </Flotante>
      )}
    </>
  );
}
