"use client";

import { useState } from "react";
import { Icono } from "./icono";
import { useNotificar } from "./notas";
import { copiarPng, descargarPng, motivoNoCopiar } from "@/lib/imagen";

/**
 * Copiar o descargar un cuadro como imagen. Con texto («Copiar como imagen») o
 * solo el icono (los de cada tabla del G12).
 */
export function BotonImagen({
  modo,
  generar,
  nombre,
  aviso,
  soloIcono = false,
  clase = "btn secundario",
  deshabilitado = false,
  titulo,
}: {
  modo: "copiar" | "descargar";
  generar: () => Promise<Blob>;
  /** El nombre del archivo al descargar */
  nombre?: string;
  /** Lo que dice el aviso al copiar */
  aviso?: string;
  soloIcono?: boolean;
  clase?: string;
  deshabilitado?: boolean;
  titulo?: string;
}) {
  const notificar = useNotificar();
  const [estado, setEstado] = useState<"" | "trabajando" | "hecho">("");

  const pulsar = async () => {
    setEstado("trabajando");
    try {
      if (modo === "copiar") {
        await copiarPng(generar);
        setEstado("hecho");
        notificar(aviso ?? "Copiado como imagen", "Pégalo en WhatsApp, Teams o un correo.");
        setTimeout(() => setEstado(""), 2200);
      } else {
        await descargarPng(generar, nombre ?? "imagen.png");
        setEstado("");
        notificar("Imagen descargada", nombre);
      }
    } catch (e) {
      setEstado("");
      if (modo === "copiar") notificar("No se pudo copiar la imagen", `${motivoNoCopiar(e)} Vuelve a intentarlo o descárgala.`, "mal");
      else notificar("No se pudo generar la imagen", (e as Error).message, "mal");
    }
  };

  const icono = modo === "copiar" ? "copiar" : "bajar";
  const texto = modo === "copiar" ? "Copiar como imagen" : "Descargar imagen";
  return (
    <button
      type="button"
      className={`${clase}${soloIcono ? " icono" : ""}${estado === "hecho" ? " hecho" : ""}`}
      disabled={deshabilitado || estado === "trabajando"}
      onClick={pulsar}
      title={titulo ?? (soloIcono ? texto : undefined)}
      aria-label={soloIcono ? (titulo ?? texto) : undefined}
    >
      {estado === "trabajando" ? <span className="giro-chico" /> : <Icono nombre={estado === "hecho" ? "check" : icono} />}
      {!soloIcono && (estado === "trabajando" ? "Generando…" : estado === "hecho" ? "Copiado" : texto)}
    </button>
  );
}
