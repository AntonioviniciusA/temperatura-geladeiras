export function diasValidos(dias: unknown): dias is number | null {
  return dias === null || (typeof dias === "number" && Number.isInteger(dias) && dias >= 1 && dias <= 36500);
}
export function corteRetencao(dias: number | null, agora = new Date()): string | null {
  return dias === null ? null : new Date(agora.getTime()-dias*86400000).toISOString();
}

export function corteHistorico(config:{historicoDias:number|null;historicoInicio?:string|null},agora=new Date()):string|null {
  const rolling=corteRetencao(config.historicoDias,agora);
  const fixo=config.historicoInicio;
  return fixo && (!rolling||fixo>rolling)?fixo:rolling;
}
