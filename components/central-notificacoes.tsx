"use client";

import { LimitesTemperatura } from "./limites-temperatura";
import { avisarCriticas } from "@/hooks/use-notifications";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Bell, Check, ChevronDown, Clock, Trash2 } from "lucide-react";
import type { Geladeira, RegistroTemperatura } from "@/lib/types";
import { gerarCentralNotificacoes, FUSO_BPV, VARIACAO_CRITICA, separarNotificacoes, apagarNotificacoesLidas } from "@/lib/notificacoes";

const CHAVE_LIDAS = "bpv-notificacoes-lidas-v1";
const CHAVE_APAGADAS = "bpv-notificacoes-apagadas-v1";

function lerIds(chave: string): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(chave) || "[]");
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
  } catch { return []; }
}
function salvarIds(chave: string, ids: string[]) {
  try { const valor = JSON.stringify(ids); if (localStorage.getItem(chave) !== valor) localStorage.setItem(chave, valor); } catch { /* mantém o estado da sessão */ }
}
type EstadoNotificacoes = { lidas: string[]; apagadas: string[] };
function unirEstado(a: EstadoNotificacoes, b: EstadoNotificacoes): EstadoNotificacoes {
  const apagadas = [...new Set([...a.apagadas, ...b.apagadas])].sort();
  const removidas = new Set(apagadas);
  return { apagadas, lidas: [...new Set([...a.lidas, ...b.lidas])].filter(id => !removidas.has(id)).sort() };
}
function lerEstado(): EstadoNotificacoes {
  return { lidas: lerIds(CHAVE_LIDAS), apagadas: lerIds(CHAVE_APAGADAS) };
}
type Dados = { geladeiras: Geladeira[]; registros: RegistroTemperatura[] };

export function CentralNotificacoes({
  geladeiras, registros, onVerDetalhes, horario = "09:00", atualizar,
}: Dados & { horario?: string; atualizar?: () => void; onVerDetalhes: (id: string) => void }) {
  const [dados, setDados] = useState<Dados>({ geladeiras, registros });
  const [agora, setAgora] = useState(() => new Date());
  const [lidas, setLidas] = useState<string[]>([]);
  const [apagadas, setApagadas] = useState<string[]>([]);
  const [aberta, setAberta] = useState(false);
  const [falha, setFalha] = useState(false);
  const [sincronizado, setSincronizado] = useState(false);

  const estadoAtual = useRef<EstadoNotificacoes>({ lidas: [], apagadas: [] });
  const confirmado = useRef<EstadoNotificacoes>({ lidas: [], apagadas: [] });
  const sincronizarEstado = useRef<() => void>(() => {});
  const [falhaEstado, setFalhaEstado] = useState(false);
  const [estadoPronto, setEstadoPronto] = useState(false);

  function aplicarEstado(novo: EstadoNotificacoes) {
    const unido = unirEstado(estadoAtual.current, unirEstado(lerEstado(), novo));
    estadoAtual.current = unido;
    setLidas(unido.lidas);
    setApagadas(unido.apagadas);
    // Salva inclusive quando offline. As exclusões têm precedência.
    salvarIds(CHAVE_APAGADAS, unido.apagadas);
    salvarIds(CHAVE_LIDAS, unido.lidas);
  }

  useEffect(() => {
    let ativo = true, ocupado = false, repetir = false;
    const controller = new AbortController();
    aplicarEstado(lerEstado());

    async function sincronizar() {
      if (!ativo) return;
      if (ocupado) { repetir = true; return; }
      ocupado = true;
      try {
        aplicarEstado(lerEstado());
        const anterior = confirmado.current;
        const lidasConfirmadas = new Set([...anterior.lidas, ...anterior.apagadas]);
        const apagadasConfirmadas = new Set(anterior.apagadas);
        const novasLidas = estadoAtual.current.lidas.filter(id => !lidasConfirmadas.has(id)).slice(0, 500);
        const novasApagadas = estadoAtual.current.apagadas.filter(id => !apagadasConfirmadas.has(id)).slice(0, 500);
        const temMudancas = novasLidas.length || novasApagadas.length;
        const resposta = await fetch("/api/notificacoes", {
          cache: "no-store", signal: controller.signal,
          ...(temMudancas ? {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ lidas: novasLidas, apagadas: novasApagadas }),
          } : {}),
        });
        if (!resposta.ok) throw new Error("Falha na sincronização");
        const remoto: EstadoNotificacoes = await resposta.json();
        if (!Array.isArray(remoto.lidas) || !Array.isArray(remoto.apagadas)) throw new Error("Resposta inválida");
        if (!ativo) return;
        confirmado.current = unirEstado(confirmado.current, remoto);
        aplicarEstado(remoto);
        setFalhaEstado(false);
        setEstadoPronto(true);
        // Processa todos os lotes da migração, sem perder ações durante o fetch.
        if (novasLidas.length === 500 || novasApagadas.length === 500) repetir = true;
      } catch {
        if (ativo) setFalhaEstado(true);
      } finally {
        ocupado = false;
        if (ativo && repetir) { repetir = false; void sincronizar(); }
      }
    }

    sincronizarEstado.current = () => void sincronizar();
    void sincronizar();
    const atualizarOutrasAbas = (event: StorageEvent) => {
      if (event.key === CHAVE_LIDAS || event.key === CHAVE_APAGADAS || event.key === null) {
        aplicarEstado(lerEstado());
        void sincronizar();
      }
    };
    const timer = window.setInterval(sincronizar, 30_000);
    window.addEventListener("storage", atualizarOutrasAbas);
    window.addEventListener("focus", sincronizar);
    window.addEventListener("online", sincronizar);
    return () => {
      ativo = false;
      controller.abort();
      sincronizarEstado.current = () => {};
      window.clearInterval(timer);
      window.removeEventListener("storage", atualizarOutrasAbas);
      window.removeEventListener("focus", sincronizar);
      window.removeEventListener("online", sincronizar);
    };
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

  const notificacoes = useMemo(() => gerarCentralNotificacoes(dados.geladeiras, dados.registros, agora, horario), [dados, agora, horario]);
  const { visiveis, naoLidas, lidasVisiveis } = separarNotificacoes(estadoPronto || falhaEstado ? notificacoes : [], lidas, apagadas);
  const criticas = naoLidas.filter(n => n.tipo === "critica");

  useEffect(() => {
    if (estadoPronto && sincronizado && !falha && !falhaEstado && criticas.length)
      void avisarCriticas(criticas, agora);
  }, [estadoPronto, sincronizado, falha, falhaEstado, criticas, agora]);

  function marcarLidas(ids: string[]) {
    aplicarEstado({ lidas: ids, apagadas: [] });
    sincronizarEstado.current();
  }

  function apagarLidas(ids: string[]) {
    const atual = unirEstado(estadoAtual.current, lerEstado());
    const novas = apagarNotificacoesLidas(ids, atual.lidas, atual.apagadas);
    aplicarEstado({ lidas: [], apagadas: novas });
    sincronizarEstado.current();
  }

  return (
    <section className={`rounded-xl border p-4 bg-card space-y-3 ${criticas.length ? "border-destructive/60" : "border-border"}`} aria-label="Central de notificações e alertas">
      <button type="button" onClick={() => setAberta(!aberta)} aria-expanded={aberta}
        className="flex items-center gap-3 w-full text-left min-h-11">
        <div className={`relative shrink-0 p-2.5 rounded-lg ${criticas.length ? "bg-destructive/10 text-destructive" : "bg-secondary text-foreground"}`}>
          <Bell className="w-5 h-5" />
          {naoLidas.length > 0 && <span className="absolute -top-1 -right-1 rounded-full bg-destructive text-destructive-foreground text-[11px] font-bold min-w-5 px-1 text-center">{naoLidas.length}</span>}
        </div>
        <div className="flex-1 min-w-0">
          <h2 className="font-semibold">Notificações e alertas</h2>
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {criticas.length ? `${criticas.length} alertas críticos não lidos` : naoLidas.length ? `${naoLidas.length} não lidas` : "Nenhuma notificação nova"}
          </p>
        </div>
        <ChevronDown className={`w-5 h-5 transition-transform ${aberta ? "rotate-180" : ""}`} />
      </button>
      {!aberta && dados.geladeiras.some(g => g.estado !== "arquivada" && g.estado !== "desligada" && g.limiteMin == null) &&
        <button type="button" onClick={() => setAberta(true)} className="text-left text-sm text-primary">
          Há equipamentos sem faixa definida. Configurar limites
        </button>}
      {falha && <p className="text-sm text-destructive" role="status">Não foi possível atualizar. Exibindo os últimos dados disponíveis.</p>}
      {falhaEstado && <p className="text-sm text-destructive" role="status">Não foi possível sincronizar leituras e exclusões. Tentaremos novamente automaticamente.</p>}
      {(!sincronizado || !estadoPronto) && !falha && !falhaEstado && <p className="text-xs text-muted-foreground">Sincronizando notificações…</p>}
      {!aberta && criticas.length > 0 && <button onClick={() => setAberta(true)} className="w-full text-left text-sm bg-destructive/10 text-destructive p-3 rounded-lg font-medium">{criticas[0].titulo}<span className="block font-normal">{criticas[0].mensagem}</span></button>}
      {aberta && <>
        <LimitesTemperatura equipamentos={dados.geladeiras.filter(g => g.estado !== "arquivada")} atualizar={atualizar} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">Variação a partir de {VARIACAO_CRITICA} °C. Crítico a partir de {2 * VARIACAO_CRITICA} °C de desvio ou fora da faixa definida. Pendências às {horario} (Brasília).</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <button type="button" disabled={!naoLidas.length} onClick={() => marcarLidas(naoLidas.map(n => n.id))}
              className="text-sm text-primary disabled:opacity-50 flex items-center gap-1 min-h-10"><Check className="w-4 h-4" /> Marcar todas como lidas</button>
            <button type="button" disabled={!lidasVisiveis.length} onClick={() => apagarLidas(lidasVisiveis.map(n => n.id))}
              className="text-sm text-destructive disabled:opacity-50 flex items-center gap-1 min-h-10"><Trash2 className="w-4 h-4" /> Apagar lidas ({lidasVisiveis.length})</button>
          </div>
        </div>
        {!visiveis.length && <p className="text-sm text-muted-foreground py-3">Nenhuma notificação no painel.</p>}
        <ul className="space-y-2 max-h-[28rem] overflow-y-auto">
          {visiveis.map(n => {
            const lida = lidas.includes(n.id);
            return <li key={n.id} className={`border rounded-lg p-3 space-y-2 ${n.tipo === "critica" ? "border-destructive/30" : "border-border"}`}>
              <div className="flex items-start gap-2">
                {n.tipo === "critica" ? <AlertTriangle className="w-5 h-5 shrink-0 text-destructive" /> : n.tipo === "aviso" ? <AlertTriangle className="w-5 h-5 shrink-0 text-warning" /> : <Clock className="w-5 h-5 shrink-0 text-primary" />}
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-sm break-words">{n.titulo} {!lida && <span className="text-xs text-destructive">• Nova</span>}</p>
                  <p className="text-sm text-muted-foreground break-words">{n.mensagem}</p>
                  <p className="text-xs text-muted-foreground mt-1">{new Date(n.dataHora).toLocaleString("pt-BR", { timeZone: FUSO_BPV })}</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-3 justify-end">
                {n.geladeiraId && geladeiras.some(g => g.id === n.geladeiraId) && <button type="button" className="text-sm font-medium text-primary min-h-10" onClick={() => onVerDetalhes(n.geladeiraId!)}>Ver equipamento</button>}
                {lida ? <button type="button" className="text-sm font-medium text-destructive min-h-10 flex items-center gap-1" aria-label={`Apagar: ${n.titulo}`} onClick={() => apagarLidas([n.id])}><Trash2 className="w-4 h-4" /> Apagar</button>
                  : <button type="button" className="text-sm font-medium text-primary min-h-10" onClick={() => marcarLidas([n.id])}>Marcar como lida</button>}
              </div>
            </li>;
          })}
        </ul>
        <p className="text-xs text-muted-foreground">Atualização a cada 30 segundos com o painel aberto. Leitura e exclusão sincronizadas entre dispositivos; não alteram o histórico nem confirmam resolução.</p>
      </>}
    </section>
  );
}
