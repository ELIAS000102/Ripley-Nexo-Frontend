/*
 * El service worker de los avisos del monitoreo de capacidad (G12).
 *
 * Solo atiende los clics en el aviso del sistema operativo: no guarda nada en
 * caché ni intercepta peticiones. «Enterado» se lo dice a las pestañas de Nexo
 * abiertas; «Ver G12» (o pulsar el aviso) trae una al frente en el G12, o abre
 * una nueva si no queda ninguna.
 */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const datos = e.notification.data || {};
  e.waitUntil(
    (async () => {
      const pestanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (e.action === "enterado") {
        pestanas.forEach((c) => c.postMessage({ tipo: "g12-enterado", alertas: datos.alertas || [] }));
        if (pestanas.length) return;
      }
      const nexo = pestanas[0];
      if (nexo) {
        await nexo.focus();
        nexo.postMessage({ tipo: "g12-ver" });
        return;
      }
      await self.clients.openWindow(datos.url || "/reportes/g12");
    })(),
  );
});
