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
      if (event.notification.data?.kind === "test") painel.postMessage({ type: "bpv-notification-test" });
      return;
    }
    await self.clients.openWindow(event.notification.data?.kind === "test" ? "/#configuracao-notificacoes" : "/");
  })());
});
