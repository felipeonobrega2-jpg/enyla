// Não responder com a conversa incompleta (issue #396, PR 4).
//  1) Trava de entrada: antes de qualquer envio automático, a Evolution tem de estar "open" e a entrada não pode estar
//     entregando com atraso: mensagens de lead gravadas há pouco (criado_em) com ts bem antes (atraso = criado_em − ts).
//     NÃO usa ultima_recebida_at (guarda o ts da mensagem, não a hora da gravação) nem "mudo": open com último ts antigo envia.
//  2) Mensagem atrasada: chegou ao sistema bem depois do horário dela (ts) e o agente já respondeu depois desse ts.
//     A conversa vai para revisão e o Felipe é avisado. Nunca manda correção ao lead.
// As regras são funções puras (testadas); o resto só lê e avisa. Não envia nada a cliente.
const MIN = 60_000
export const ATRASO_MIN = 10   // mensagem gravada 10+ min depois do ts dela conta como atrasada
export const JANELA_GRAVACAO_MIN = 15   // só olha mensagens gravadas nos últimos 15 min
export const MAX_REVISOES = 50
export const IDADE_MAX_H = 48   // histórico mais velho que isso (sincronização em lote) não vira revisão

export type Gravada = { ts: string; criado_em: string }
export type EntradaEnvio = { agora: number; estado: string | null; recentes?: Gravada[] }
export type VeredictoEnvio = { pode: true } | { pode: false; motivo: string }

// Maior atraso (min) entre ts e criado_em nas mensagens gravadas na janela. Histórico antigo (ts de mais de 6 h) é
// sincronização em lote, não atraso da entrada.
export function atrasoDaEntrada(agora: number, recentes: Gravada[] = []): number {
  let max = 0
  for (const m of recentes) {
    const g = new Date(m.criado_em).getTime(), t = new Date(m.ts).getTime()
    if (isNaN(g) || isNaN(t) || agora - g > JANELA_GRAVACAO_MIN * MIN || t < agora - 6 * 3600_000) continue
    max = Math.max(max, (g - t) / MIN)
  }
  return max
}

export function podeEnviarPelaEntrada(e: EntradaEnvio): VeredictoEnvio {
  if (e.estado !== "open") return { pode: false, motivo: `WhatsApp ${e.estado ?? "sem resposta"}: nada sai até a entrada voltar` }
  const atraso = atrasoDaEntrada(e.agora, e.recentes)
  if (atraso >= ATRASO_MIN) return { pode: false, motivo: `WhatsApp entregando mensagens com ${Math.round(atraso)} min de atraso: nada sai até a entrada alcançar` }
  return { pode: true }
}

export type MsgGravada = { id: string; jid: string; fromMe: boolean; ts: string }
export type Revisao = { jid: string; msgId: string; msgTs: string; respostaTs: string; gravadaEm: string }

// Mensagens do lead que chegaram atrasadas (ts bem antes de agora) em conversa onde o agente respondeu depois do ts.
// respostaAgente: jid → ts da última resposta do agente (a mais recente).
export function atrasadasComResposta(msgs: MsgGravada[], agora: number, respostaAgente: Map<string, string>): Revisao[] {
  const out: Revisao[] = []
  for (const m of msgs) {
    if (m.fromMe) continue
    const t = new Date(m.ts).getTime()
    if (isNaN(t) || agora - t < ATRASO_MIN * MIN || agora - t > IDADE_MAX_H * 3600_000) continue
    const r = respostaAgente.get(m.jid)
    if (r && r > m.ts) out.push({ jid: m.jid, msgId: m.id, msgTs: m.ts, respostaTs: r, gravadaEm: new Date(agora).toISOString() })
  }
  return out
}

// ── Servidor ──────────────────────────────────────────────────────────────────
let cache: { em: number; v: VeredictoEnvio } | null = null

// null = pode enviar; texto = motivo de não enviar. Confere a Evolution (cache de 60 s para não pesar em rajada).
export async function entradaImpedeEnvio(agora = Date.now()): Promise<string | null> {
  if (cache && agora - cache.em < 60_000) return cache.v.pode ? null : cache.v.motivo
  const { evo } = await import("./evolution")
  const { supabase } = await import("./supabase")
  const st = await evo<{ instance?: { state?: string } }>("/instance/connectionState/{i}")
  const estado = st.ok ? st.corpo?.instance?.state ?? null : null
  let recentes: Gravada[] = []
  if (estado === "open") {
    const { data } = await supabase.from("whatsapp_mensagens").select("ts, criado_em").eq("from_me", false).not("jid", "like", "%@g.us")
      .gte("criado_em", new Date(agora - JANELA_GRAVACAO_MIN * MIN).toISOString()).order("criado_em", { ascending: false }).limit(30)
    recentes = (data ?? []) as Gravada[]
  }
  const v = podeEnviarPelaEntrada({ agora, estado, recentes })
  cache = { em: agora, v }
  return v.pode ? null : v.motivo
}

// Chamado depois de gravar mensagens. Marca para revisão e avisa o Felipe; não escreve ao lead.
export async function conferirAtrasadas(msgs: MsgGravada[], agora = Date.now()): Promise<number> {
  const candidatas = msgs.filter(m => !m.fromMe && agora - new Date(m.ts).getTime() >= ATRASO_MIN * MIN)
  if (!candidatas.length) return 0
  const { supabase } = await import("./supabase")
  const { lerIdsAgente } = await import("./registroAgente")
  const jids = [...new Set(candidatas.map(m => m.jid))]
  const { lerConfig } = await import("./configAtomica")
  const ids = new Set((await lerIdsAgente().catch(() => null)) ?? ((await lerConfig().catch(() => ({}))) as { agenteIds?: string[] }).agenteIds ?? [])
  const resp = new Map<string, string>()
  for (const jid of jids) {
    const { data } = await supabase.from("whatsapp_mensagens").select("id, ts").eq("jid", jid).eq("from_me", true).order("ts", { ascending: false }).limit(20)
    const r = (data ?? []).find(x => ids.has(x.id))
    if (r) resp.set(jid, r.ts as string)
  }
  const revisoes = atrasadasComResposta(candidatas, agora, resp)
  if (!revisoes.length) return 0
  const { mudarConfig } = await import("./configAtomica")
  let novas: Revisao[] = []
  await mudarConfig((c: Record<string, unknown>) => {
    const atual = (c.conversasParaRevisar as (Revisao & { revisadaEm?: string })[] | undefined) ?? []
    novas = revisoes.filter(r => !atual.some(a => a.msgId === r.msgId))
    return novas.length ? { conversasParaRevisar: [...novas, ...atual].slice(0, MAX_REVISOES) } : null
  })
  if (novas.length) {
    const { notificar, LINK_SISTEMA } = await import("./notificar")
    const { data } = await supabase.from("whatsapp_conversas").select("jid, nome").in("jid", novas.map(n => n.jid))
    const nomes = (data ?? []).map(d => (d.nome as string | null) || (d.jid as string).split("@")[0])
    await notificar("Revisar conversa: mensagem chegou atrasada", `${nomes.join(", ")}: o lead escreveu antes da resposta do agente, mas a mensagem só entrou depois. Nada foi enviado ao lead; confira.`, { prioridade: "alta", link: `${LINK_SISTEMA}/?aba=whatsapp` }).catch(() => null)
  }
  return novas.length
}
