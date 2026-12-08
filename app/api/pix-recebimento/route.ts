import { NextResponse } from "next/server"
import { lerCampos } from "@/app/lib/configAtomica"
import { recebimentoPix, type Recebimento } from "@/app/lib/recebimento"

// Público (a página /pix do cliente): devolve só o que já vai dentro do QR (chave, nome, cidade). Banco, agência e conta nunca saem daqui.
export async function GET() {
  const c = await lerCampos<{ recebimento?: Recebimento }>(["recebimento"]).catch(() => ({} as { recebimento?: Recebimento }))
  const r = recebimentoPix(c.recebimento)
  if (!r.configurado) console.warn("[recebimento] chave Pix do Itaú ainda não informada em Configurações: usando a chave anterior")
  return NextResponse.json({ chave: r.chave, nome: r.nome, cidade: r.cidade }, { headers: { "Cache-Control": "no-store" } })
}
