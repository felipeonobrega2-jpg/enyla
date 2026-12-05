import { lerConfigLinha } from "../../lib/configAtomica"
import { NextResponse } from "next/server"
import { supabase } from "@/app/lib/supabase"
import { lerTodosLancamentos } from "@/app/lib/lancamentosServidor"
import { defaultConfig } from "@/app/config"

export async function GET() {
  try {
    const [historico, kanban, clientes, propostas, config, contadores, parceiros, negocios, lancamentos, lotes] = await Promise.all([
      supabase.from("HistoricoItem").select("*").order("createdAt", { ascending: false }),
      supabase.from("KanbanCard").select("*").order("createdAt", { ascending: false }),
      supabase.from("Cliente").select("*").order("nome"),
      supabase.from("PropostaCustom").select("*").order("createdAt", { ascending: false }),
      lerConfigLinha(),
      supabase.from("Contador").select("*"),
      supabase.from("Parceiro").select("*").order("nome"),
      supabase.from("NegocioParceiro").select("*").order("criadoEm", { ascending: false }),
      // Estornado/desativado pelo CFO fica no livro, mas não conta como pago, a receber nem gasto
      lerTodosLancamentos({ filtros: q => q.is("estornadoEm", null) }),
      supabase.from("Lote").select("*").order("criadoEm", { ascending: false }),
    ])

    return NextResponse.json({
      historico:       historico.data ?? [],
      kanban:          kanban.data ?? [],
      clientes:        clientes.data ?? [],
      propostasCustom: propostas.data ?? [],
      contador:        (contadores.data ?? []).find((c: { chave: string; valor: number }) => c.chave === "orc")?.valor ?? 0,
      contadorProp:    (contadores.data ?? []).find((c: { chave: string; valor: number }) => c.chave === "prop")?.valor ?? 0,
      // Chaves do Groq e do Gemini não saem do servidor: a tela recebe só se estão configuradas
      config:          (({ groqKey, geminiKey, instagramToken, ...c }) => ({ ...c, groqConfigurado: !!groqKey, geminiConfigurado: !!geminiKey, instagramConectado: !!instagramToken }))((config.data?.data ?? defaultConfig) as Record<string, unknown>),
      parceiros:       parceiros.data ?? [],
      negocios:        negocios.data ?? [],
      lancamentos,
      lotes:           lotes.data ?? [],
    })
  } catch (e: unknown) {
    console.error(e)
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: "DB error", detail: msg }, { status: 500 })
  }
}
