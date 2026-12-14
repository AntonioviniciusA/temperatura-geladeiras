import { sessaoValida } from "@/lib/auth-sistema";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { logs } from "@/lib/schema";
import { sql } from "drizzle-orm";
import { cleanupOldLogs } from "@/lib/logs";

export async function GET() {
  try {
    if (!await sessaoValida()) return NextResponse.json({ error: "Acesso restrito" }, { status: 401 });
    await cleanupOldLogs();

    const db = getDb();
    const result = await db
      .select()
      .from(logs)
      .orderBy(sql`${logs.dataHora} DESC`);
    return NextResponse.json(result);
  } catch (error) {
    return NextResponse.json({ error: "Erro ao buscar logs" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    if (!await sessaoValida()) return NextResponse.json({ error: "Acesso restrito" }, { status: 401 });
    const db = getDb();
    const { acao, detalhes } = await req.json();
    const id = crypto.randomUUID();
    const dataHora = new Date().toISOString();

    await db.insert(logs).values({ id, acao, detalhes, dataHora });

    await cleanupOldLogs();

    return NextResponse.json({ id, acao, detalhes, dataHora });
  } catch (error) {
    return NextResponse.json(
      { error: "Erro ao registrar log" },
      { status: 500 },
    );
  }
}
