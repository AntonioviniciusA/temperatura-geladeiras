import { NextResponse } from "next/server";
export async function POST() {
  return NextResponse.json({error:"Recuperação por e-mail indisponível. Altere a senha em Configurações usando a senha anterior."},{status:410});
}
