import type { Geladeira, RegistroTemperatura } from "./types";

export const VARIACAO_CRITICA = 5;
export const FUSO_BPV = "America/Sao_Paulo";

export interface NotificacaoInterna {
  id: string;
  tipo: "critica" | "resumo";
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
    if (!Number.isFinite(tempo) || tempo > agora.getTime() || !Number.isFinite(registro.temperatura)) continue;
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
