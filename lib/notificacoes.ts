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

// Derivadas dos registros persistidos: não exigem integração externa nem um cron.
export function gerarNotificacoes(
  geladeiras: Geladeira[],
  registros: RegistroTemperatura[],
  agora = new Date(),
): NotificacaoInterna[] {
  const { dia, hora } = diaHora(agora);
  const porGeladeira = new Map<string, RegistroTemperatura[]>();
  for (const registro of registros) {
    const tempo = Date.parse(registro.dataHora);
    if (registro.origem === "estimativa" || !Number.isFinite(tempo) || tempo > agora.getTime() || !Number.isFinite(registro.temperatura)) continue;
    const lista = porGeladeira.get(registro.geladeiraId) ?? [];
    lista.push(registro);
    porGeladeira.set(registro.geladeiraId, lista);
  }
  const notificacoes: NotificacaoInterna[] = [];
  const emOperacao = geladeiras.filter(g => g.estado !== "desligada" && g.estado !== "arquivada");
  const desligadas = geladeiras.filter(g => g.estado === "desligada");
  for (const g of desligadas) {
    notificacoes.push({
      id: `desligada:${g.id}:${g.estadoDesde ?? g.criadoEm}`,
      tipo: "critica",
      titulo: `Equipamento desligado · ${g.codigo} — ${g.descricao}`,
      mensagem: `${g.local}: marcado como desligado. Medição suspensa até a reativação.`,
      dataHora: g.estadoDesde ?? g.criadoEm,
      geladeiraId: g.id,
    });
  }
  let medidasAte9 = 0;
  let criticasAte9 = 0;
  for (const geladeira of emOperacao) {
    const lista = (porGeladeira.get(geladeira.id) ?? []).sort((a, b) =>
      Date.parse(a.dataHora) - Date.parse(b.dataHora) || a.id.localeCompare(b.id),
    );
    const ate9 = lista.filter(r => {
      const data = diaHora(new Date(r.dataHora));
      return data.dia === dia && data.hora < "09:00";
    });
    if (ate9.length) medidasAte9++;
    let criticaAte9 = false;
    for (let i = 1; i < lista.length; i++) {
      const anterior = lista[i - 1];
      const atual = lista[i];
      const diferenca = atual.temperatura - anterior.temperatura;
      if (Math.abs(diferenca) + 1e-9 < VARIACAO_CRITICA) continue;
      const data = diaHora(new Date(atual.dataHora));
      if (data.dia === dia && data.hora < "09:00") criticaAte9 = true;
      // Preserva todas as ocorrências do dia e a última variação crítica ainda atual.
      if (data.dia !== dia && i !== lista.length - 1) continue;
      notificacoes.push({
        id: `variacao:${anterior.id}:${atual.id}:${anterior.temperatura}:${atual.temperatura}`,
        tipo: "critica",
        titulo: `Variação grave · ${geladeira.codigo} — ${geladeira.descricao}`,
        mensagem: `${geladeira.local}: ${formatar(anterior.temperatura)} °C → ${formatar(atual.temperatura)} °C (${diferenca > 0 ? "+" : ""}${formatar(diferenca)} °C). Verifique o equipamento.`,
        dataHora: atual.dataHora,
        geladeiraId: geladeira.id,
      });
    }
    if (criticaAte9) criticasAte9++;
  }
  if (hora >= "09:00") {
    notificacoes.push({
      id: `resumo:${dia}`,
      tipo: "resumo",
      titulo: "Resumo diário · 9h",
      mensagem: `${medidasAte9} de ${emOperacao.length} equipamentos medidos antes das 9h; ${emOperacao.length - medidasAte9} pendentes; ${criticasAte9} com variação grave no dia até esse horário.${desligadas.length ? ` ${desligadas.length} desligado(s) atualmente.` : ""}`,
      dataHora: `${dia}T12:00:00.000Z`,
    });
  }
  return notificacoes.sort((a, b) =>
    Number(b.tipo === "critica") - Number(a.tipo === "critica") ||
    Date.parse(b.dataHora) - Date.parse(a.dataHora),
  );
}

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

const INTERVALO_SEM_MEDICAO_PARA_FALHA = 6 * 60 * 60 * 1000; // 6 horas em ms
const DESVIO_TEMPERATURA_CRITICO = 10; // 10°C acima da média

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

export function detectarAnomalias(
  geladeiras: Geladeira[],
  registros: RegistroTemperatura[],
  agoraDate = new Date(),
): Anomalia[] {
  const anomalias: Anomalia[] = [];
  const agora = agoraDate.getTime();

  geladeiras.forEach((geladeira) => {
    if (geladeira.estado === "desligada" || geladeira.estado === "arquivada") return;
    const metricas = calcularMetricas(geladeira.id, registros);
    const registrosGeladeira = registros
      .filter((r) => r.geladeiraId === geladeira.id && r.origem !== "estimativa" && Date.parse(r.dataHora) <= agora)
      .sort(
        (a, b) =>
          new Date(b.dataHora).getTime() - new Date(a.dataHora).getTime(),
      );

    // 1. Verificar temperatura atual
    const ultimaMedicao = registrosGeladeira[0];
    if (ultimaMedicao) {
      const diffMs = agora - new Date(ultimaMedicao.dataHora).getTime();

      // Verificar se está fora da faixa
      if (ultimaMedicao.temperatura > FAIXAS_TEMPERATURA.critico.max) {
        anomalias.push({
          id: `${geladeira.id}-temp-alta-${ultimaMedicao.dataHora}`,
          geladeiraId: geladeira.id,
          tipo: "temperatura_alta",
          severidade: "critical",
          titulo: "Temperatura Elevada",
          descricao: `Temperatura atual de ${ultimaMedicao.temperatura}°C está acima do limite crítico (${FAIXAS_TEMPERATURA.critico.max}°C)`,
          valorAtual: ultimaMedicao.temperatura,
          valorEsperado: FAIXAS_TEMPERATURA.ideal.max,
          dataHora: ultimaMedicao.dataHora,
          resolvida: false,
          sugestao: gerarSugestao("temperatura_alta", geladeira),
        });
      } else if (ultimaMedicao.temperatura > FAIXAS_TEMPERATURA.ideal.max) {
        anomalias.push({
          id: `${geladeira.id}-temp-aceitavel-${ultimaMedicao.dataHora}`,
          geladeiraId: geladeira.id,
          tipo: "temperatura_alta",
          severidade: "warning",
          titulo: "Temperatura Acima do Ideal",
          descricao: `Temperatura de ${ultimaMedicao.temperatura}°C está acima da faixa ideal (${FAIXAS_TEMPERATURA.ideal.min}°C a ${FAIXAS_TEMPERATURA.ideal.max}°C)`,
          valorAtual: ultimaMedicao.temperatura,
          valorEsperado: FAIXAS_TEMPERATURA.ideal.max,
          dataHora: ultimaMedicao.dataHora,
          resolvida: false,
          sugestao: gerarSugestao("temperatura_alta", geladeira),
        });
      }

      // Verificar temperatura muito baixa
      if (ultimaMedicao.temperatura < FAIXAS_TEMPERATURA.critico.min) {
        anomalias.push({
          id: `${geladeira.id}-temp-baixa-${ultimaMedicao.dataHora}`,
          geladeiraId: geladeira.id,
          tipo: "temperatura_baixa",
          severidade: "critical",
          titulo: "Temperatura Muito Baixa",
          descricao: `Temperatura de ${ultimaMedicao.temperatura}°C está abaixo do limite crítico`,
          valorAtual: ultimaMedicao.temperatura,
          valorEsperado: FAIXAS_TEMPERATURA.ideal.min,
          dataHora: ultimaMedicao.dataHora,
          resolvida: false,
          sugestao: gerarSugestao("temperatura_baixa", geladeira),
        });
      }

      // Verificar desvio significativo da média
      if (metricas && metricas.mediaTemperatura !== undefined) {
        const diff = ultimaMedicao.temperatura - metricas.mediaTemperatura;
        if (diff > DESVIO_TEMPERATURA_CRITICO) {
          anomalias.push({
            id: `${geladeira.id}-desvio-critico-${ultimaMedicao.dataHora}`,
            geladeiraId: geladeira.id,
            tipo: "consumo_anormal",
            severidade: "critical",
            titulo: "Desvio de Temperatura Crítico",
            descricao: `Temperatura atual está ${diff.toFixed(1)}°C acima da média histórica (${metricas.mediaTemperatura}°C)`,
            valorAtual: ultimaMedicao.temperatura,
            valorEsperado: metricas.mediaTemperatura,
            dataHora: ultimaMedicao.dataHora,
            resolvida: false,
            sugestao: gerarSugestao("consumo_anormal", geladeira),
          });
        }
      }

      // 2. Verificar falha de comunicação (sem medição há mais de 6 horas)
      if (diffMs > INTERVALO_SEM_MEDICAO_PARA_FALHA) {
        anomalias.push({
          id: `${geladeira.id}-falha-com-${ultimaMedicao.id}`,
          geladeiraId: geladeira.id,
          tipo: "falha_comunicacao",
          severidade: "warning",
          titulo: "Medição atrasada",
          descricao: `Nenhuma medição recebida há mais de 6 horas. Última medição em ${new Date(ultimaMedicao.dataHora).toLocaleString("pt-BR")}`,
          dataHora: new Date(Date.parse(ultimaMedicao.dataHora) + INTERVALO_SEM_MEDICAO_PARA_FALHA).toISOString(),
          resolvida: false,
          sugestao: gerarSugestao("falha_comunicacao", geladeira),
        });
      }
    } else {
      // Sem nenhum registro - anomalia crítica
      anomalias.push({
        id: `${geladeira.id}-sem-medicao-${geladeira.estadoDesde ?? geladeira.criadoEm}`,
        geladeiraId: geladeira.id,
        tipo: "falha_comunicacao",
        severidade: "critical",
        titulo: "Sem Registros",
        descricao: `Nenhum registro encontrado para ${geladeira.descricao}`,
        dataHora: new Date(agora).toISOString(),
        resolvida: false,
        sugestao: gerarSugestao("falha_comunicacao", geladeira),
      });
    }

    // 3. Verificar manutenção vencida (simulado - em produção viria do banco)
    // Aqui você adicionaria lógica para verificar data de última manutenção
  });

  return anomalias;
}


export function gerarCentralNotificacoes(geladeiras: Geladeira[], registros: RegistroTemperatura[], agora = new Date()): NotificacaoInterna[] {
  const alertas = detectarAnomalias(geladeiras, registros, agora).map(a => {
    const g = geladeiras.find(g => g.id === a.geladeiraId)!;
    return {
      id: `alerta:${a.id}`,
      tipo: a.severidade === "critical" ? "critica" as const : "aviso" as const,
      titulo: `${a.titulo} · ${g.codigo} — ${g.descricao}`,
      mensagem: `${g.local}: ${a.descricao}`,
      dataHora: a.dataHora,
      geladeiraId: a.geladeiraId,
    };
  });
  const prioridade = { critica: 0, aviso: 1, resumo: 2 };
  return [...gerarNotificacoes(geladeiras, registros, agora), ...alertas].sort((a,b) =>
    prioridade[a.tipo] - prioridade[b.tipo] || Date.parse(b.dataHora) - Date.parse(a.dataHora));
}
