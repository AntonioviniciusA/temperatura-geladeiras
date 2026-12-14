import { NextResponse } from "next/server";
import { encerrarSessao } from "@/lib/auth-sistema";
export async function POST() {
  try { await encerrarSessao(); return NextResponse.json({success:true}); }
  catch { return NextResponse.json({error:"Erro ao sair"},{status:500}); }
}
