// Trava de código (issue #396): conversa de pedido já fechado ou de cliente A/B/C nunca recebe mensagem de venda,
// follow-up ou nova escolha de proposta de um agente automático. No máximo vira aviso para o Felipe.
// Caso de origem (15–16/12/2026, Claudeson, ORC-2026-332, lote CLA-001): o pedido estava fechado e o Felipe
// conduzia a conversa; a resposta "atrasada" reabriu a escolha às 00h40. Funções puras, sem leitura de banco.

export type CardFechamento = { dataFechamento?: string | null; loteNumero?: string | null }

// Algum card do cliente já tem dataFechamento ou lote: o pedido está fechado
export const temPedidoFechado = (cards: CardFechamento[]): boolean =>
  cards.some(c => !!(c.dataFechamento ?? "").trim() || !!(c.loteNumero ?? "").trim())

// Motivo para o agente automático não mandar nada (null = pode seguir para as outras travas)
export function motivoPedidoFechado(p: { cards: CardFechamento[]; nivel?: string | null }): string | null {
  if (temPedidoFechado(p.cards)) return "pedido já fechado (card com data de fechamento ou lote): fica com o Felipe"
  if (p.nivel === "A" || p.nivel === "B" || p.nivel === "C") return `cliente nível ${p.nivel}: fica com o Felipe`
  return null
}

// O cliente está esperando resposta? Falso para "vou conversar com o sócio", "te aviso", "ok", "obrigado", "vou fechar com vcs".
// Pergunta (?) ou pedido direto contam como espera. Na dúvida, falso quando bate com um desses avisos.
const SEM_ESPERA = /\b(vou (conversar|falar|ver|ver aqui|pensar|combinar|fechar|confirmar|avisar|ligar)|te (aviso|falo|retorno|chamo)|j[aá] (te )?(aviso|falo|retorno)|depois (eu )?(te )?(falo|aviso|retorno)|combinado|fechado|ok|blz|beleza|valeu|obrigad[oa]|show|top|joia|tranquilo)\b/i
export function clienteEstaEsperando(texto: string | null | undefined): boolean {
  const t = (texto ?? "").trim()
  if (!t) return false
  if (t.includes("?")) return true
  return !SEM_ESPERA.test(t)
}

// Resposta "atrasada" em conversa em que o Felipe escreveu nas últimas 24 h: só entra se a última mensagem é do
// cliente e ele está esperando resposta. Última nossa ou cliente sem esperar: o agente não entra.
export function atrasadaNaConversaDoFelipe(p: { voceEscreveu24h: boolean; ultimaEhNossa: boolean; textoUltimaDoCliente: string | null }): string | null {
  if (!p.voceEscreveu24h) return null
  if (p.ultimaEhNossa) return "conversa sua (você escreveu nas últimas 24 h) e a última mensagem é nossa"
  if (!clienteEstaEsperando(p.textoUltimaDoCliente)) return "conversa sua (você escreveu nas últimas 24 h) e o cliente não está esperando resposta"
  return null
}
