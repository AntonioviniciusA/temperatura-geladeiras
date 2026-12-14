import { getDbClient, ensureEquipmentStatus } from "./db";
import { lerConfiguracoes } from "./configuracoes";
import { corteRetencao, corteHistorico } from "./retencao";
export async function aplicarRetencao() {
  await ensureEquipmentStatus();
  const c=await lerConfiguracoes();
  const agora=new Date();
  if(c.ultimaLimpeza && agora.getTime()-Date.parse(c.ultimaLimpeza)<3600000) return {historico:0,logs:0};
  const historico=corteHistorico(c,agora);
  const logs=corteRetencao(c.logsDias,agora);
  const guard="EXISTS (SELECT 1 FROM configuracoes_sistema WHERE id=1 AND historicoDias IS ? AND historicoInicio IS ? AND logsDias IS ? AND ultimaLimpeza IS ?)";
  const args=[c.historicoDias,c.historicoInicio,c.logsDias,c.ultimaLimpeza];
  const r=await getDbClient().batch([
    {sql:`DELETE FROM registros_temperatura WHERE ? IS NOT NULL AND dataHora<? AND ${guard}`,args:[historico,historico,...args]},
    {sql:`DELETE FROM logs WHERE ? IS NOT NULL AND dataHora<? AND ${guard}`,args:[logs,logs,...args]},
    {sql:`UPDATE configuracoes_sistema SET ultimaLimpeza=? WHERE id=1 AND historicoDias IS ? AND historicoInicio IS ? AND logsDias IS ? AND ultimaLimpeza IS ?`,args:[agora.toISOString(),...args]},
  ],"write");
  return {historico:r[0].rowsAffected,logs:r[1].rowsAffected};
}
