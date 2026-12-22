"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { pendenciasDiarias, type NotificacaoInterna } from "@/lib/notificacoes";
import { HORARIO_PADRAO, horarioInicial, horarioValido, estadoAgenda } from "@/lib/agenda-notificacoes";

const NOTIFICATION_TIME_KEY = "bpv:notification_time:v2";
const OLD_TIME_KEY = "notification_time";
const LAST_NOTIFICATION_KEY = "bpv:daily_notification:v2";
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
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const rodandoDiario = useRef(false);

  useEffect(() => {
    function sincronizar() {
      const supported = typeof Notification !== "undefined" && window.isSecureContext;
      setIsSupported(supported);
      setPermission(supported ? Notification.permission : "default");
      setNotificationTime(horarioInicial(ler(NOTIFICATION_TIME_KEY), ler(OLD_TIME_KEY)));
      setReady(true);
    }
    sincronizar();
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
      window.addEventListener("focus", sincronizar);
      window.addEventListener("storage", sincronizar);
      document.addEventListener("visibilitychange", sincronizar);
      return () => {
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
    setPermissionError(null);
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      return result === "granted";
    } catch {
      setPermissionError("Não foi possível obter permissão. Confira as configurações do dispositivo.");
      return false;
    }
  }, [isSupported]);

  const updateNotificationTime = useCallback((time: string) => {
    if (!horarioValido(time)) return;
    salvar(NOTIFICATION_TIME_KEY, time);
    setNotificationTime(time);
  }, []);

  useEffect(() => {
    if (!ready || permission !== "granted") return;
    const verificar = async () => {
      if (rodandoDiario.current) return;
      rodandoDiario.current = true;
      try {
        await executarUmaVez(LAST_NOTIFICATION_KEY, async () => {
          const { dia, enviar } = estadoAgenda(new Date(), notificationTime, ler(LAST_NOTIFICATION_KEY));
          if (!enviar) return;
          const resposta = await fetch("/api/public", { cache: "no-store" });
          if (!resposta.ok) return;
          const { geladeiras, registros } = await resposta.json();
          const total = pendenciasDiarias(geladeiras, registros, new Date()).length;
          if (!total) { salvar(LAST_NOTIFICATION_KEY, dia); return; }
          await mostrarNotificacao("BPV · Hora de medir as temperaturas!", {
            body: total === 1 ? "Falta medir um equipamento." : "Faltam medir " + total + " equipamentos.",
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
    permissionError };
}

// Apenas leituras recentes, com o painel aberto. Uma entrega por incidente e navegador.
export async function avisarCriticas(itens: NotificacaoInterna[], agora: Date) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const chave = "bpv:criticas:v1";
  try {
    await executarUmaVez(chave, async () => {
      const enviadas = new Set<string>(JSON.parse(ler(chave) ?? "[]"));
      const novas = itens.filter(n => !enviadas.has(n.id) && agora.getTime() - Date.parse(n.dataHora) <= 30 * 60_000);
      if (!novas.length) return;
      await mostrarNotificacao(novas.length === 1 ? novas[0].titulo : novas.length + " alertas críticos de temperatura", {
        body: novas.length === 1 ? novas[0].mensagem : "Confira os equipamentos no painel.",
        icon: "/pwa-icon-192.png", tag: "bpv-temperatura-" + novas[0].id,
      });
      novas.forEach(n => enviadas.add(n.id));
      salvar(chave, JSON.stringify([...enviadas].slice(-300)));
    });
  } catch { /* A central continua disponível sem notificações do navegador. */ }
}
