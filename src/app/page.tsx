import { redirect } from "next/navigation";

/** La portada es picking; el panel manda a «Entrar» si no hay sesión */
export default function Inicio() {
  redirect("/picking");
}
