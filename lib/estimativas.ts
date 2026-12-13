import type { Geladeira, RegistroTemperatura } from "./types";

const calendario = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
});
export function diaBrasilia(data: Date | string): string {
  const parts = Object.fromEntries(calendario.formatToParts(new Date(data)).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
export function dataValida(dia: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return false;
  const data = new Date(dia + "T00:00:00Z");
  return Number.isFinite(data.getTime()) && data.toISOString().slice(0,10) === dia;
}
export function deslocarDia(dia: string, dias: number) {
  const data = new Date(dia + "T12:00:00Z");
  data.setUTCDate(data.getUTCDate() + dias);
  return data.toISOString().slice(0,10);
}
// Brasília permanece em UTC-3 no período de operação do sistema (desde 2026).
export function limitesDia(dia: string) {
  return [dia + "T03:00:00.000Z", deslocarDia(dia, 1) + "T03:00:00.000Z"] as const;
}
export type PedidoEstimativa = { geladeiraId: string; dia: string };
export type ResultadoEstimativas = { preenchidos: number; ignorados: number };
export const LIMITE_LOTE = 150;

export function indexarRegistros(registros: RegistroTemperatura[]) {
  const porDia = new Map<string, { total: number; somaReal: number; quantidadeReal: number; soma: number }>();
  for (const r of registros) {
    if (!Number.isFinite(Date.parse(r.dataHora)) || !Number.isFinite(r.temperatura)) continue;
    const chave = r.geladeiraId + ":" + diaBrasilia(r.dataHora);
    const dados = porDia.get(chave) ?? { total: 0, somaReal: 0, quantidadeReal: 0, soma: 0 };
    dados.total++;
    dados.soma += r.temperatura;
    if (r.origem !== "estimativa") {
      dados.somaReal += r.temperatura;
      dados.quantidadeReal++;
    }
    porDia.set(chave, dados);
  }
  return porDia;
}
export function mediaVizinha(indice: ReturnType<typeof indexarRegistros>, gid: string, dia: string) {
  const valores = [-1, 1].map(n => indice.get(gid + ":" + deslocarDia(dia, n)))
    .filter(v => v && v.quantidadeReal > 0)
    .map(v => v!.somaReal / v!.quantidadeReal);
  return valores.length ? Math.round(valores.reduce((a,b) => a+b,0) / valores.length * 10) / 10 : null;
}
export function calcularEstimativas(pedidos: PedidoEstimativa[], geladeiras: Geladeira[], registros: RegistroTemperatura[], agora = new Date()) {
  const indice = indexarRegistros(registros);
  const equipamentos = new Map(geladeiras.map(g => [g.id,g]));
  const vistos = new Set<string>();
  const hoje = diaBrasilia(agora);
  return pedidos.flatMap(p => {
    const chave = p.geladeiraId + ":" + p.dia;
    if (vistos.has(chave)) return [];
    vistos.add(chave);
    const g = equipamentos.get(p.geladeiraId);
    if (!g || g.estado === "arquivada" || g.estado === "desligada" || !dataValida(p.dia)
      || p.dia >= hoje || p.dia < diaBrasilia(g.criadoEm) || indice.has(chave)) return [];
    const temperatura = mediaVizinha(indice,p.geladeiraId,p.dia);
    return temperatura === null ? [] : [{ ...p, temperatura }];
  });
}
