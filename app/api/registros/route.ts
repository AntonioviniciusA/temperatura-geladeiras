import { aplicarRetencao } from "@/lib/limpeza-retencao";
import { lerConfiguracoes } from "@/lib/configuracoes";
import { corteHistorico } from "@/lib/retencao";
import { sessaoValida } from "@/lib/auth-sistema";
import { NextResponse } from "next/server";
import { getDb, ensureEquipmentStatus } from "@/lib/db";
import { registrosTemperatura, geladeiras } from "@/lib/schema";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { conferirTemperatura, MAX_MEDICOES_REFERENCIA } from "@/lib/temperatura-form";
import { dataValida } from "@/lib/estimativas";
import { addLog } from "@/lib/logs";

export async function GET() {
  try {
    if (!await sessaoValida()) return NextResponse.json({ error: "Acesso restrito" }, { status: 401 });
    await aplicarRetencao();
    const db = getDb();
    const result = await db
      .select({
        id: registrosTemperatura.id,
        geladeiraId: registrosTemperatura.geladeiraId,
        temperatura: registrosTemperatura.temperatura,
          origem: registrosTemperatura.origem,
        dataHora: registrosTemperatura.dataHora,
        geladeiraCodigo: geladeiras.codigo,
      })
      .from(registrosTemperatura)
      .leftJoin(geladeiras, eq(registrosTemperatura.geladeiraId, geladeiras.id))
      .orderBy(sql`${registrosTemperatura.dataHora} DESC`);

    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json(
      { error: "Erro ao buscar registros" },
      { status: 500 },
    );
  }
}

export async function POST(req: Request) {
  try {
    if (!await sessaoValida()) return NextResponse.json({ error: "Acesso restrito" }, { status: 401 });
    await ensureEquipmentStatus();
    const db = getDb();
    const body = await req.json();
    const { geladeiraId, temperatura, dataHora: providedDataHora, confirmada, temperaturaOriginal } = body;
    if (typeof temperatura !== "number" || !Number.isFinite(temperatura) || typeof geladeiraId !== "string")
      return NextResponse.json({ error: "Temperatura inválida" }, { status: 400 });
    await ensureEquipmentStatus();
    const [equipamento] = await db.select().from(geladeiras).where(eq(geladeiras.id, geladeiraId));
    if (!equipamento) return NextResponse.json({ error: "Equipamento não encontrado" }, { status: 404 });
    if (!providedDataHora && equipamento.estado !== "ligada")
      return NextResponse.json({ error: "Equipamento fora da rotina de medição" }, { status: 409 });
    const id = crypto.randomUUID();
    const dataHora = providedDataHora
      ? new Date(typeof providedDataHora === "string" && dataValida(providedDataHora) ? providedDataHora + "T15:00:00Z" : providedDataHora).toISOString()
      : new Date().toISOString();

    const corte = corteHistorico(await lerConfiguracoes());
    if(corte && dataHora<corte) return NextResponse.json({error:"Data fora do período de retenção."},{status:409});

    // A conferência acontece antes de inserir a leitura da rotina diária.
    // Registros históricos e estimativas continuam seguindo seus fluxos próprios.
    let detalheConferencia = "";
    if (!providedDataHora) {
      const recentes = await db.select({ temperatura: registrosTemperatura.temperatura })
        .from(registrosTemperatura)
        .where(and(
          eq(registrosTemperatura.geladeiraId, geladeiraId),
          eq(registrosTemperatura.origem, "medicao"),
          lt(registrosTemperatura.dataHora, dataHora),
          ...(corte ? [gte(registrosTemperatura.dataHora, corte)] : []),
        ))
        .orderBy(desc(registrosTemperatura.dataHora))
        .limit(MAX_MEDICOES_REFERENCIA);
      const valores = recentes.map(r => r.temperatura);
      const aviso = conferirTemperatura(temperatura, valores);
      if (aviso && confirmada !== true) {
        return NextResponse.json({
          error: "Temperatura fora do normal",
          code: "TEMPERATURA_FORA_DO_NORMAL",
          aviso,
        }, { status: 409 });
      }
      if (aviso) {
        detalheConferencia = " (temperatura fora do normal confirmada explicitamente)";
      } else if (typeof temperaturaOriginal === "number" && Number.isFinite(temperaturaOriginal)
        && conferirTemperatura(temperaturaOriginal, valores)?.correcaoNegativa === temperatura) {
        detalheConferencia = ` (sinal corrigido pelo operador de ${temperaturaOriginal}°C para ${temperatura}°C)`;
      }
    }

    await db.insert(registrosTemperatura).values({
      id,
      geladeiraId,
      temperatura,
      dataHora,
    });

    await addLog(
      "Adicionar Registro",
      `Novo registro para geladeira ${geladeiraId}: ${temperatura}°C (data: ${dataHora})${detalheConferencia}`,
    );

    return NextResponse.json({ id, geladeiraId, temperatura, dataHora });
  } catch (error) {
    return NextResponse.json({ error: "Erro ao registrar" }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    if (!await sessaoValida()) return NextResponse.json({ error: "Acesso restrito" }, { status: 401 });
    await ensureEquipmentStatus();
    const db = getDb();
    const { id, temperatura } = await req.json();
    if (typeof temperatura !== "number" || !Number.isFinite(temperatura))
      return NextResponse.json({ error: "Temperatura inválida" }, { status: 400 });

    const oldRecord = await db
      .select()
      .from(registrosTemperatura)
      .where(eq(registrosTemperatura.id, id));

    if (oldRecord[0]?.origem === "estimativa") return NextResponse.json({ error: "Estimativas não podem ser convertidas em medições; exclua a estimativa para registrar uma medição real." }, { status: 409 });
    await db
      .update(registrosTemperatura)
      .set({ temperatura })
      .where(eq(registrosTemperatura.id, id));

    if (oldRecord[0]) {
      await addLog(
        "Editar Registro",
        `Registro ${id} alterado de ${oldRecord[0].temperatura}°C para ${temperatura}°C`,
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: "Erro ao atualizar registro" }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    if (!await sessaoValida()) return NextResponse.json({ error: "Acesso restrito" }, { status: 401 });
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "ID não fornecido" }, { status: 400 });
    }

    const db = getDb();
    const oldRecord = await db
      .select()
      .from(registrosTemperatura)
      .where(eq(registrosTemperatura.id, id));

    await db.delete(registrosTemperatura).where(eq(registrosTemperatura.id, id));

    if (oldRecord[0]) {
      await addLog(
        "Excluir Registro",
        `Registro ${id} removido (${oldRecord[0].temperatura}°C)`,
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: "Erro ao excluir registro" }, { status: 500 });
  }
}
