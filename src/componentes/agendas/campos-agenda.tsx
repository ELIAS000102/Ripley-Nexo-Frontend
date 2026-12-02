"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Buscador,
  Desplegable,
  type Opcion,
  type Sugerencia,
} from "@/componentes/controles";
import { opcionAgenda } from "@/componentes/capacidad/comun";
import {
  despacho,
  picking,
  recepcion,
  transferencia,
  type AgendaDespacho,
  type ZonaDespacho,
} from "@/lib/api/rutas";
import type { Pais } from "@/lib/api/sesion";

/*
 * Los campos con los que se eligen una oficina y su agenda en las
 * configuraciones (Reporte ST y G12), iguales a los de cada apartado: Recepción
 * busca la oficina por código o nombre y lista sus agendas; Picking, el almacén
 * y su tipo de servicio; Transferencia, la sucursal de stock o el clúster de
 * destino; Despacho, el operador, su zona y su agenda.
 *
 * Las agendas se piden a Ripley al abrir la lista (no al pintar la tabla), y
 * comparten la caché con los apartados: la oficina que ya se abrió no se vuelve
 * a pedir.
 */

/** Una agenda elegida: lo que hace falta para guardar sus ids */
export interface AgendaElegida {
  scheduleId: string;
  capacityId?: string | null;
  nombre: string;
  typeOfService?: string | null;
  origen?: { code: string | null; nombre: string } | null;
  destino?: { code: string | null; nombre: string } | null;
}

const MINUTOS_5 = 5 * 60_000;
const plano = (t: string | null | undefined) =>
  String(t ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
const elegido = (codigo: string, nombre?: string): Sugerencia | null =>
  codigo ? { valor: codigo, cod: codigo, texto: nombre || "" } : null;

/* ───────── Dónde: oficina, almacén, sucursal, operador ───────── */

interface Lugar {
  pais: Pais;
  codigo: string;
  /** Para escribirlo junto al código */
  nombre?: string;
  onElegir: (o: { code: string; nombre: string }) => void;
  id?: string;
}

/** La oficina de Recepción: se busca mientras se escribe, por código o nombre */
export function CampoOficina({ pais, codigo, nombre, onElegir, id }: Lugar) {
  const buscar = useCallback(
    async (q: string) =>
      (await recepcion.oficinas(q, pais)).oficinas.map((o) => ({
        valor: o.code,
        cod: o.code,
        texto: o.nombre,
      })),
    [pais],
  );
  return (
    <Buscador
      id={id}
      elegido={elegido(codigo, nombre)}
      buscar={buscar}
      minimo={2}
      placeholder="20021 o Chorrillos"
      onElegir={(s) => onElegir({ code: s.valor, nombre: s.texto })}
    />
  );
}

/** El almacén de Picking: la lista entera se pide una vez y se filtra al escribir */
export function CampoAlmacen({ pais, codigo, nombre, onElegir, id }: Lugar) {
  const almacenes = useQuery({
    queryKey: ["picking-almacenes", pais],
    queryFn: () => picking.almacenes(pais),
    staleTime: MINUTOS_5,
  });
  const opciones = useMemo(
    () =>
      (almacenes.data ?? []).map((a) => ({
        valor: a.code,
        cod: a.code,
        texto: a.name,
      })),
    [almacenes.data],
  );
  const texto = opciones.find((o) => o.valor === codigo)?.texto ?? nombre;
  return (
    <Buscador
      id={id}
      elegido={elegido(codigo, texto)}
      opciones={opciones}
      placeholder={
        almacenes.isLoading ? "Cargando almacenes…" : "20026 o Lurín"
      }
      onElegir={(s) => onElegir({ code: s.valor, nombre: s.texto })}
    />
  );
}

/** La sucursal de stock de Transferencia: se busca mientras se escribe */
export function CampoSucursal({ pais, codigo, nombre, onElegir, id }: Lugar) {
  const buscar = useCallback(
    async (q: string) =>
      (await transferencia.sucursales(q, pais)).oficinas.map((o) => ({
        valor: o.code,
        cod: o.code,
        texto: o.nombre,
      })),
    [pais],
  );
  return (
    <Buscador
      id={id}
      elegido={elegido(codigo, nombre)}
      buscar={buscar}
      minimo={2}
      placeholder="20026 o Fulfillment"
      onElegir={(s) => onElegir({ code: s.valor, nombre: s.texto })}
    />
  );
}

/** El operador logístico de Despacho: la lista entera se pide una vez */
export function CampoOperador({ pais, codigo, nombre, onElegir, id }: Lugar) {
  const operadores = useQuery({
    queryKey: ["despacho-operadores", pais],
    queryFn: () => despacho.operadores(pais),
    staleTime: MINUTOS_5,
  });
  const opciones = useMemo(
    () =>
      (operadores.data ?? []).map((o) => ({
        valor: o.code,
        cod: o.code,
        texto: o.name,
      })),
    [operadores.data],
  );
  const texto = opciones.find((o) => o.valor === codigo)?.texto ?? nombre;
  return (
    <Buscador
      id={id}
      elegido={elegido(codigo, texto)}
      opciones={opciones}
      placeholder={
        operadores.isLoading ? "Cargando operadores…" : "1130 u Olva"
      }
      onElegir={(s) => onElegir({ code: s.valor, nombre: s.texto })}
    />
  );
}

/* ───────── Qué: la agenda, pedida al abrir la lista ───────── */

const NINGUNA = "__ninguna";

/**
 * Una lista que se pide al abrirla. Lo guardado se enseña con su nombre hasta
 * entonces; con la lista, queda marcada la que se llama igual.
 */
function ListaAlAbrir<T>({
  clave,
  cargar,
  habilitado,
  id,
  opcion,
  marcada,
  actual,
  vacio,
  etiqueta,
  ninguna,
  filtrar,
  onElegir,
}: {
  clave: unknown[];
  cargar: () => Promise<T[]>;
  habilitado: boolean;
  id: (a: T) => string;
  opcion: (a: T) => Opcion;
  /** Cuál de la lista es la guardada */
  marcada: (lista: T[]) => T | undefined;
  actual: Opcion | null;
  vacio: string;
  etiqueta: string;
  /** Una opción para dejarlo vacío («Sin transferencia») */
  ninguna?: { texto: string; onElegir: () => void };
  /** Solo algunas (las de un servicio): la caché guarda la lista entera, como el apartado */
  filtrar?: (a: T) => boolean;
  onElegir: (a: T) => void;
}) {
  const [abierta, setAbierta] = useState(false);
  const q = useQuery({
    queryKey: clave,
    queryFn: cargar,
    enabled: abierta && habilitado,
    staleTime: MINUTOS_5,
  });
  const lista = useMemo(
    () => (q.data ?? []).filter((a) => !filtrar || filtrar(a)),
    [q.data, filtrar],
  );
  const sel = marcada(lista);
  const opciones = lista.map(opcion);
  if (ninguna && (lista.length || actual))
    opciones.unshift({ valor: NINGUNA, texto: ninguna.texto });
  return (
    <Desplegable
      etiqueta={etiqueta}
      valor={sel ? id(sel) : null}
      actual={actual}
      opciones={opciones}
      deshabilitado={!habilitado}
      vacio={vacio}
      onAbrir={() => setAbierta(true)}
      cargando={q.isFetching}
      error={q.isError ? (q.error as Error).message : null}
      onCambio={(v) => {
        if (v === NINGUNA) return ninguna?.onElegir();
        const a = lista.find((x) => id(x) === v);
        if (a) onElegir(a);
      }}
    />
  );
}

/** La que se llama igual; si hay varias, la del servicio pedido o el preferido */
function porNombre<T extends { nombre: string; typeOfService?: string | null }>(
  lista: T[],
  nombre: string,
  servicio?: string | null,
  preferido?: string,
) {
  const iguales = lista.filter((a) => plano(a.nombre) === plano(nombre));
  return (
    (servicio
      ? iguales.find((a) => plano(a.typeOfService) === plano(servicio))
      : undefined) ??
    (preferido
      ? iguales.find((a) => plano(a.typeOfService) === plano(preferido))
      : undefined) ??
    iguales[0]
  );
}
const actualDe = (nombre: string, servicio?: string | null): Opcion | null =>
  nombre || servicio
    ? {
        valor: "",
        cod: servicio || undefined,
        texto: nombre || "Por su servicio",
      }
    : null;

interface Agenda {
  pais: Pais;
  /** El nombre guardado */
  nombre: string;
  servicio?: string | null;
  etiqueta: string;
  onElegir: (a: AgendaElegida) => void;
}

/** Las agendas de recepción de la oficina, como en Recepción. `preferido`: con dos del mismo nombre (ST y SE), cuál */
export function AgendaRecepcionCampo({
  pais,
  oficina,
  nombre,
  servicio,
  preferido,
  etiqueta,
  onElegir,
}: Agenda & { oficina: string; preferido?: string }) {
  return (
    <ListaAlAbrir
      clave={["recepcion-agendas", pais, oficina]}
      cargar={() => recepcion.agendas(oficina, pais)}
      habilitado={!!oficina}
      id={(a) => a.scheduleId}
      opcion={(a) =>
        opcionAgenda(a.scheduleId, a.typeOfService, a.nombre, a.vigenteHasta)
      }
      marcada={(l) => porNombre(l, nombre, servicio, preferido)}
      actual={actualDe(nombre, servicio)}
      vacio={oficina ? "Elige la agenda" : "Elige una oficina"}
      etiqueta={etiqueta}
      onElegir={onElegir}
    />
  );
}

/** Los tipos de servicio (agendas) de picking del almacén, como en Picking. `solo`: RT o DT */
export function AgendaPickingCampo({
  pais,
  almacen,
  nombre,
  servicio,
  solo,
  etiqueta,
  onElegir,
}: Agenda & { almacen: string; solo?: string }) {
  return (
    <ListaAlAbrir
      clave={["picking-agendas", pais, almacen]}
      cargar={() => picking.agendas(almacen, pais)}
      habilitado={!!almacen}
      id={(a) => a.scheduleId}
      opcion={(a) =>
        opcionAgenda(a.scheduleId, a.typeOfService, a.nombre, a.vigenteHasta)
      }
      filtrar={solo ? (a) => plano(a.typeOfService) === plano(solo) : undefined}
      marcada={(l) =>
        nombre
          ? porNombre(l, nombre, servicio ?? solo)
          : servicio
            ? l.find((a) => plano(a.typeOfService) === plano(servicio))
            : undefined
      }
      actual={actualDe(nombre, servicio ?? solo)}
      vacio={almacen ? "Elige el tipo de servicio" : "Elige un almacén"}
      etiqueta={etiqueta}
      onElegir={onElegir}
    />
  );
}

/**
 * Las agendas de transferencia que llegan a la tienda, como en Transferencia:
 * por la sucursal de stock (las de ese origen a la tienda) o por el clúster de
 * destino (las que llegan a la tienda, de cualquier origen).
 */
export function AgendaTransferenciaCampo({
  pais,
  por,
  origen,
  destino,
  nombre,
  etiqueta,
  onElegir,
  onQuitar,
}: Agenda & {
  por: "origen" | "destino";
  origen: string;
  destino: string;
  onQuitar: () => void;
}) {
  const porOrigen = por === "origen";
  return (
    <ListaAlAbrir
      clave={
        porOrigen
          ? ["transferencia-agendas", pais, "origen-destino", origen, destino]
          : ["transferencia-agendas", pais, "destino", destino]
      }
      cargar={() =>
        transferencia.agendas(
          porOrigen ? { origen, destino, pais } : { destino, pais },
        )
      }
      habilitado={!!destino && (!porOrigen || !!origen)}
      id={(a) => a.scheduleId}
      opcion={(a) =>
        opcionAgenda(
          a.scheduleId,
          a.typeOfService,
          !porOrigen && a.origen
            ? `${a.nombre} (desde ${a.origen.code})`
            : a.nombre,
          a.vigenteHasta,
        )
      }
      marcada={(l) =>
        l.find(
          (a) =>
            plano(a.nombre) === plano(nombre) &&
            (!origen || !a.origen || a.origen.code === origen),
        ) ?? porNombre(l, nombre)
      }
      actual={nombre ? { valor: "", texto: nombre } : null}
      vacio={
        !destino
          ? "Falta la tienda"
          : porOrigen && !origen
            ? "Elige el origen"
            : "Sin transferencia"
      }
      etiqueta={etiqueta}
      ninguna={{ texto: "Sin transferencia", onElegir: onQuitar }}
      onElegir={onElegir}
    />
  );
}

/** Las zonas del operador, como en Despacho */
export function ZonaDespachoCampo({
  pais,
  operador,
  zona,
  etiqueta,
  onElegir,
  onQuitar,
}: {
  pais: Pais;
  operador: string;
  zona: string;
  etiqueta: string;
  onElegir: (z: ZonaDespacho) => void;
  /** Para dejarla vacía: todas las zonas del operador */
  onQuitar?: () => void;
}) {
  return (
    <ListaAlAbrir
      clave={["despacho-zonas", pais, operador]}
      cargar={() => despacho.zonas(operador, pais)}
      habilitado={!!operador}
      id={(z) => z.zoneId}
      opcion={(z) => ({ valor: z.zoneId, texto: z.nombre })}
      marcada={(l) => l.find((z) => plano(z.nombre) === plano(zona))}
      actual={zona ? { valor: "", texto: zona } : null}
      vacio={operador ? "Todas sus zonas" : "Elige un operador"}
      etiqueta={etiqueta}
      ninguna={
        onQuitar ? { texto: "Todas sus zonas", onElegir: onQuitar } : undefined
      }
      onElegir={onElegir}
    />
  );
}

/** Las agendas de una zona del operador, como en Despacho (la zona se busca por su nombre) */
export function AgendaDespachoCampo({
  pais,
  operador,
  zona,
  nombre,
  etiqueta,
  onElegir,
  onQuitar,
}: {
  pais: Pais;
  operador: string;
  zona: string;
  nombre: string;
  etiqueta: string;
  onElegir: (a: AgendaDespacho) => void;
  /** Para dejarla vacía: todas las agendas de la zona */
  onQuitar?: () => void;
}) {
  const [abierta, setAbierta] = useState(false);
  const zonas = useQuery({
    queryKey: ["despacho-zonas", pais, operador],
    queryFn: () => despacho.zonas(operador, pais),
    enabled: abierta && !!operador && !!zona,
    staleTime: MINUTOS_5,
  });
  const zoneId =
    (zonas.data ?? []).find((z) => plano(z.nombre) === plano(zona))?.zoneId ??
    null;
  const agendas = useQuery({
    queryKey: ["despacho-agendas", pais, zoneId],
    queryFn: () => despacho.agendas(zoneId!, pais),
    enabled: abierta && !!zoneId,
    staleTime: MINUTOS_5,
  });
  const lista = agendas.data ?? [];
  const sel = lista.find((a) => plano(a.nombre) === plano(nombre));
  const noHay =
    zonas.data && !zoneId ? `El operador no tiene la zona «${zona}».` : null;
  return (
    <Desplegable
      etiqueta={etiqueta}
      valor={sel?.mainScheduleId ?? null}
      actual={nombre ? { valor: "", texto: nombre } : null}
      opciones={[
        ...(onQuitar && (lista.length || nombre)
          ? [{ valor: NINGUNA, texto: "Todas sus agendas" }]
          : []),
        ...lista.map((a) => ({ valor: a.mainScheduleId, texto: a.nombre })),
      ]}
      deshabilitado={!operador || !zona}
      vacio={
        !operador
          ? "Elige un operador"
          : !zona
            ? "Elige una zona"
            : "Todas sus agendas"
      }
      onAbrir={() => setAbierta(true)}
      cargando={zonas.isFetching || agendas.isFetching}
      error={
        noHay ??
        (zonas.isError
          ? (zonas.error as Error).message
          : agendas.isError
            ? (agendas.error as Error).message
            : null)
      }
      onCambio={(v) => {
        if (v === NINGUNA) return onQuitar?.();
        const a = lista.find((x) => x.mainScheduleId === v);
        if (a) onElegir(a);
      }}
    />
  );
}
