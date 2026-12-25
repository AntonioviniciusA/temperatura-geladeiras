"use client";

import { Bell, BellOff, Clock } from "lucide-react";
import type { useNotifications } from "@/hooks/use-notifications";

type NotificationSettingsProps = ReturnType<typeof useNotifications>;

export function NotificationSettings({
  permission, notificationTime, isSupported, requestPermission, updateNotificationTime,
  permissionError,
}: NotificationSettingsProps) {
  const ativo = permission === "granted";
  return (
    <section id="configuracao-notificacoes" aria-label="Notificações do dispositivo"
      className="bg-card rounded-xl border border-border p-4 shadow-sm space-y-4 scroll-mt-24">
      <div className="flex items-start gap-3">
        <div className={`w-10 h-10 shrink-0 rounded-lg flex items-center justify-center ${ativo ? "bg-accent/20 text-accent" : "bg-secondary text-muted-foreground"}`}>
          {ativo ? <Bell className="w-5 h-5" /> : <BellOff className="w-5 h-5" />}
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="font-semibold text-card-foreground text-sm">Notificações deste dispositivo</h2>
          <p className="text-xs text-muted-foreground">
            {ativo ? "Permissão concedida." : !isSupported ? "Neste navegador é necessário um ambiente compatível." : permission === "denied" ? "Permissão bloqueada nas configurações do navegador." : "Ative as notificações para receber os lembretes."}
          </p>
        </div>
        {isSupported && permission === "default" && <button type="button" onClick={requestPermission}
          className="shrink-0 min-h-11 px-3 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium">Ativar</button>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor="horario-notificacoes" className="flex gap-2 items-center text-sm font-medium"><Clock className="w-4 h-4 text-muted-foreground" /> Lembrete diário (Brasília)</label>
        <input id="horario-notificacoes" type="time" value={notificationTime} onChange={(e) => updateNotificationTime(e.target.value)}
          className="min-h-11 max-w-full min-w-0 ml-auto px-2 py-1.5 bg-input border border-border rounded-lg text-base text-foreground focus:outline-none focus:ring-2 focus:ring-ring" />
      </div>
      {permissionError && <p className="text-sm text-destructive" role="alert">{permissionError}</p>}
      <p className="text-xs text-muted-foreground">No iPhone, adicione o site à Tela de Início e abra o atalho para ativar. Os lembretes dependem do painel aberto.</p>
    </section>
  );
}
