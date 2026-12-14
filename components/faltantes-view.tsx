"use client";

import { useState, useMemo } from "react";
import type { Geladeira, RegistroTemperatura } from "@/lib/types";
import {
  X,
  ChevronLeft,
  ChevronRight,
  Calendar as CalendarIcon,
  Filter,
  Edit3,
  Check,
  Sparkles,
  Thermometer,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  format,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  parseISO,
  getMonth,
  getYear,
  addDays,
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

  const [anoSelecionado, setAnoSelecionado] = useState<number>(ontem.getFullYear());
  const [mesSelecionado, setMesSelecionado] = useState<number>(ontem.getMonth());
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

  const anosDisponiveis = useMemo(() => {
    const anos = new Set<number>();
    if (registros.length === 0) return [hoje.getFullYear()];
    registros.forEach((r) => anos.add(getYear(parseISO(r.dataHora))));
    anos.add(hoje.getFullYear());
    anos.add(ontem.getFullYear());
    return Array.from(anos).sort((a, b) => a - b);
  }, [registros]);

  const getTemperaturaDia = (gid: string, data: Date) => {
    const dados = indice.get(gid + ":" + format(data, "yyyy-MM-dd"));
    return dados ? dados.soma / dados.total : null;
  };
  const getSugestaoMedia = (gid: string, data: Date) => mediaVizinha(indice, gid, format(data, "yyyy-MM-dd"),diasReais);

  const dadosMes = useMemo(() => {
    if (geladeiras.length === 0) return [];
    const inicio = startOfMonth(new Date(anoSelecionado, mesSelecionado, 1));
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
  }, [geladeiras, registros, anoSelecionado, mesSelecionado, filtroGeladeira, historicoDesde]);

  const totalRegistrosFaltantes = useMemo(() => {
    return dadosMes.reduce((acc, dia) => acc + dia.faltantesNoDia, 0);
  }, [dadosMes]);

  const totalDiasComFaltantes = useMemo(() => {
    return dadosMes.filter((d) => d.faltantesNoDia > 0).length;
  }, [dadosMes]);

  const diasComFaltantes = useMemo(() => {
    return dadosMes.filter((d) => d.faltantesNoDia > 0);
  }, [dadosMes]);

  const handleAnoAnterior = () => {
    const idx = anosDisponiveis.indexOf(anoSelecionado);
    if (idx > 0) {
      setAnoSelecionado(anosDisponiveis[idx - 1]);
    }
  };

  const handleAnoProximo = () => {
    const idx = anosDisponiveis.indexOf(anoSelecionado);
    if (idx < anosDisponiveis.length - 1) {
      setAnoSelecionado(anosDisponiveis[idx + 1]);
    }
  };

  const handleMesAnterior = () => {
    if (mesSelecionado === 0) {
      if (anosDisponiveis.includes(anoSelecionado - 1)) {
        setMesSelecionado(11);
        setAnoSelecionado(anoSelecionado - 1);
      }
    } else {
      setMesSelecionado(mesSelecionado - 1);
    }
  };

  const handleMesProximo = () => {
    if (mesSelecionado === 11) {
      if (anosDisponiveis.includes(anoSelecionado + 1)) {
        setMesSelecionado(0);
        setAnoSelecionado(anoSelecionado + 1);
      }
    } else {
      setMesSelecionado(mesSelecionado + 1);
    }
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

  const showGeladeiraCol = filtroGeladeira === "todos" && geladeiras.length > 1;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-2 sm:p-4 z-50">
      <Card className="w-full max-w-6xl max-h-[95vh] overflow-hidden flex flex-col">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-xl font-bold flex items-center gap-2 flex-wrap">
            <CalendarIcon className="w-5 h-5 text-primary" />
            Dias sem Registro
            {totalDiasComFaltantes > 0 && (
              <div className="flex items-center gap-2 flex-wrap">
                <Badge variant="destructive">{totalDiasComFaltantes} dias</Badge>
                <Badge variant="warning" className="bg-yellow-500 text-white">
                  {totalRegistrosFaltantes} registros
                </Badge>
              </div>
            )}
          </CardTitle>
          <Button variant="ghost" size="icon" disabled={preenchendo} onClick={onClose}>
            <X className="w-5 h-5" />
          </Button>
        </CardHeader>
        <CardContent className="flex-1 overflow-y-auto space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="icon" onClick={handleAnoAnterior}
                disabled={anosDisponiveis.indexOf(anoSelecionado) <= 0}>
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <h2 className="text-lg font-bold min-w-[70px] text-center">{anoSelecionado}</h2>
              <Button variant="ghost" size="icon" onClick={handleAnoProximo}
                disabled={anosDisponiveis.indexOf(anoSelecionado) >= anosDisponiveis.length - 1}>
                <ChevronRight className="w-4 h-4" />
              </Button>
              <div className="mx-2 h-6 w-px bg-border" />
              <Button variant="ghost" size="icon" onClick={handleMesAnterior}>
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <h2 className="text-lg font-semibold min-w-[110px] text-center">
                {MESES[mesSelecionado]}
              </h2>
              <Button variant="ghost" size="icon" onClick={handleMesProximo}>
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-[220px]">
                <Select value={filtroGeladeira} onValueChange={setFiltroGeladeira}>
                  <SelectTrigger>
                    <SelectValue placeholder="Todas as geladeiras" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todas as geladeiras</SelectItem>
                    {geladeiras.map((g) => (
                      <SelectItem key={g.id} value={g.id}>{g.codigo} - {g.descricao}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button
                variant="ghost"
                onClick={() => { setFiltroGeladeira("todos"); }}
              >
                <Filter className="w-4 h-4 mr-1" /> Limpar
              </Button>
              {totalRegistrosFaltantes > 0 && (
                <Button disabled={preenchendo || !!savingId} onClick={preencherTodosComMedia} className="flex items-center gap-1">
                  <Sparkles className="w-4 h-4" /> Preencher mês
                </Button>
              )}
            </div>
          </div>

          {EXIBIR_REGULARIZACAO_AGOSTO && (
            <div className="rounded-xl border border-primary/30 bg-primary/5 p-3 space-y-2">
              <p className="text-sm font-semibold">Regularizar histórico desde 01/08/2026</p>
              <p className="text-xs text-muted-foreground">{pedidosPeriodo.length} faltantes de todas as geladeiras ligadas, desde o primeiro registro de cada uma. Somente dias encerrados. Registros anteriores a agosto serão excluídos após o preenchimento.</p>
              <Button type="button" disabled={preenchendo||!!savingId} onClick={()=>solicitarMedia(pedidosPeriodo,true)} className="w-full min-h-11 gap-2"><Sparkles className="size-4"/>Preencher período e manter desde agosto</Button>
            </div>
          )}
          {dadosMes.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              Nenhuma geladeira selecionada
            </div>
          ) : diasComFaltantes.length === 0 ? (
            <div className="text-center py-6 bg-secondary/30 rounded-lg text-muted-foreground">
              ✅ Nenhum dia faltante para o período selecionado.
            </div>
          ) : (
            <div className="space-y-4">
              {diasComFaltantes.map((dia) => {
                const isWeekend = dia.data.getDay() === 0 || dia.data.getDay() === 6;
                const isSavingDay = preenchendo;
                return (
                  <Card key={dia.dataISO} className={isWeekend ? "border-yellow-300/50" : ""}>
                    <CardHeader className="py-3 px-4 flex flex-row items-center justify-between space-y-0 bg-secondary/20">
                      <div className="flex items-center gap-3 flex-wrap">
                        <div>
                          <div className="font-bold text-base">
                            {format(dia.data, "dd/MM/yyyy", { locale: ptBR })}
                          </div>
                          <div className="text-xs text-muted-foreground capitalize">
                            {format(dia.data, "EEEE", { locale: ptBR })}
                          </div>
                        </div>
                        <Badge variant="destructive">
                          {dia.faltantesNoDia} de {dia.totalNoDia} faltante{dia.faltantesNoDia > 1 ? "s" : ""}
                        </Badge>
                      </div>
                      <Button
                        size="sm"
                        onClick={() => preencherDiaComMedia(dia)}
                        disabled={isSavingDay || !!savingId}
                        className="flex items-center gap-1"
                      >
                        <Sparkles className="w-4 h-4" />
                        Preencher dia
                      </Button>
                    </CardHeader>
                    <CardContent className="p-0">
                      <div className="border rounded-lg overflow-hidden m-3">
                        <table className="w-full text-sm">
                          <thead className="bg-secondary/50">
                            <tr>
                              {showGeladeiraCol && (
                                <th className="px-3 py-2 text-left font-medium">Geladeira</th>
                              )}
                              <th className="px-3 py-2 text-left font-medium">Status</th>
                              <th className="px-3 py-2 text-right font-medium">Ação</th>
                            </tr>
                          </thead>
                          <tbody>
                            {dia.porGeladeira.map((p) => {
                              const isEditing = editandoDia?.gid === p.geladeira.id &&
                                editandoDia?.dataISO === dia.dataISO;
                              const isSaving = preenchendo || savingId === p.idRow;
                              return (
                                <tr key={p.idRow} className={isSaving ? "opacity-50" : ""}>
                                  {showGeladeiraCol && (
                                    <td className="px-3 py-2 border-t">
                                      <div className="font-semibold">{p.geladeira.codigo}</div>
                                      <div className="text-[11px] text-muted-foreground">{p.geladeira.local}</div>
                                    </td>
                                  )}
                                  <td className="px-3 py-2 border-t">
                                    {p.temperatura !== null ? (
                                      <Badge variant="default">
                                        <Thermometer className="w-3 h-3 mr-1" />
                                        {p.temperatura.toFixed(1)}°C{indice.get(p.geladeira.id + ":" + dia.dataISO)?.quantidadeReal === 0 ? " · Estimativa" : ""}
                                      </Badge>
                                    ) : (
                                      <Badge variant="destructive">Sem registro</Badge>
                                    )}
                                  </td>
                                  <td className="px-3 py-2 border-t text-right">
                                    {p.temperatura !== null ? (
                                      <span className="text-xs text-muted-foreground">Concluído</span>
                                    ) : isEditing ? (
                                      <div className="flex items-center justify-end gap-1 flex-wrap">
                                        <input
                                          type="number"
                                          step="0.1"
                                          value={editValor}
                                          onChange={(e) => setEditValor(e.target.value)}
                                          className="w-20 px-2 py-1 bg-background border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary"
                                          placeholder="Temp"
                                          autoFocus
                                          disabled={isSaving}
                                        />
                                        <Button
                                          size="sm"
                                          variant="secondary"
                                          disabled={isSaving}
                                          onClick={() => salvarEdicao(p.geladeira.id, dia.dataISO, true)}
                                          title="Usar média das medições mais próximas"
                                        >
                                          <Sparkles className="w-3 h-3" />
                                        </Button>
                                        <Button
                                          size="sm"
                                          disabled={isSaving}
                                          onClick={() => salvarEdicao(p.geladeira.id, dia.dataISO, false)}
                                        >
                                          <Check className="w-3 h-3" />
                                        </Button>
                                        <Button
                                          size="sm"
                                          variant="ghost"
                                          disabled={isSaving}
                                          onClick={cancelarEdicao}
                                        >
                                          <X className="w-3 h-3" />
                                        </Button>
                                      </div>
                                    ) : (
                                      <div className="flex items-center justify-end gap-1">
                                        {p.sugestao !== null && (
                                          <Button
                                            size="sm"
                                            variant="secondary"
                                            disabled={isSaving}
                                            onClick={() => solicitarMedia([{ geladeiraId: p.geladeira.id, dia: dia.dataISO }])}
                                            title={`Média sugerida: ${p.sugestao.toFixed(1)}°C`}
                                          >
                                            <Sparkles className="w-3 h-3 mr-1" />
                                            {p.sugestao.toFixed(1)}°C
                                          </Button>
                                        )}
                                        <Button
                                          size="sm"
                                          variant="secondary"
                                          disabled={isSaving}
                                          onClick={() => iniciarEdicao(p.geladeira.id, dia.dataISO)}
                                        >
                                          <Edit3 className="w-3 h-3 mr-1" /> Digitar
                                        </Button>
                                      </div>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
      {pedidosMedia && (
        <div className="absolute inset-0 bg-black/60 flex items-center justify-center p-4 z-[60]">
          <form className="bg-card border rounded-xl p-5 w-full max-w-sm space-y-4" role="dialog" aria-modal="true" aria-label="Autorizar estimativas" onSubmit={e => { e.preventDefault(); void confirmarMedia(); }}>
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
