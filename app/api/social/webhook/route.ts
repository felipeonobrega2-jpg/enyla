import { NextRequest, NextResponse } from "next/server"
import { assinaturaWebhookValida, desafioWebhook, extrairEventos } from "@/app/lib/instagram"
import { gravarEventos } from "@/app/lib/instagramServidor"

// Webhook do Instagram. Fora do login (proxy.ts): quem protege é o verify token (GET) e a assinatura
// X-Hub-Signature-256 com o app secret (POST). Sem assinatura válida, nada é lido nem gravado.
export async function GET(req: NextRequest) {
  const desafio = desafioWebhook(req.nextUrl.searchParams, process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN)
  if (desafio === null) return new NextResponse("Forbidden", { status: 403 })
  return new NextResponse(desafio, { status: 200, headers: { "content-type": "text/plain" } })
}

export async function POST(req: NextRequest) {
  const corpo = await req.text()   // corpo cru: a assinatura é sobre os bytes exatos
  if (!assinaturaWebhookValida(corpo, req.headers.get("x-hub-signature-256"), process.env.INSTAGRAM_APP_SECRET)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  let json: unknown
  try { json = JSON.parse(corpo) } catch { return NextResponse.json({ error: "Bad Request" }, { status: 400 }) }
  try {
    const gravados = await gravarEventos(extrairEventos(json))
    return NextResponse.json({ ok: true, gravados })
  } catch {
    return NextResponse.json({ error: "DB error" }, { status: 500 })   // sem detalhe: o erro pode conter dado do cliente
  }
}
