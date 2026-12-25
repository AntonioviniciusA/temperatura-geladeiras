"use client";

import { useState, useMemo, useRef, useEffect } from "react";
import type { Geladeira, RegistroTemperatura } from "@/lib/types";
import {
  X,
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  ChevronDown,
  Edit3,
  Check,
  Sparkles,

} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  parseISO,
  eachMonthOfInterval,
  subDays,
} from "date-fns";
import { ptBR } from "date-fns/locale";
import { diaBrasilia, indexarRegistros, indexarDiasReais, inicioRegistro, listarFaltantes, INICIO_HISTORICO_AGOSTO, mediaVizinha, type PedidoEstimativa, type ResultadoEstimativas } from "@/lib/estimativas";
import { useToast } from "@/components/ui/use-toast";

interface FaltantesViewProps {
  geladeiras: Geladeira[];
  registros: RegistroTemperatura[];
  onClose: () => void;
  historicoDesde?: string | null;
  onPreencherEstimativas: (pedidos: PedidoEstimativa[], senha: string, regularizarAgosto?: boolean, onProgresso?: (quantidade: number, total: number) => void) => Promise<ResultadoEstimativas & {excluidos?:number}>;
  onRegistrar: (
    geladeiraId: string,
    temp: number,
    dataHora?: string,
  ) => Promise<void>;
}

// Ative novamente quando for necessário regularizar o histórico completo desde agosto.
const EXIBIR_REGULARIZACAO_AGOSTO = false;

const MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];

export function FaltantesView({
  geladeiras,
  registros,
  onClose,
  onRegistrar,
  onPreencherEstimativas,
  historicoDesde,
}: FaltantesViewProps) {
  const hoje = parseISO(diaBrasilia(new Date()));
  const ontem = subDays(hoje, 1);

  const [periodo, setPeriodo] = useState(format(ontem, "yyyy-MM"));
  const [selecao, setSelecao] = useState("");
  const ativo = useRef<HTMLButtonElement>(null);
  const [filtroGeladeira, setFiltroGeladeira] = useState<string>("todos");
  const [editandoDia, setEditandoDia] = useState<{ gid: string; dataISO: string } | null>(null);
  const [editValor, setEditValor] = useState<string>("");
  const [savingId, setSavingId] = useState<string | null>(null);
  const [pedidosMedia, setPedidosMedia] = useState<PedidoEstimativa[] | null>(null);
  const [regularizarAgosto,setRegularizarAgosto]=useState(false);
  const [confirmarExclusao,setConfirmarExclusao]=useState(false);
  const [progresso,setProgresso]=useState({quantidade:0,total:0});
  const [senhaMestre, setSenhaMestre] = useState("");
  const [preenchendo, setPreenchendo] = useState(false);
  const [erroMedia, setErroMedia] = useState("");
  const indice = useMemo(() => indexarRegistros(registros), [registros]);
  const diasReais=useMemo(()=>indexarDiasReais(indice),[indice]);
  const pedidosPeriodo=useMemo(()=>EXIBIR_REGULARIZACAO_AGOSTO ? listarFaltantes(geladeiras,registros,INICIO_HISTORICO_AGOSTO) : [],[geladeiras,registros]);
  const { toast } = useToast();

  const limite = format(ontem, "yyyy-MM-dd");
  const primeiroDia = geladeiras.reduce((min, g) => {
    const inicio = inicioRegistro(g, diasReais);
    return inicio && inicio < min ? inicio : min;
  }, limite);
  const corte = historicoDesde?.slice(0, 10) || "";
  const inicio = corte > primeiroDia && corte <= limite ? corte : primeiroDia;
  const meses = useMemo(() => eachMonthOfInterval({
    start: parseISO(inicio), end: parseISO(limite),
  }).map(data => format(data, "yyyy-MM")), [inicio, limite]);
  const indiceMes = Math.max(0, meses.indexOf(periodo));
  const mes = meses[indiceMes];

  const getTemperaturaDia = (gid: string, data: Date) => {
    const dados = indice.get(gid + ":" + format(data, "yyyy-MM-dd"));
    return dados ? dados.soma / dados.total : null;
  };
  const getSugestaoMedia = (gid: string, data: Date) => mediaVizinha(indice, gid, format(data, "yyyy-MM-dd"),diasReais);

  const dadosMes = useMemo(() => {
    if (geladeiras.length === 0) return [];
    const inicio = startOfMonth(parseISO(mes + "-01"));
    const fim = endOfMonth(inicio);
    const diasDoMes = eachDayOfInterval({ start: inicio, end: fim });
    const geladeirasFiltradas = filtroGeladeira === "todos"
      ? geladeiras
      : geladeiras.filter((g) => g.id === filtroGeladeira);
    const resultado: Array<{
      data: Date;
      dataISO: string;
      porGeladeira: Array<{
        geladeira: Geladeira;
        temperatura: number | null;
        sugestao: number | null;
        idRow: string;
      }>;
      faltantesNoDia: number;
      totalNoDia: number;
    }> = [];
    for (const d of diasDoMes) {
      if (d > ontem) break;
      if (historicoDesde && format(d, "yyyy-MM-dd") + "T15:00:00.000Z" < historicoDesde) continue;
      const porGeladeira = geladeirasFiltradas.filter(g => { const inicio=inicioRegistro(g,diasReais);return inicio!==null && format(d,"yyyy-MM-dd")>=inicio; }).map((g) => ({
        geladeira: g,
        temperatura: getTemperaturaDia(g.id, d),
        sugestao: getSugestaoMedia(g.id, d),
        idRow: `${g.id}-${format(d, "yyyy-MM-dd")}`,
      }));
      const faltantesNoDia = porGeladeira.filter((p) => p.temperatura === null).length;
      resultado.push({
        data: d,
        dataISO: format(d, "yyyy-MM-dd"),
        porGeladeira,
        faltantesNoDia,
        totalNoDia: porGeladeira.length,
      });
    }
    return resultado;
  }, [geladeiras, registros, mes, limite, filtroGeladeira, historicoDesde]);

  const totalRegistrosFaltantes = useMemo(() => {
    return dadosMes.reduce((acc, dia) => acc + dia.faltantesNoDia, 0);
  }, [dadosMes]);

  const diasComFaltantes = useMemo(() => {
    return dadosMes.filter((d) => d.faltantesNoDia > 0);
  }, [dadosMes]);

  const indiceDia = diasComFaltantes.findIndex(d => d.dataISO >= selecao);
  const posicao = indiceDia < 0 ? diasComFaltantes.length - 1 : indiceDia;
  const dia = diasComFaltantes[posicao];
  const ocupado = preenchendo || !!savingId;

  useEffect(() => {
    ativo.current?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [dia?.dataISO, filtroGeladeira]);

  const navegar = (dataISO = "") => {
    cancelarEdicao();
    setSelecao(dataISO);
  };
  const mudarMes = (valor: string) => {
    setPeriodo(valor);
    navegar();
  };

  const iniciarEdicao = (gid: string, dataISO: string) => {
    setEditandoDia({ gid, dataISO });
    setEditValor("");
  };

  const cancelarEdicao = () => {
    setEditandoDia(null);
    setEditValor("");
  };

  const salvarEdicao = async (gid: string, dataISO: string, usarSugestao: boolean = false) => {
    if (usarSugestao) {
      solicitarMedia([{ geladeiraId: gid, dia: dataISO }]);
      return;
    }
    const tempStr = editValor;
    const temp = parseFloat(tempStr.replace(",", "."));
    if (isNaN(temp)) {
      toast({ title: "Erro", description: "Temperatura inválida", variant: "destructive" });
      return;
    }
    const rowId = `${gid}-${dataISO}`;
    setSavingId(rowId);
    try {
      await onRegistrar(gid, temp, dataISO);
      toast({
        title: "Sucesso",
        description: `Registro salvo: ${format(parseISO(dataISO), "dd/MM/yyyy", { locale: ptBR })} - ${temp}°C`,
      });
      cancelarEdicao();
    } catch (err: any) {
      toast({ title: "Erro", description: err.message, variant: "destructive" });
    } finally {
      setSavingId(null);
    }
  };

  const solicitarMedia = (pedidos: PedidoEstimativa[], regularizar=false) => {
    if (preenchendo || savingId) return;
    if (!pedidos.length && !regularizar) {
      toast({ title: "Sem estimativas disponíveis", description: "É necessária pelo menos uma medição real no histórico do equipamento." });
      return;
    }
    setErroMedia("");
    setSenhaMestre("");
    setRegularizarAgosto(regularizar);
    setConfirmarExclusao(false);
    setProgresso({quantidade:0,total:pedidos.length});
    setPedidosMedia(pedidos);
  };
  const pedidosDia = (dia: typeof diasComFaltantes[0]) => dia.porGeladeira
    .filter(p => p.temperatura === null && p.sugestao !== null)
    .map(p => ({ geladeiraId: p.geladeira.id, dia: dia.dataISO }));
  const preencherDiaComMedia = (dia: typeof diasComFaltantes[0]) => solicitarMedia(pedidosDia(dia));
  const preencherTodosComMedia = () => solicitarMedia(diasComFaltantes.flatMap(pedidosDia));
  const cancelarMedia = () => {
    if (preenchendo) return;
    setPedidosMedia(null);
    setSenhaMestre("");
    setErroMedia("");
  };
  const confirmarMedia = async () => {
    if (!pedidosMedia || !senhaMestre || preenchendo || (regularizarAgosto && !confirmarExclusao)) return;
    setPreenchendo(true);
    setErroMedia("");
    try {
      const resultado = await onPreencherEstimativas(pedidosMedia, senhaMestre,regularizarAgosto,(quantidade,total)=>setProgresso({quantidade,total}));
      toast({ title: "Estimativas salvas", description: `${resultado.preenchidos} preenchidas; ${resultado.ignorados} ignoradas (já existentes ou sem dados válidos).${resultado.excluidos!==undefined?` ${resultado.excluidos} registros anteriores a agosto excluídos.`:""}` });
      setPedidosMedia(null);
      cancelarEdicao();
    } catch (err) {
      setErroMedia(err instanceof Error ? err.message : "Não foi possível preencher.");
    } finally {
      setSenhaMestre("");
      setPreenchendo(false);
    }
  };

  const seta = "size-11 shrink-0 rounded-xl border flex items-center justify-center disabled:opacity-30 hover:bg-secondary";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 sm:p-4">
      <section role="dialog" aria-modal="true" aria-label="Dias sem registro" inert={!!pedidosMedia}
        className="flex h-dvh w-full max-w-3xl flex-col overflow-y-auto overscroll-contain bg-card pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] sm:h-[92dvh] sm:rounded-2xl">
        <header className="shrink-0 space-y-3 border-b px-3 py-3 sm:px-6">
          <div className="flex items-center justify-between gap-1">
            <h2 className="flex items-center gap-2 text-lg font-bold sm:text-xl">
              <CalendarIcon className="size-5 text-primary" /> Dias sem registro
            </h2>
            <button className="grid size-11 place-items-center" aria-label="Fechar" disabled={ocupado} onClick={onClose}><X size={21} /></button>
          </div>
          <div className="flex items-center gap-2">
            <button className={seta} aria-label="Mês anterior" disabled={ocupado || !indiceMes}
              onClick={() => mudarMes(meses[indiceMes - 1])}><ChevronLeft size={20} /></button>
            <label className="relative flex h-11 min-w-0 flex-1 items-center justify-center gap-1 rounded-xl bg-secondary/60 font-semibold focus-within:ring-2 focus-within:ring-primary">
              {format(parseISO(mes + "-01"), "MMMM yyyy", { locale: ptBR }).replace(/^./, c => c.toUpperCase())}
              <ChevronDown size={16} />
              <select className="absolute inset-0 size-full cursor-pointer opacity-0" aria-label="Mês e ano"
                value={mes} disabled={ocupado} onChange={e => mudarMes(e.target.value)}>
                {meses.map(m => <option key={m} value={m}>{MESES[Number(m.slice(5)) - 1]} {m.slice(0,4)}</option>)}
              </select>
            </label>
            <button className={seta} aria-label="Próximo mês" disabled={ocupado || indiceMes === meses.length - 1}
              onClick={() => mudarMes(meses[indiceMes + 1])}><ChevronRight size={20} /></button>
          </div>
          <div className="flex items-center gap-2">
            <select className="h-11 min-w-0 flex-1 truncate rounded-xl border bg-card px-3 text-base"
              aria-label="Geladeira" disabled={ocupado} value={filtroGeladeira}
              onChange={e => { setFiltroGeladeira(e.target.value); navegar(); }}>
              <option value="todos">Todas as geladeiras</option>
              {geladeiras.map(g => <option key={g.id} value={g.id}>{g.codigo} · {g.descricao}</option>)}
            </select>
            {filtroGeladeira !== "todos" && <button className={seta} disabled={ocupado} aria-label="Limpar filtro"
              onClick={() => { setFiltroGeladeira("todos"); navegar(); }}><X size={18} /></button>}
          </div>
          {dia && <>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <div className="text-sm">
                <b>{diasComFaltantes.length} {diasComFaltantes.length === 1 ? "dia pendente" : "dias pendentes"}</b>
                <p className="text-xs text-muted-foreground">{totalRegistrosFaltantes} {totalRegistrosFaltantes === 1 ? "registro faltante" : "registros faltantes"}</p>
              </div>
              <Button variant="outline" className="h-11 px-2 text-primary" disabled={ocupado} onClick={preencherTodosComMedia}>
                <Sparkles /> Preencher mês
              </Button>
            </div>
            <nav aria-label="Dias pendentes" className="flex items-center gap-1">
              <button className={seta} disabled={ocupado || posicao === 0} aria-label="Dia pendente anterior"
                onClick={() => navegar(diasComFaltantes[posicao - 1].dataISO)}><ChevronLeft size={18} /></button>
              <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto overscroll-x-contain py-1">
                {diasComFaltantes.map(d => {
                  const selecionado = d === dia;
                  return (
                    <button key={d.dataISO} ref={selecionado ? ativo : null} aria-pressed={selecionado}
                      aria-label={format(d.data, "dd/MM/yyyy") + ", pendências: " + d.faltantesNoDia}
                      disabled={ocupado} onClick={() => navegar(d.dataISO)}
                      className={`flex min-w-12 flex-1 flex-col items-center rounded-xl border py-1.5 focus-visible:outline-offset-[-3px] ${selecionado ? "border-primary bg-primary text-primary-foreground" : "hover:bg-secondary"}`}>
                      <span className="text-xs capitalize">{format(d.data, "EEEE", { locale: ptBR }).slice(0, 3)}</span>
                      <strong className="text-lg">{format(d.data, "dd")}</strong>
                    </button>
                  );
                })}
              </div>
              <button className={seta} disabled={ocupado || posicao === diasComFaltantes.length - 1} aria-label="Próximo dia pendente"
                onClick={() => navegar(diasComFaltantes[posicao + 1].dataISO)}><ChevronRight size={18} /></button>
            </nav>
          </>}
        </header>
          {EXIBIR_REGULARIZACAO_AGOSTO && (
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-2">
              <p className="text-sm font-semibold">Regularizar histórico desde 01/08/2026</p>
              <p className="text-xs text-muted-foreground">{pedidosPeriodo.length} faltantes de todas as geladeiras ligadas, desde o primeiro registro de cada uma. Somente dias encerrados. Registros anteriores a agosto serão excluídos após o preenchimento.</p>
              <Button type="button" disabled={preenchendo||!!savingId} onClick={()=>solicitarMedia(pedidosPeriodo,true)} className="w-full min-h-11 gap-2"><Sparkles className="size-4"/>Preencher período e manter desde agosto</Button>
            </div>
          )}
        {!dia ? (
          <p role="status" className="p-8 text-center text-muted-foreground">
            {dadosMes.some(d => d.totalNoDia) ? "Nenhuma pendência neste mês." : "Sem histórico para esta seleção."}
          </p>
        ) : (
          <div key={dia.dataISO + filtroGeladeira} className="min-h-48 flex-1 overflow-y-auto px-3 sm:px-6">
            <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b bg-card py-3">
              <div aria-live="polite">
                <h3 className="font-semibold capitalize">{format(dia.data, "EEEE, dd/MM", { locale: ptBR })}</h3>
                <p className="text-sm text-muted-foreground">{dia.faltantesNoDia} de {dia.totalNoDia} sem registro</p>
              </div>
              <Button className="h-11 px-3" disabled={ocupado} onClick={() => preencherDiaComMedia(dia)}>
                <Sparkles /> Preencher dia
              </Button>
            </div>
            <ul className="divide-y">
              {dia.porGeladeira.map(({ geladeira: g, idRow, temperatura, sugestao }) => {
                const editando = editandoDia?.gid === g.id && editandoDia.dataISO === dia.dataISO;
                const estimada = indice.get(g.id + ":" + dia.dataISO)?.quantidadeReal === 0;
                return (
                  <li key={idRow} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0 flex-auto basis-24 [overflow-wrap:anywhere]">
                      <div className="font-semibold">{g.codigo} <span className="text-sm font-normal text-muted-foreground">{g.local}</span></div>
                      {temperatura === null ? <span className="text-xs font-medium text-destructive">Sem registro</span>
                        : <span className="text-xs text-muted-foreground">{estimada ? "Estimativa" : "Registrado"}</span>}
                    </div>
                    {temperatura !== null ? (
                      <strong>{temperatura.toFixed(1).replace(".", ",")} °C</strong>
                    ) : editando ? (
                      <div className="flex w-full items-center gap-2 sm:w-auto">
                        <input type="number" step="0.1" value={editValor} onChange={e => setEditValor(e.target.value)}
                          className="h-11 min-w-0 flex-1 rounded-lg border bg-background px-2 text-base"
                          aria-label={"Temperatura de " + g.codigo} placeholder="Temp. °C" autoFocus disabled={ocupado} />
                        {sugestao !== null && <Button className="size-11" variant="secondary" disabled={ocupado}
                          aria-label="Usar média" onClick={() => salvarEdicao(g.id, dia.dataISO, true)}><Sparkles /></Button>}
                        <Button className="size-11" disabled={ocupado} aria-label="Salvar temperatura"
                          onClick={() => salvarEdicao(g.id, dia.dataISO)}><Check /></Button>
                        <Button className="size-11" variant="outline" disabled={ocupado} aria-label="Cancelar edição"
                          onClick={cancelarEdicao}><X /></Button>
                      </div>
                    ) : (
                      <div className="ml-auto flex items-center gap-1.5">
                        {sugestao !== null && <Button variant="secondary" className="h-11 gap-1 px-2 tabular-nums" disabled={ocupado}
                          aria-label={`Usar média de ${sugestao.toFixed(1)} °C para ${g.codigo}`}
                          onClick={() => solicitarMedia([{ geladeiraId: g.id, dia: dia.dataISO }])}>
                          <Sparkles /> {sugestao.toFixed(1).replace(".", ",")} °C
                        </Button>}
                        <Button variant="outline" className="h-11 gap-1 px-2" disabled={ocupado}
                          aria-label={"Digitar temperatura de " + g.codigo} onClick={() => iniciarEdicao(g.id, dia.dataISO)}>
                          <Edit3 /> Digitar
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>
      {pedidosMedia && (
        <div className="absolute inset-0 bg-black/60 flex items-center justify-center p-4 z-[60]">
          <form className="max-h-full overflow-y-auto bg-card border rounded-xl p-5 w-full max-w-sm space-y-4" role="dialog" aria-modal="true" aria-label="Autorizar estimativas" onSubmit={e => { e.preventDefault(); void confirmarMedia(); }}>
            <h2 className="text-lg font-semibold">Autorizar preenchimento pela média</h2>
            <p className="text-sm text-muted-foreground">{pedidosMedia.length} registro(s) serão estimados com base em medições reais mais próximas. Não substituem medições reais.</p>
            {regularizarAgosto&&<label className="flex gap-2 text-sm text-destructive items-start"><input type="checkbox" checked={confirmarExclusao} onChange={e=>setConfirmarExclusao(e.target.checked)} disabled={preenchendo} className="size-4 mt-1 shrink-0"/> Confirmo a exclusão definitiva de todos os registros anteriores a 01/08/2026. Exporte o histórico antes de continuar, se necessário.</label>}
            <label className="block text-sm font-medium">Senha mestre
              <input type="password" autoFocus autoComplete="off" value={senhaMestre} onChange={e => setSenhaMestre(e.target.value)} required disabled={preenchendo} className="block w-full mt-2 h-12 rounded-md border bg-background px-3 text-base" />
            </label>
            {erroMedia && <p role="alert" className="text-sm text-destructive">{erroMedia}</p>}
            {preenchendo && <p role="status" className="text-sm">Processando {progresso.quantidade} de {progresso.total} registros…</p>}
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="outline" disabled={preenchendo} onClick={cancelarMedia}>Cancelar</Button>
              <Button type="submit" disabled={preenchendo || !senhaMestre || (regularizarAgosto&&!confirmarExclusao)}>{preenchendo ? "Salvando…" : "Confirmar"}</Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

