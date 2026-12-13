"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertTriangle, Bell, Check, ChevronDown, Clock } from "lucide-react";
import type { Geladeira, RegistroTemperatura } from "@/lib/types";
import { gerarNotificacoes, FUSO_BPV, VARIACAO_CRITICA } from "@/lib/notificacoes";

const CHAVE_LIDAS = "bpv-notificacoes-lidas-v1";
type Dados = { geladeiras: Geladeira[]; registros: RegistroTemperatura[] };

export function CentralNotificacoes({
  geladeiras, registros, onVerDetalhes,
}: Dados & { onVerDetalhes: (id: string) => void }) {
  const [dados, setDados] = useState<Dados>({ geladeiras, registros });
  const [agora, setAgora] = useState(() => new Date());
  const [lidas, setLidas] = useState<string[]>([]);
  const [aberta, setAberta] = useState(false);
  const [falha, setFalha] = useState(false);
  const [sincronizado, setSincronizado] = useState(false);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(CHAVE_LIDAS) || "[]");
      if (Array.isArray(saved)) setLidas(saved.filter((id): id is string => typeof id === "string"));
    } catch { /* O painel funciona mesmo sem armazenamento local. */ }
  }, []);

  useEffect(() => {
    setDados({ geladeiras, registros });
    const controller = new AbortController();
    let buscando = false;
    async function atualizar() {
      setAgora(new Date());
      if (buscando) return;
      buscando = true;
      try {
        const resposta = await fetch("/api/public", { cache: "no-store", signal: controller.signal });
        if (!resposta.ok) throw new Error("Falha ao atualizar");
        const dadosNovos = await resposta.json();
        if (!Array.isArray(dadosNovos.geladeiras) || !Array.isArray(dadosNovos.registros)) throw new Error("Dados inválidos");
        if (!controller.signal.aborted) {
          setDados(dadosNovos);
          setAgora(new Date());
          setFalha(false);
          setSincronizado(true);
        }
      } catch {
        if (!controller.signal.aborted) setFalha(true);
      } finally { buscando = false; }
    }
    void atualizar();
    const timer = window.setInterval(atualizar, 30_000);
    window.addEventListener("focus", atualizar);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      window.removeEventListener("focus", atualizar);
    };
  }, [geladeiras, registros]);

  const notificacoes = useMemo(() => gerarNotificacoes(dados.geladeiras, dados.registros, agora), [dados, agora]);
  const naoLidas = notificacoes.filter(n => !lidas.includes(n.id));
  const criticas = naoLidas.filter(n => n.tipo === "critica");

  function marcarLidas(ids: string[]) {
    const novas = [...new Set([...lidas, ...ids])].slice(-2000);
    setLidas(novas);
    try { localStorage.setItem(CHAVE_LIDAS, JSON.stringify(novas)); } catch { /* sessão atual */ }
  }

  return (
    <section className={`rounded-xl border p-4 bg-card space-y-3 ${criticas.length ? "border-destructive/60" : "border-border"}`} aria-label="Central de notificações">
      <button type="button" onClick={() => setAberta(!aberta)} aria-expanded={aberta}
        className="flex items-center gap-3 w-full text-left min-h-11">
        <div className={`relative shrink-0 p-2.5 rounded-lg ${criticas.length ? "bg-destructive/10 text-destructive" : "bg-secondary text-foreground"}`}>
          <Bell className="w-5 h-5" />
          {naoLidas.length > 0 && <span className="absolute -top-1 -right-1 rounded-full bg-destructive text-destructive-foreground text-[11px] font-bold min-w-5 px-1 text-center">{naoLidas.length}</span>}
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="font-semibold">Notificações</h2>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {criticas.length ? `${criticas.length} alertas críticos não lidos` : naoLidas.length ? `${naoLidas.length} não lidas` : "Nenhuma notificação nova"}
          </p>
        </div>
        <ChevronDown className={`w-5 h-5 transition-transform ${aberta ? "rotate-180" : ""}`} />
      </button>
      {falha && <p className="text-sm text-destructive" role="status">Não foi possível atualizar. Exibindo os últimos dados disponíveis.</p>}
      {!sincronizado && !falha && <p className="text-xs text-muted-foreground">Sincronizando notificações…</p>}
      {!aberta && criticas.length > 0 && <button onClick={() => setAberta(true)} className="w-full text-left text-sm bg-destructive/10 text-destructive p-3 rounded-lg font-medium">{criticas[0].titulo}<span className="block font-normal">{criticas[0].mensagem}</span></button>}
      {aberta && <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">Variação ≥ {VARIACAO_CRITICA} °C · Resumo às 9h (Brasília)</p>
          <button type="button" disabled={!naoLidas.length} onClick={() => marcarLidas(naoLidas.map(n => n.id))}
            className="text-sm text-primary disabled:opacity-50 flex items-center gap-1 min-h-10"><Check className="w-4 h-4" /> Marcar todas como lidas</button>
        </div>
        {!notificacoes.length && <p className="text-sm text-muted-foreground py-3">Nenhuma ocorrência ou resumo disponível neste momento.</p>}
        <ul className="space-y-2 max-h-[28rem] overflow-y-auto">
          {notificacoes.map(n => {
            const lida = lidas.includes(n.id);
            return <li key={n.id} className={`border rounded-lg p-3 space-y-2 ${n.tipo === "critica" ? "border-destructive/30" : "border-border"}`}>
              <div className="flex items-start gap-2">
                {n.tipo === "critica" ? <AlertTriangle className="w-5 h-5 shrink-0 text-destructive" /> : <Clock className="w-5 h-5 shrink-0 text-primary" />}
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-sm break-words">{n.titulo} {!lida && <span className="text-xs text-destructive">• Nova</span>}</p>
                  <p className="text-sm text-muted-foreground break-words">{n.mensagem}</p>
                  <p className="text-xs text-muted-foreground mt-1">{new Date(n.dataHora).toLocaleString("pt-BR", { timeZone: FUSO_BPV })}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-3 justify-end">
                {n.geladeiraId && geladeiras.some(g => g.id === n.geladeiraId) && <button type="button" className="text-sm font-medium text-primary min-h-10" onClick={() => onVerDetalhes(n.geladeiraId!)}>Ver equipamento</button>}
                {!lida && <button type="button" className="text-sm font-medium text-primary min-h-10" onClick={() => marcarLidas([n.id])}>Marcar como lida</button>}
              </div>
            </li>;
          })}
        </ul>
        <p className="text-xs text-muted-foreground">Atualização a cada 30 segundos com o painel aberto. Leitura registrada neste navegador; não confirma resolução da ocorrência.</p>
      </>}
    </section>
  );
}
