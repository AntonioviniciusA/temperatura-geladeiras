import type { Geladeira, RegistroTemperatura, Anomalia, TipoAnomalia, MetricaGeladeira } from "./types";

export const VARIACAO_CRITICA = 5;
export const FUSO_BPV = "America/Sao_Paulo";

export interface NotificacaoInterna {
  id: string;
  tipo: "critica" | "aviso" | "resumo";
  titulo: string;
  mensagem: string;
  dataHora: string;
  geladeiraId?: string;
}

const calendario = new Intl.DateTimeFormat("en-CA", {
  timeZone: FUSO_BPV, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function diaHora(data: Date) {
  const parts = Object.fromEntries(calendario.formatToParts(data).map(p => [p.type, p.value]));
  return { dia: `${parts.year}-${parts.month}-${parts.day}`, hora: `${parts.hour}:${parts.minute}` };
}

const formatar = (valor: number) => valor.toLocaleString("pt-BR", {
  maximumFractionDigits: 2,
});

// Ocultação por ID preserva os registros e permite novos alertas do mesmo equipamento.
export function separarNotificacoes(
  notificacoes: NotificacaoInterna[],
  lidas: readonly string[],
  apagadas: readonly string[],
) {
  const idsLidas = new Set(lidas);
  const idsApagadas = new Set(apagadas);
  const visiveis = notificacoes.filter(n => !idsApagadas.has(n.id));
  return {
    visiveis,
    naoLidas: visiveis.filter(n => !idsLidas.has(n.id)),
    lidasVisiveis: visiveis.filter(n => idsLidas.has(n.id)),
  };
}

export function apagarNotificacoesLidas(
  ids: readonly string[],
  lidas: readonly string[],
  apagadas: readonly string[],
): string[] {
  const idsLidas = new Set(lidas);
  return [...new Set([...apagadas, ...ids.filter(id => idsLidas.has(id))])];
}

// Constantes para detecção de anomalias
const FAIXAS_TEMPERATURA = {
  ideal: { min: -25, max: -15 },
  aceitavel: { min: -30, max: -10 },
  critico: { min: -35, max: 0 },
};

export function gerarSugestao(tipo: TipoAnomalia, geladeira: Geladeira): string {
  switch (tipo) {
    case "temperatura_alta":
      return `Verificar se a porta da ${geladeira.descricao} está bem fechada. Verificar o compressor e as juntas de vedação.`;
    case "temperatura_baixa":
      return `Ajustar o termostato da ${geladeira.descricao}. Verificar se não há objetos bloqueando a circulação de ar.`;
    case "falha_comunicacao":
      return `Verificar a conexão de energia e sinal do dispositivo em ${geladeira.local}. Reiniciar o equipamento se necessário.`;
    case "consumo_anormal":
      return `Inspecionar o compressor e as luzes internas da ${geladeira.descricao}. Verificar histórico de medições para identificar padrões.`;
    case "porta_aberta":
      return `Verificar se há objetos impedindo o fechamento completo da porta em ${geladeira.local}.`;
    case "manutencao_vencida":
      return `Agendar manutenção preventiva para a ${geladeira.descricao} em ${geladeira.local}.`;
    default:
      return "Contate o suporte técnico para avaliação.";
  }
}

export function calcularMetricas(
  geladeiraId: string,
  registros: RegistroTemperatura[],
): MetricaGeladeira | null {
  const registrosGeladeira = registros
    .filter((r) => r.geladeiraId === geladeiraId && r.origem !== "estimativa")
    .sort(
      (a, b) =>
        new Date(b.dataHora).getTime() - new Date(a.dataHora).getTime(),
    );

  if (registrosGeladeira.length === 0) {
    return null;
  }

  const temperaturas = registrosGeladeira.map((r) => r.temperatura);
  const soma = temperaturas.reduce((acc, t) => acc + t, 0);
  const media = soma / temperaturas.length;
  const minima = temperaturas.reduce((a, b) => Math.min(a, b), Infinity);
  const maxima = temperaturas.reduce((a, b) => Math.max(a, b), -Infinity);

  // Calcular taxa de conformidade (% dentro da faixa ideal)
  const dentroFaixa = temperaturas.filter(
    (t) => t >= FAIXAS_TEMPERATURA.ideal.min && t <= FAIXAS_TEMPERATURA.ideal.max,
  ).length;
  const taxaConformidade = (dentroFaixa / temperaturas.length) * 100;

  // Calcular dias ativo baseado no primeiro registro
  const primeiroRegistro = registrosGeladeira[registrosGeladeira.length - 1];
  const diasAtivo = Math.ceil(
    (Date.now() - new Date(primeiroRegistro.dataHora).getTime()) /
      (1000 * 60 * 60 * 24),
  );

  return {
    mediaTemperatura: Math.round(media * 10) / 10,
    minimaTemperatura: minima,
    maximaTemperatura: maxima,
    totalRegistros: registrosGeladeira.length,
    diasAtivo,
    taxaConformidade: Math.round(taxaConformidade * 10) / 10,
  };
}

const HORA = 3_600_000;
const JANELA_COMPARACAO = 36 * HORA;

function leiturasValidas(registros: RegistroTemperatura[], agora: Date) {
  const grupos = new Map<string, RegistroTemperatura[]>();
  for (const r of registros) {
    if (r.origem === "estimativa" || !Number.isFinite(r.temperatura) ||
        !(Date.parse(r.dataHora) <= agora.getTime())) continue;
    const lista = grupos.get(r.geladeiraId) ?? [];
    lista.push(r);
    grupos.set(r.geladeiraId, lista);
  }
  return grupos;
}

function emOperacao(g: Geladeira) {
  return g.estado !== "desligada" && g.estado !== "arquivada";
}

function desdeAtivacao(g: Geladeira, r: RegistroTemperatura) {
  return !g.estadoDesde || Date.parse(r.dataHora) >= Date.parse(g.estadoDesde);
}

export function pendenciasDiarias(geladeiras: Geladeira[], registros: RegistroTemperatura[], agora: Date) {
  const dia = diaHora(agora).dia;
  const grupos = leiturasValidas(registros, agora);
  return geladeiras.filter(g => emOperacao(g) && !grupos.get(g.id)?.some(r =>
    desdeAtivacao(g, r) && diaHora(new Date(r.dataHora)).dia === dia));
}

// Uma amostra por dia anterior evita que várias conferências distorçam a referência.
function referencia(lista: RegistroTemperatura[], atual: RegistroTemperatura) {
  const dias = new Set([diaHora(new Date(atual.dataHora)).dia]);
  const valores: number[] = [];
  for (const r of lista) {
    if (Date.parse(atual.dataHora) - Date.parse(r.dataHora) > 14 * 24 * HORA) break;
    const dia = diaHora(new Date(r.dataHora)).dia;
    if (dias.has(dia)) continue;
    dias.add(dia);
    valores.push(r.temperatura);
    if (valores.length === 7) break;
  }
  if (valores.length < 3) return null;
  valores.sort((a, b) => a - b);
  const m = Math.floor(valores.length / 2);
  return valores.length % 2 ? valores[m] : (valores[m - 1] + valores[m]) / 2;
}

export function detectarAnomalias(geladeiras: Geladeira[], registros: RegistroTemperatura[], agora = new Date()): Anomalia[] {
  const grupos = leiturasValidas(registros, agora);
  const resultado: Anomalia[] = [];
  for (const g of geladeiras.filter(emOperacao)) {
    const lista = (grupos.get(g.id) ?? []).filter(r => desdeAtivacao(g, r))
      .sort((a,b) => Date.parse(b.dataHora) - Date.parse(a.dataHora) || b.id.localeCompare(a.id));
    const [atual, anterior] = lista;
    if (!atual) continue;
    const t = atual.temperatura;
    const { limiteMin: min, limiteMax: max } = g;
    const faixa = min != null && max != null && min < max;
    const fora = faixa && (t < min || t > max);
    const intervalo = anterior ? Date.parse(atual.dataHora) - Date.parse(anterior.dataHora) : Infinity;
    const comparar = intervalo > 0 && intervalo <= JANELA_COMPARACAO;
    const habitual = referencia(lista, atual);
    const base = habitual ?? (comparar ? anterior.temperatura : null);
    const desvio = base === null ? 0 : t - base;
    const salto = comparar ? t - anterior.temperatura : 0;
    const voltou = faixa && !fora && anterior && (anterior.temperatura < min || anterior.temperatura > max);
    const recente = agora.getTime() - Date.parse(atual.dataHora) <= JANELA_COMPARACAO;
    if (!fora && (!recente || voltou || Math.abs(desvio) < VARIACAO_CRITICA)) continue;

    const alta = fora ? t > max : desvio > 0;
    const tipo = alta ? "temperatura_alta" : "temperatura_baixa";
    const limite = alta ? max : min;
    const critico = fora || Math.abs(desvio) >= 2 * VARIACAO_CRITICA;
    const quando = new Date(atual.dataHora).toLocaleString("pt-BR", {
      timeZone: FUSO_BPV, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
    });
    let detalhe = "Última leitura em " + quando + " · " + formatar(t) + " °C.";
    if (faixa) detalhe += " Faixa de " + formatar(min) + " a " + formatar(max) + " °C.";
    if (comparar && Math.abs(salto) >= VARIACAO_CRITICA) {
      detalhe += " " + (salto > 0 ? "Subiu" : "Caiu") + " " + formatar(Math.abs(salto)) +
        " °C desde a leitura anterior (" + formatar(anterior.temperatura) + " °C).";
    } else if (habitual !== null) detalhe += " Mediana anterior de " + formatar(habitual) + " °C.";
    resultado.push({
      id: [g.id, atual.id, t, tipo, fora ? limite : "variacao", critico].join(":"),
      geladeiraId: g.id, tipo, severidade: critico ? "critical" : "warning",
      titulo: fora ? (alta ? "Acima do máximo" : "Abaixo do mínimo")
        : (alta ? "Alta incomum" : "Queda incomum"),
      descricao: detalhe + " Confira a temperatura novamente.",
      valorAtual: t, valorEsperado: (fora ? limite : base) ?? undefined,
      dataHora: atual.dataHora, resolvida: false,
    });
  }
  return resultado;
}

export function gerarNotificacoes(geladeiras: Geladeira[], registros: RegistroTemperatura[], agora = new Date(), horario = "09:00"): NotificacaoInterna[] {
  const { dia, hora } = diaHora(agora);
  const itens: NotificacaoInterna[] = [];
  const mapa = new Map(geladeiras.map(g => [g.id, g]));
  for (const a of detectarAnomalias(geladeiras, registros, agora)) {
    const g = mapa.get(a.geladeiraId)!;
    itens.push({
      id: "alerta:" + a.id, tipo: a.severidade === "critical" ? "critica" : "aviso",
      titulo: a.titulo + " · " + g.codigo + " — " + g.descricao,
      mensagem: g.local + ": " + a.descricao, dataHora: a.dataHora, geladeiraId: g.id,
    });
  }
  if (hora >= horario) {
    const pendentes = pendenciasDiarias(geladeiras, registros, agora);
    if (pendentes.length) itens.push({
      id: "resumo:" + dia, tipo: "resumo", titulo: "Medições pendentes de hoje",
      mensagem: pendentes.length + " de " + geladeiras.filter(emOperacao).length + " equipamentos ainda precisam de medição.",
      dataHora: new Date(dia + "T" + horario + ":00-03:00").toISOString(),
    });
  }
  const prioridade = { critica: 0, aviso: 1, resumo: 2 };
  return itens.sort((a,b) => prioridade[a.tipo] - prioridade[b.tipo] || Date.parse(b.dataHora) - Date.parse(a.dataHora));
}

export const gerarCentralNotificacoes = gerarNotificacoes;
