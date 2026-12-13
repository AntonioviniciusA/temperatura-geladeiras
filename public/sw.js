// Sem cache de páginas, APIs ou dados autenticados.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));
self.addEventListener("notificationclick", event => {
  event.notification.close();
  event.waitUntil((async () => {
    const clients = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const painel = clients.find(client => new URL(client.url).pathname === "/");
    if (painel) {
      await painel.focus();
      return;
    }
    await self.clients.openWindow("/");
  })());
});
