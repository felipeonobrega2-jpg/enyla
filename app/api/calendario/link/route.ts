import { NextResponse } from "next/server"
import { situacaoLink, novaChaveLink, desligarLink } from "@/app/lib/calendarioServidor"
import { LINK_SISTEMA } from "@/app/lib/notificar"

// Link da agenda ENYLA para o Google Agenda (com login). POST cria ou troca a chave (o link antigo para de valer).
export async function GET() { return NextResponse.json(await situacaoLink()) }
export async function POST() {
  const chave = await novaChaveLink()
  return NextResponse.json({ ativo: true, url: `${LINK_SISTEMA}/api/calendario/ics?k=${chave}` })
}
export async function DELETE() { await desligarLink(); return NextResponse.json({ ativo: false }) }
