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
export const LIMITE_LOTE = 100;
export const INICIO_HISTORICO_AGOSTO = "2026-08-01";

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
export function indexarDiasReais(indice: ReturnType<typeof indexarRegistros>) {
  const mapa = new Map<string, {dia:string; media:number}[]>();
  for (const [chave,v] of indice) {
    if (!v.quantidadeReal) continue;
    const gid=chave.slice(0,-11), dia=chave.slice(-10);
    const dias=mapa.get(gid) ?? [];
    dias.push({dia,media:v.somaReal/v.quantidadeReal});mapa.set(gid,dias);
  }
  for (const dias of mapa.values()) dias.sort((a,b)=>a.dia.localeCompare(b.dia));
  return mapa;
}
export function mediaVizinha(indice: ReturnType<typeof indexarRegistros>, gid: string, dia: string, diasReais = indexarDiasReais(indice)) {
  const dias=diasReais.get(gid) ?? [];
  let esquerda=0,direita=dias.length;
  while(esquerda<direita){const meio=(esquerda+direita)>>1;if(dias[meio].dia<dia)esquerda=meio+1;else direita=meio;}
  const antes=dias[esquerda-1], depois=dias[esquerda]?.dia===dia?dias[esquerda+1]:dias[esquerda];
  const valores=[antes?.media,depois?.media].filter((v):v is number=>v!==undefined);
  return valores.length ? Math.round(valores.reduce((a,b)=>a+b,0)/valores.length*10)/10 : null;
}
export function inicioRegistro(g:Geladeira, diasReais:ReturnType<typeof indexarDiasReais>) {
  const primeira = g.primeiraMedicaoEm ? diaBrasilia(g.primeiraMedicaoEm) : diasReais.get(g.id)?.[0]?.dia;
  if(!primeira) return null;
  return [primeira,diaBrasilia(g.criadoEm)].sort().at(-1)!;
}
export function listarFaltantes(geladeiras:Geladeira[],registros:RegistroTemperatura[],inicio:string,agora=new Date(),corte?:string|null):PedidoEstimativa[] {
  const indice=indexarRegistros(registros), reais=indexarDiasReais(indice), hoje=diaBrasilia(agora);
  const pedidos:PedidoEstimativa[]=[];
  for(const g of geladeiras){
    if(g.estado==="arquivada"||g.estado==="desligada")continue;
    const primeira=inicioRegistro(g,reais);
    if(!primeira||!reais.get(g.id)?.length)continue;
    for(let dia=primeira>inicio?primeira:inicio;dia<hoje;dia=deslocarDia(dia,1)){
      if(corte && dia+"T15:00:00.000Z"<corte)continue;
      if(!indice.has(g.id+":"+dia))pedidos.push({geladeiraId:g.id,dia});
    }
  }
  return pedidos;
}
export function calcularEstimativas(pedidos: PedidoEstimativa[], geladeiras: Geladeira[], registros: RegistroTemperatura[], agora = new Date()) {
  const indice = indexarRegistros(registros);
  const diasReais = indexarDiasReais(indice);
  const equipamentos = new Map(geladeiras.map(g => [g.id,g]));
  const vistos = new Set<string>();
  const hoje = diaBrasilia(agora);
  return pedidos.flatMap(p => {
    const chave = p.geladeiraId + ":" + p.dia;
    if (vistos.has(chave)) return [];
    vistos.add(chave);
    const g = equipamentos.get(p.geladeiraId);
    if (!g || g.estado === "arquivada" || g.estado === "desligada" || !dataValida(p.dia)
      || p.dia >= hoje || !inicioRegistro(g,diasReais) || p.dia < inicioRegistro(g,diasReais)! || indice.has(chave)) return [];
    const temperatura = mediaVizinha(indice,p.geladeiraId,p.dia,diasReais);
    return temperatura === null ? [] : [{ ...p, temperatura }];
  });
}
