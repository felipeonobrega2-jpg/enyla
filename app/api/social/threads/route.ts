import { NextResponse } from "next/server"
import { supabase } from "@/app/lib/supabase"

// Lista das conversas recebidas (atrás do login do sistema). Só leitura.
export async function GET() {
  const { data, error } = await supabase.from("social_threads")
    .select("id, canal, igsid, handle, nome, ultima_mensagem, ultima_mensagem_em, janela_24h_ate, janela_7d_ate, estado, kanban_card_id")
    .order("ultima_mensagem_em", { ascending: false, nullsFirst: false }).limit(200)
  if (error) return NextResponse.json({ error: "DB error" }, { status: 500 })
  return NextResponse.json({ threads: data ?? [] })
}
