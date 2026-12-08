import { NextRequest, NextResponse } from "next/server"
import { eventosDoGoogle, salvarGoogle, desligarGoogle, situacaoGoogle, hojeSP, somarDias } from "@/app/lib/calendarioServidor"

// Google Agenda do Felipe dentro do calendário (com login).
//   GET ?de=&ate=   compromissos no período (sem período: de 60 dias atrás a 1 ano à frente)
//   GET ?situacao=1 se está ligado
//   PUT { url }     guarda o "endereço secreto no formato iCal" (confere antes)
//   DELETE          desliga
export const maxDuration = 30
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  if (q.get("situacao")) return NextResponse.json(await situacaoGoogle())
  const iso = /^\d{4}-\d{2}-\d{2}$/, hoje = hojeSP()
  const de = iso.test(q.get("de") ?? "") ? q.get("de")! : somarDias(hoje, -60)
  const ate = iso.test(q.get("ate") ?? "") ? q.get("ate")! : somarDias(hoje, 365)
  return NextResponse.json(await eventosDoGoogle(de, ate))
}
export async function PUT(req: NextRequest) {
  const { url } = await req.json().catch(() => ({})) as { url?: string }
  try { await salvarGoogle(String(url ?? "")); return NextResponse.json({ ok: true }) }
  catch (e) { return NextResponse.json({ erro: e instanceof Error ? e.message : "Não deu para salvar." }, { status: 400 }) }
}
export async function DELETE() { await desligarGoogle(); return NextResponse.json({ ok: true }) }
