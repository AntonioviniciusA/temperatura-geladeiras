import { NextResponse, NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { getDb, ensureEquipmentStatus } from "@/lib/db";
import { geladeiras } from "@/lib/schema";
import { addLog } from "@/lib/logs";
import type { EstadoGeladeira } from "@/lib/types";
import { cookies } from "next/headers";

async function alterarEstado(id: string, estado: EstadoGeladeira) {
  // Usa a mesma proteção administrativa do painel atual.
  if ((await cookies()).get("auth_session")?.value !== "authenticated")
    return NextResponse.json({ error: "Acesso restrito" }, { status: 401 });
  await ensureEquipmentStatus();
  const db = getDb();
  const [existente] = await db.select().from(geladeiras).where(eq(geladeiras.id, id));
  if (!existente) return NextResponse.json({ error: "Equipamento não encontrado" }, { status: 404 });
  if (existente.estado === estado) return NextResponse.json(existente);
  const estadoDesde = new Date().toISOString();
  const [atualizada] = await db.update(geladeiras).set({ estado, estadoDesde }).where(eq(geladeiras.id, id)).returning();
  await addLog("Alterar estado", `${existente.codigo} - ${existente.descricao}: ${existente.estado} → ${estado}`);
  return NextResponse.json(atualizada);
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const { estado } = await req.json();
    if (!["ligada", "desligada", "arquivada"].includes(estado))
      return NextResponse.json({ error: "Estado inválido" }, { status: 400 });
    return await alterarEstado(id, estado);
  } catch {
    return NextResponse.json({ error: "Erro ao alterar estado" }, { status: 500 });
  }
}

// Compatibilidade: remover significa arquivar, nunca apagar medições.
export async function DELETE(_req: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    return await alterarEstado((await context.params).id, "arquivada");
  } catch {
    return NextResponse.json({ error: "Erro ao arquivar" }, { status: 500 });
  }
}
