import { NextResponse } from "next/server";
import { sessaoValida } from "@/lib/auth-sistema";
import { getDbClient } from "@/lib/db";

export const dynamic = "force-dynamic";
const responder = (dados: unknown, status = 200) =>
  NextResponse.json(dados, { status, headers: { "Cache-Control": "no-store" } });

let tabela: Promise<unknown> | undefined;
function prepararTabela() {
  return tabela ??= getDbClient().execute(`
    CREATE TABLE IF NOT EXISTS notificacoes_estado (
      id TEXT PRIMARY KEY NOT NULL,
      estado INTEGER NOT NULL CHECK (estado IN (1, 2))
    )
  `).catch(erro => { tabela = undefined; throw erro; });
}

async function consultar() {
  const { rows } = await getDbClient().execute("SELECT id, estado FROM notificacoes_estado");
  return {
    lidas: rows.filter(r => r.estado === 1).map(r => String(r.id)),
    apagadas: rows.filter(r => r.estado === 2).map(r => String(r.id)),
  };
}

function idsValidos(ids: unknown): ids is string[] {
  return Array.isArray(ids) && ids.length <= 500 &&
    ids.every(id => typeof id === "string" && id.length > 0 && id.length <= 512);
}

export async function GET() {
  try {
    if (!await sessaoValida()) return responder({ error: "Acesso restrito" }, 401);
    await prepararTabela();
    return responder(await consultar());
  } catch { return responder({ error: "Não foi possível sincronizar notificações." }, 500); }
}

export async function POST(req: Request) {
  try {
    if (!await sessaoValida()) return responder({ error: "Acesso restrito" }, 401);
    const body = await req.json().catch(() => null);
    if (!body || !idsValidos(body.lidas) || !idsValidos(body.apagadas)) {
      return responder({ error: "Estado de notificações inválido." }, 400);
    }
    await prepararTabela();
    // A exclusão é definitiva para o ID da ocorrência. Uma aba desatualizada
    // jamais pode reverter o estado 2 para 1 ao sincronizar.
    await getDbClient().batch([
      { sql: "INSERT INTO notificacoes_estado (id, estado) SELECT value, 1 FROM json_each(?) WHERE true ON CONFLICT(id) DO NOTHING", args: [JSON.stringify(body.lidas)] },
      { sql: "INSERT INTO notificacoes_estado (id, estado) SELECT value, 2 FROM json_each(?) WHERE true ON CONFLICT(id) DO UPDATE SET estado=2", args: [JSON.stringify(body.apagadas)] },
    ], "write");
    return responder(await consultar());
  } catch { return responder({ error: "Não foi possível salvar notificações." }, 500); }
}
