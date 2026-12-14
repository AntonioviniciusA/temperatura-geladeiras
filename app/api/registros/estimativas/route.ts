import { NextResponse } from "next/server";
import { sessaoValida } from "@/lib/auth-sistema";
import { lerConfiguracoes, permitirTentativa, limparTentativas } from "@/lib/configuracoes";
import { conferirSenha } from "@/lib/seguranca-senhas";
import { corteRetencao } from "@/lib/retencao";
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
    const corte = corteRetencao(config.historicoDias);
    const estimativas = calcularEstimativas((pedidos as PedidoEstimativa[]).filter(p => !corte || p.dia + "T15:00:00.000Z" >= corte), equipamentos, registros);
    const client = getDbClient();
    let preenchidos = 0;
    if (estimativas.length) {
      const agora = new Date().toISOString();
      const statements = estimativas.flatMap(e => {
        const id = randomUUID();
        const [inicio, fim] = limitesDia(e.dia);
        return [
          {
            sql: "INSERT INTO registros_temperatura (id, geladeiraId, temperatura, dataHora, origem) SELECT ?, ?, ?, ?, 'estimativa' WHERE EXISTS (SELECT 1 FROM geladeiras WHERE id = ? AND estado = 'ligada') AND NOT EXISTS (SELECT 1 FROM registros_temperatura WHERE geladeiraId = ? AND dataHora >= ? AND dataHora < ?)",
            args: [id, e.geladeiraId, e.temperatura, e.dia + "T15:00:00.000Z", e.geladeiraId, e.geladeiraId, inicio, fim],
          },
          {
            sql: "INSERT INTO logs (id, acao, detalhes, dataHora) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM registros_temperatura WHERE id = ?)",
            args: [randomUUID(), "Preencher Estimativa", `Estimativa autorizada pela senha mestre (não é medição real): ${e.geladeiraId}, ${e.dia}, ${e.temperatura}°C`, agora, id],
          },
        ];
      });
      const resultados = await client.batch(statements, "write");
      preenchidos = resultados.filter((_, i) => i % 2 === 0).reduce((n, r) => n + r.rowsAffected, 0);
    }
    return NextResponse.json({ preenchidos, ignorados: pedidos.length - preenchidos });
  } catch (error) {
    console.error("Falha no lote de estimativas", error instanceof Error ? error.name : "Erro");
    return NextResponse.json({ error: "Não foi possível preencher o lote. Atualize os dados antes de tentar novamente." }, { status: 500 });
  }
}
