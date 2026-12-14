import { NextResponse } from "next/server";
import { sessaoValida } from "@/lib/auth-sistema";
export async function GET() {
  try { return NextResponse.json({authenticated:await sessaoValida()}); }
  catch { return NextResponse.json({authenticated:false},{status:503}); }
}
