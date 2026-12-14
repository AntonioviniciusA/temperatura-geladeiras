import { NextResponse } from "next/server";
import { lerConfiguracoes, permitirTentativa, limparTentativas } from "@/lib/configuracoes";
import { conferirSenha } from "@/lib/seguranca-senhas";
import { criarSessao } from "@/lib/auth-sistema";
export async function POST(req: Request) {
  try {
    const { password } = await req.json();
    if (!await permitirTentativa("login")) return NextResponse.json({error:"Muitas tentativas. Aguarde cinco minutos."},{status:429});
    const c = await lerConfiguracoes();
    if (!await conferirSenha(password,c.senhaAcessoHash)) return NextResponse.json({error:"Senha incorreta"},{status:401});
    if (!await criarSessao(c.versaoSessao,c.senhaAcessoHash)) return NextResponse.json({error:"Senha alterada. Entre novamente."},{status:409});
    await limparTentativas("login");
    return NextResponse.json({success:true});
  } catch { return NextResponse.json({error:"Erro na autenticação"},{status:500}); }
}
