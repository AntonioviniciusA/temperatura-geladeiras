"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { HORARIO_PADRAO, horarioInicial, horarioValido, estadoAgenda, estadoTeste, type EstadoTeste } from "@/lib/agenda-notificacoes";

const NOTIFICATION_TIME_KEY = "bpv:notification_time:v2";
const OLD_TIME_KEY = "notification_time";
const LAST_NOTIFICATION_KEY = "bpv:daily_notification:v2";
const TEST_KEY = "bpv:notification_test:2026-12-v1";
const memory = new Map<string, string>();

function ler(chave: string) {
  try { return localStorage.getItem(chave) ?? memory.get(chave) ?? null; }
  catch { return memory.get(chave) ?? null; }
}
function salvar(chave: string, valor: string) {
  memory.set(chave, valor);
  try { localStorage.setItem(chave, valor); } catch { /* Mantém a sessão se armazenamento for bloqueado. */ }
}

async function mostrarNotificacao(titulo: string, options: NotificationOptions) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") {
    throw new Error("Permissão para notificações não concedida.");
  }
  if ("serviceWorker" in navigator) {
    try {
      const registration = await navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" });
      const worker = registration.active ? registration : await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Ativação do serviço demorou demais.")), 10000)),
      ]);
      await worker.showNotification(titulo, options);
      return;
    } catch {
      // Navegadores de desktop também podem oferecer notificação direta.
    }
  }
  const notification = new Notification(titulo, options);
  notification.onclick = () => { window.focus(); document.getElementById("configuracao-notificacoes")?.scrollIntoView({ block: "center" }); notification.close(); };
}

// Evita disparos concorrentes entre abas no mesmo navegador quando Web Locks está disponível.
async function executarUmaVez<T>(nome: string, tarefa: () => Promise<T>): Promise<T> {
  if (navigator.locks?.request) return navigator.locks.request(nome, tarefa);
  return tarefa();
}

export function useNotifications() {
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [notificationTime, setNotificationTime] = useState(HORARIO_PADRAO);
  const [isSupported, setIsSupported] = useState(false);
  const [ready, setReady] = useState(false);
  const [testStatus, setTestStatus] = useState<EstadoTeste>("pendente");
  const [testBusy, setTestBusy] = useState(false);
  const [testError, setTestError] = useState<string | null>(null);
  const busy = useRef(false);
  const rodandoDiario = useRef(false);

  useEffect(() => {
    function sincronizar() {
      const supported = typeof Notification !== "undefined" && window.isSecureContext;
      setIsSupported(supported);
      setPermission(supported ? Notification.permission : "default");
      setTestStatus(estadoTeste(ler(TEST_KEY)));
      setNotificationTime(horarioInicial(ler(NOTIFICATION_TIME_KEY), ler(OLD_TIME_KEY)));
      setReady(true);
    }
    sincronizar();
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
      const focar = (e: MessageEvent) => {
        if (e.data?.type === "bpv-notification-test") document.getElementById("configuracao-notificacoes")?.scrollIntoView({ block: "center" });
      };
      navigator.serviceWorker.addEventListener("message", focar);
      window.addEventListener("focus", sincronizar);
      window.addEventListener("storage", sincronizar);
      document.addEventListener("visibilitychange", sincronizar);
      return () => {
        navigator.serviceWorker.removeEventListener("message", focar);
        window.removeEventListener("focus", sincronizar);
        window.removeEventListener("storage", sincronizar);
        document.removeEventListener("visibilitychange", sincronizar);
      };
    }
    window.addEventListener("focus", sincronizar);
    window.addEventListener("storage", sincronizar);
    return () => {
      window.removeEventListener("focus", sincronizar);
      window.removeEventListener("storage", sincronizar);
    };
  }, []);

  const requestPermission = useCallback(async () => {
    if (!isSupported) return false;
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      return result === "granted";
    } catch {
      setTestError("Não foi possível obter permissão. Confira as configurações do dispositivo.");
      return false;
    }
  }, [isSupported]);

  const updateNotificationTime = useCallback((time: string) => {
    if (!horarioValido(time)) return;
    salvar(NOTIFICATION_TIME_KEY, time);
    setNotificationTime(time);
  }, []);

  const sendTest = useCallback(async (manual = false) => {
    if (busy.current || permission !== "granted") return;
    busy.current = true;
    setTestBusy(true);
    setTestError(null);
    try {
      await executarUmaVez(TEST_KEY, async () => {
        const estado = estadoTeste(ler(TEST_KEY));
        if (!manual && estado !== "pendente") { setTestStatus(estado); return; }
        // O estado só muda se a API do dispositivo aceitar a notificação.
        await mostrarNotificacao("BPV · Teste de notificação", {
          body: "Se você recebeu esta mensagem, abra o painel e confirme o recebimento.",
          icon: "/pwa-icon-192.png", tag: TEST_KEY,
          data: { kind: "test" },
        });
        salvar(TEST_KEY, "enviado");
        setTestStatus("enviado");
      });
    } catch {
      setTestError("Não foi possível apresentar o teste. Confira as permissões e tente novamente.");
    } finally {
      busy.current = false;
      setTestBusy(false);
    }
  }, [permission]);

  const confirmTest = useCallback(() => {
    if (estadoTeste(ler(TEST_KEY)) !== "enviado") return;
    salvar(TEST_KEY, "confirmado");
    setTestStatus("confirmado");
    setTestError(null);
  }, []);

  useEffect(() => {
    if (ready && permission === "granted") void sendTest();
  }, [ready, permission, sendTest]);

  useEffect(() => {
    if (!ready || permission !== "granted") return;
    const verificar = async () => {
      if (rodandoDiario.current) return;
      rodandoDiario.current = true;
      try {
        await executarUmaVez(LAST_NOTIFICATION_KEY, async () => {
          const { dia, enviar } = estadoAgenda(new Date(), notificationTime, ler(LAST_NOTIFICATION_KEY));
          if (!enviar) return;
          await mostrarNotificacao("BPV · Hora de medir as temperaturas!", {
            body: "Não esqueça de registrar as temperaturas das geladeiras hoje.",
            icon: "/pwa-icon-192.png", tag: "medicao-diaria",
            data: { kind: "daily" },
          });
          salvar(LAST_NOTIFICATION_KEY, dia);
        });
      } catch { /* Uma nova tentativa acontece na próxima verificação. */ }
      finally { rodandoDiario.current = false; }
    };
    void verificar();
    const interval = window.setInterval(verificar, 30000);
    window.addEventListener("focus", verificar);
    return () => { window.clearInterval(interval); window.removeEventListener("focus", verificar); };
  }, [ready, permission, notificationTime]);

  return { permission, notificationTime, isSupported, requestPermission, updateNotificationTime,
    testStatus, testBusy, testError, sendTest, confirmTest };
}
