import { getDb } from "./db";
import { logs } from "./schema";
import { aplicarRetencao } from "./limpeza-retencao";
export async function cleanupOldLogs() {
  const resultado=await aplicarRetencao();
  return resultado.logs;
}
export async function addLog(acao: string, detalhes: string) {
  try {
    await getDb().insert(logs).values({id:crypto.randomUUID(),acao,detalhes,dataHora:new Date().toISOString()});
  } catch (error) { console.error("Erro ao adicionar log:", error); }
}
