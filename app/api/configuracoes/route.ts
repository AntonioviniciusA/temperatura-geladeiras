import { NextResponse } from "next/server";
import { sessaoValida, encerrarSessao } from "@/lib/auth-sistema";
import { lerConfiguracoes, permitirTentativa, limparTentativas } from "@/lib/configuracoes";
import { conferirSenha, hashSenha, senhaValida } from "@/lib/seguranca-senhas";
import { getDbClient, ensureEquipmentStatus } from "@/lib/db";
import { diasValidos, corteHistorico } from "@/lib/retencao";
import { INICIO_HISTORICO_AGOSTO, limitesDia } from "@/lib/estimativas";
import { aplicarRetencao } from "@/lib/limpeza-retencao";
import { addLog } from "@/lib/logs";
const erro = (error:string,status=400) => NextResponse.json({error},{status});
export async function GET() {
  try {
    if(!await sessaoValida()) return erro("Acesso restrito",401);
    const c=await lerConfiguracoes();
    return NextResponse.json({mestreConfigurada:!!c.senhaMestreHash,historicoDias:c.historicoDias,logsDias:c.logsDias,historicoInicio:c.historicoInicio,historicoDesde:corteHistorico(c)});
  } catch { return erro("Não foi possível carregar configurações",500); }
}
export async function POST(req:Request) {
  try {
    if(!await sessaoValida()) return erro("Acesso restrito",401);
    const b=await req.json();
    const c=await lerConfiguracoes();
    if(!["cadastrarMestre","alterarMestre","alterarAcesso","retencao","historicoAgosto"].includes(b.acao)) return erro("Operação inválida");
    if(b.acao==="cadastrarMestre" && c.senhaMestreHash) return erro("A senha mestre já foi cadastrada. Use Alterar senha mestre.",409);
    if((b.acao==="alterarMestre" || b.acao==="retencao" || b.acao==="historicoAgosto") && !c.senhaMestreHash) return erro("Cadastre primeiro a senha mestre.",409);
    if(!await permitirTentativa("config:"+b.acao)) return erro("Muitas tentativas. Aguarde cinco minutos.",429);
    const exigida=b.acao==="alterarMestre"||b.acao==="retencao"||b.acao==="historicoAgosto"?c.senhaMestreHash:c.senhaAcessoHash;
    if(!await conferirSenha(b.senhaAnterior,exigida)) return erro("Senha anterior incorreta",403);
    await ensureEquipmentStatus();
    const db=getDbClient();
    if(b.acao==="historicoAgosto") {
      if(b.confirmar!==true)return erro("Confirme a exclusão definitiva dos registros anteriores a agosto.");
      const inicio=limitesDia(INICIO_HISTORICO_AGOSTO)[0];
      const r=await db.execute({sql:"UPDATE configuracoes_sistema SET historicoInicio=?,historicoDias=NULL,ultimaLimpeza=NULL WHERE id=1 AND senhaMestreHash IS ? AND versaoSessao=?",args:[inicio,c.senhaMestreHash,c.versaoSessao]});
      if(!r.rowsAffected)return erro("Configuração alterada. Atualize a página.",409);
      const resultado=await aplicarRetencao();
      await addLog("Ajustar início do histórico",`Histórico a partir de 01/08/2026; ${resultado.historico} registros antigos excluídos.`);
      await limparTentativas("config:"+b.acao);
      return NextResponse.json({success:true,excluidos:resultado.historico});
    }
    if(b.acao==="retencao") {
      if(!diasValidos(b.historicoDias)||!diasValidos(b.logsDias)||b.confirmar!==true) return erro("Confirme a retenção e informe períodos válidos.");
      const r=await db.execute({sql:"UPDATE configuracoes_sistema SET historicoDias=?,logsDias=?,ultimaLimpeza=NULL WHERE id=1 AND senhaMestreHash IS ? AND versaoSessao=?",args:[b.historicoDias,b.logsDias,c.senhaMestreHash,c.versaoSessao]});
      if(!r.rowsAffected)return erro("Configuração alterada. Atualize a página.",409);
      await addLog("Alterar retenção",`Histórico: ${b.historicoDias ?? "ilimitado"}; logs: ${b.logsDias ?? "ilimitado"} dias`);
      await limparTentativas("config:"+b.acao);
      // A limpeza efetiva ocorre na próxima leitura do histórico/logs; política já persistida.
      return NextResponse.json({success:true});
    }
    if(!senhaValida(b.novaSenha))return erro("Use uma nova senha de 8 a 256 caracteres.");
    if(await conferirSenha(b.novaSenha,exigida))return erro("Escolha uma senha diferente da anterior.");
    if(await conferirSenha(b.novaSenha,b.acao==="alterarAcesso"?c.senhaMestreHash:c.senhaAcessoHash))return erro("As senhas mestre e de acesso devem ser diferentes.");
    const nova=await hashSenha(b.novaSenha);
    const acesso=b.acao==="alterarAcesso";
    const r=await db.execute({
      sql:acesso?"UPDATE configuracoes_sistema SET senhaAcessoHash=?,versaoSessao=versaoSessao+1 WHERE id=1 AND senhaAcessoHash=? AND senhaMestreHash IS ? AND versaoSessao=?":"UPDATE configuracoes_sistema SET senhaMestreHash=? WHERE id=1 AND senhaAcessoHash=? AND senhaMestreHash IS ? AND versaoSessao=?",
      args:[nova,c.senhaAcessoHash,c.senhaMestreHash,c.versaoSessao],
    });
    if(!r.rowsAffected)return erro("A configuração mudou. Recarregue antes de tentar novamente.",409);
    await addLog(acesso?"Alterar senha de acesso":b.acao==="cadastrarMestre"?"Cadastrar senha mestre":"Alterar senha mestre","Credencial alterada com autenticação; valor não registrado.");
    await limparTentativas("config:"+b.acao);
    if(acesso) await encerrarSessao();
    return NextResponse.json({success:true,relogin:acesso});
  } catch { return erro("Não foi possível salvar configurações",500); }
}
