import { NextResponse } from "next/server";
import { sessaoValida } from "@/lib/auth-sistema";
import { lerConfiguracoes, permitirTentativa, limparTentativas } from "@/lib/configuracoes";
import { conferirSenha } from "@/lib/seguranca-senhas";
import { corteHistorico } from "@/lib/retencao";
import { randomUUID } from "node:crypto";
import { getDb, getDbClient, ensureEquipmentStatus } from "@/lib/db";
import { geladeiras, registrosTemperatura } from "@/lib/schema";
import { calcularEstimativas, dataValida, limitesDia, LIMITE_LOTE, type PedidoEstimativa } from "@/lib/estimativas";

export const maxDuration = 30;

export async function POST(req: Request) {
  try {
    if (!await sessaoValida())
      return NextResponse.json({ error: "Faça login antes de continuar." }, { status: 401 });
    const config = await lerConfiguracoes();
    const mestre = config.senhaMestreHash;
    if (!mestre) return NextResponse.json({ error: "Cadastre a senha mestre em Configurações." }, { status: 503 });
    const { senha, pedidos } = await req.json();
    if (!await permitirTentativa("estimativas")) return NextResponse.json({error:"Muitas tentativas. Aguarde cinco minutos."},{status:429});
    if (!await conferirSenha(senha, mestre))
      return NextResponse.json({ error: "Senha mestre incorreta." }, { status: 403 });
    await limparTentativas("estimativas");
    if (!Array.isArray(pedidos) || pedidos.length === 0 || pedidos.length > LIMITE_LOTE || pedidos.some(p =>
      !p || typeof p.geladeiraId !== "string" || typeof p.dia !== "string" || !dataValida(p.dia)))
      return NextResponse.json({ error: "Seleção de registros inválida." }, { status: 400 });

    await ensureEquipmentStatus();
    const db = getDb();
    const [equipamentos, registros] = await Promise.all([
      db.select().from(geladeiras),
      db.select().from(registrosTemperatura),
    ]);
    const corte = corteHistorico(config);
    const estimativas = calcularEstimativas((pedidos as PedidoEstimativa[]).filter(p => !corte || p.dia + "T15:00:00.000Z" >= corte), equipamentos, registros);
    const client = getDbClient();
    let preenchidos = 0;
    if (estimativas.length) {
      const agora = new Date().toISOString();
      const candidatos=estimativas.map(e=>{
        const [inicio,fim]=limitesDia(e.dia);
        return [randomUUID(),e.geladeiraId,e.temperatura,e.dia+"T15:00:00.000Z",inicio,fim] as const;
      });
      const placeholders=candidatos.map(()=>"(?,?,?,?,?,?)").join(",");
      const ids=candidatos.map(c=>c[0]);
      // Duas instruções SQL por lote, em vez de duas por registro. A inserção e
      // a auditoria são atômicas; a verificação de existência impede duplicatas.
      const resultados=await client.batch([
        {sql:`WITH candidatos(id,gid,temp,dataHora,inicio,fim) AS (VALUES ${placeholders})
          INSERT INTO registros_temperatura (id,geladeiraId,temperatura,dataHora,origem)
          SELECT c.id,c.gid,c.temp,c.dataHora,'estimativa' FROM candidatos c
          JOIN geladeiras g ON g.id=c.gid AND g.estado='ligada'
          WHERE EXISTS (SELECT 1 FROM configuracoes_sistema WHERE id=1 AND senhaMestreHash=? AND versaoSessao=? AND historicoInicio IS ? AND historicoDias IS ?)
          AND NOT EXISTS(SELECT 1 FROM registros_temperatura r WHERE r.geladeiraId=c.gid AND r.dataHora>=c.inicio AND r.dataHora<c.fim)`,
          args:[...candidatos.flat(),mestre,config.versaoSessao,config.historicoInicio,config.historicoDias]},
        {sql:`INSERT INTO logs (id,acao,detalhes,dataHora)
          SELECT lower(hex(randomblob(16))), 'Preencher Estimativa',
          'Estimativa autorizada pela senha mestre (não é medição real): ' || geladeiraId || ', ' || substr(dataHora,1,10) || ', ' || temperatura || '°C', ?
          FROM registros_temperatura WHERE id IN (${ids.map(()=>"?").join(",")})`,args:[agora,...ids]},
      ],"write");
      preenchidos=resultados[0].rowsAffected;
    }
    return NextResponse.json({ preenchidos, ignorados: pedidos.length - preenchidos });
  } catch (error) {
    console.error("Falha no lote de estimativas", error instanceof Error ? error.name : "Erro");
    return NextResponse.json({ error: "Não foi possível preencher o lote. Atualize os dados antes de tentar novamente." }, { status: 500 });
  }
}
