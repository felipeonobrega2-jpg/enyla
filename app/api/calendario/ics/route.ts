import { NextRequest } from "next/server"
import { chaveLinkValida, eventosDaEnyla } from "@/app/lib/calendarioServidor"
import { gerarIcs } from "@/app/lib/ical"
import { LINK_SISTEMA } from "@/app/lib/notificar"

// Agenda "ENYLA" que o Google Agenda assina por link (pública no proxy, protegida pela chave secreta do link).
// O Google busca de tempos em tempos; o conteúdo é só leitura.
export const dynamic = "force-dynamic"
export async function GET(req: NextRequest) {
  if (!(await chaveLinkValida(req.nextUrl.searchParams.get("k")))) return new Response("Link inválido ou desligado.", { status: 404 })
  const ics = gerarIcs(await eventosDaEnyla(), { nome: "ENYLA", agora: new Date(), link: `${LINK_SISTEMA}/?aba=calendario` })
  return new Response(ics, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=900" } })
}
