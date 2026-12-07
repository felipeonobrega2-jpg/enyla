// Sincronização manual do banco (botão "Atualizar extrato" e ação sincronizar_banco da porta externa).
// Reserva uma vaga no limite (gravado em dados_sistema), pede o resync à Openi, lê Openi/Asaas/Pluggy e responde por conta.
// Não apaga nada, não manda mensagem, não cobra nem paga. Sem documento de contraparte e sem JSON bruto na resposta.
import { supabase } from "./supabase"
import { avaliarLimite, INTERVALO_MS, MAX_POR_DIA } from "./bancoLimite"
import { sincronizar, type PorConta, type PedidoResync } from "./bancoServidor"

const COLECAO = "bancoSincManual"
const ID = "limite"

export type RespostaManual = {
  ok: boolean; novas: number; porConta: PorConta[]
  pedidoResync?: { pedido: boolean; concluido: boolean; lastSyncedAt: string | null }
  aviso?: string; erro?: string; sugeridas?: number; restantes?: number
  podeEm?: string
}

// Compara e troca pela versão (v) para dois pedidos simultâneos não furarem o teto
async function reservar(agora: Date): Promise<ReturnType<typeof avaliarLimite> | { ok: false; motivo: "erro"; podeEm?: undefined }> {
  for (let tentativa = 0; tentativa < 3; tentativa++) {
    const { data, error } = await supabase.from("dados_sistema").select("dados, v").eq("colecao", COLECAO).eq("id", ID).maybeSingle()
    if (error) return { ok: false, motivo: "erro" }
    const usos = ((data as { dados?: { usos?: unknown } } | null)?.dados?.usos ?? []) as unknown
    const av = avaliarLimite(Array.isArray(usos) ? usos.filter((u): u is string => typeof u === "string") : [], agora)
    if (!av.ok) return av
    const dados = { usos: av.guardar }
    if (!data) {
      const { error: e } = await supabase.from("dados_sistema").insert({ colecao: COLECAO, id: ID, dados, v: 1, atualizado_em: agora.toISOString() })
      if (!e) return av
      continue
    }
    const v = Number((data as { v?: number }).v ?? 0)
    const { data: g, error: e } = await supabase.from("dados_sistema").update({ dados, v: v + 1, atualizado_em: agora.toISOString() }).eq("colecao", COLECAO).eq("id", ID).eq("v", v).select("id")
    if (e) return { ok: false, motivo: "erro" }
    if (Array.isArray(g) && g.length) return av
  }
  return { ok: false, motivo: "erro" }
}

const horaBR = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })

export async function sincronizarManual(agora: Date = new Date()): Promise<{ status: number; corpo: RespostaManual }> {
  const r = await reservar(agora)
  if (!r.ok && r.motivo === "erro") return { status: 503, corpo: { ok: false, novas: 0, porConta: [], erro: "Não consegui conferir o limite de sincronizações. Tente de novo em instantes." } }
  if (!r.ok) {
    const quando = horaBR(r.podeEm!)
    const erro = r.motivo === "intervalo" ? `Só uma atualização a cada ${INTERVALO_MS / 60_000} minutos. Pode de novo às ${quando} (Brasília).` : `Limite de ${MAX_POR_DIA} atualizações por dia atingido. Pode de novo às ${quando} (Brasília).`
    return { status: 429, corpo: { ok: false, novas: 0, porConta: [], erro, podeEm: r.podeEm } }
  }
  const s = await sincronizar({ manual: true })
  const rs: PedidoResync | undefined = s.pedidoResync
  const avisos: string[] = []
  if (rs && !rs.pedido) avisos.push(`Não consegui pedir ao banco que atualizasse${rs.erro ? ` (${rs.erro})` : ""}; li só o que a Openi já tinha.`)
  if (rs?.pedido && !rs.concluido) avisos.push("Pedi a atualização ao banco, mas ainda não deu tempo de a instituição devolver dado novo: o extrato pode ser o que a Openi já tinha. Tente de novo em alguns minutos.")
  return {
    status: 200,
    corpo: {
      ok: s.ok, novas: s.novas, porConta: s.porConta ?? [],
      ...(rs ? { pedidoResync: { pedido: rs.pedido, concluido: rs.concluido, lastSyncedAt: rs.lastSyncedAt } } : {}),
      ...(avisos.length ? { aviso: avisos.join(" ") } : {}),
      ...(s.erro ? { erro: s.erro } : {}),
      sugeridas: s.sugeridas, ...(s.restantes ? { restantes: s.restantes } : {}),
    },
  }
}
