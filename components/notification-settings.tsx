"use client";

import { Bell, BellOff, CheckCircle2, Clock, FlaskConical } from "lucide-react";
import type { useNotifications } from "@/hooks/use-notifications";

type NotificationSettingsProps = ReturnType<typeof useNotifications>;

export function NotificationSettings({
  permission, notificationTime, isSupported, requestPermission, updateNotificationTime,
  testStatus, testBusy, testError, sendTest, confirmTest,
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
            {ativo ? "Permissão concedida." : !isSupported ? "Neste navegador é necessário um ambiente compatível." : permission === "denied" ? "Permissão bloqueada nas configurações do navegador." : "Ative as notificações para receber o teste."}
          </p>
        </div>
        {isSupported && permission === "default" && <button type="button" onClick={requestPermission}
          className="shrink-0 min-h-11 px-3 py-2 bg-primary text-primary-foreground rounded-lg text-sm font-medium">Ativar e testar</button>}
      </div>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor="horario-notificacoes" className="flex gap-2 items-center text-sm font-medium"><Clock className="w-4 h-4 text-muted-foreground" /> Lembrete diário (Brasília)</label>
        <input id="horario-notificacoes" type="time" value={notificationTime} onChange={(e) => updateNotificationTime(e.target.value)}
          className="min-h-11 shrink-0 px-2 py-1.5 bg-input border border-border rounded-lg text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring" />
      </div>
      <div className="rounded-lg border border-border p-3 space-y-3" aria-live="polite">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <FlaskConical className="w-4 h-4 text-primary" /> Teste de notificação
        </div>
        {testStatus === "confirmado" ? <p className="flex items-center gap-2 text-sm text-success font-medium"><CheckCircle2 className="w-5 h-5 shrink-0" /> Recebimento confirmado neste dispositivo.</p> :
          testStatus === "enviado" ? <>
            <p className="text-sm text-muted-foreground">O teste foi solicitado ao dispositivo. Se você recebeu a notificação, confirme abaixo.</p>
            <button type="button" onClick={confirmTest} disabled={testBusy}
              className="min-h-12 w-full px-4 py-3 bg-primary text-primary-foreground rounded-lg font-semibold text-sm disabled:opacity-50">Confirmar que recebi a notificação</button>
          </> : <p className="text-sm text-muted-foreground">{testBusy ? "Enviando teste…" : ativo ? "Aguardando o teste neste dispositivo." : "Ative a permissão para iniciar o teste automático."}</p>}
        {testError && <p className="text-sm text-destructive" role="alert">{testError}</p>}
        {ativo && <button type="button" disabled={testBusy} onClick={() => sendTest(true)}
          className="min-h-11 w-full border border-border rounded-lg px-3 py-2 text-sm font-medium hover:bg-secondary disabled:opacity-50">
          {testBusy ? "Enviando…" : testStatus === "pendente" ? "Enviar teste agora" : "Reenviar teste"}
        </button>}
      </div>
      <p className="text-xs text-muted-foreground">O teste automático ocorre uma vez por navegador/instalação. No iPhone, adicione o site à Tela de Início e abra o atalho para ativar. Lembretes dependem do painel aberto; não são push em segundo plano.</p>
    </section>
  );
}
