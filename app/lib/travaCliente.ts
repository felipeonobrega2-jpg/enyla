// Trava de cliente fechado (issue #396, 16/12/2026): conversa ligada a um card com data de fechamento ou lote, ou
// contato que já é cliente (nível A, B ou C), não recebe mensagem automática de venda, follow-up, retomada nem nova
// escolha de proposta. No máximo vira aviso no registro do agente, para o Felipe decidir.
// Caso que gerou a regra: Claudeson (Dyamond Pharma), card ORC-2026-332 fechado em 15/12, lote CLA-001. Às 00h40 o
// agente (resposta atrasada, "Ninguém sem resposta") reabriu a escolha de um pedido já fechado. As mensagens do
// fechamento ainda não estavam no sistema (queda do WhatsApp), então a trava olha o card e o cadastro, não o texto.

export type CardFechamento = { numero?: string | null; coluna: number; loteId?: string | null; dataFechamento?: string | null }

// Número do primeiro card do cliente que já está fechado (dataFechamento ou lote). Card perdido não conta.
export function cardFechadoDoCliente(cards: CardFechamento[], colunaPerdido: number): string | null {
  const c = cards.find(k => k.coluna !== colunaPerdido && (!!k.dataFechamento || !!k.loteId))
  return c ? (c.numero ?? "sem número") : null
}

export function motivoTravaCliente(p: { cardFechado: string | null; nivel?: string | null }): string | null {
  if (p.cardFechado) return `pedido já fechado (card ${p.cardFechado}): fica com o Felipe, o agente não manda venda nem follow-up`
  if (p.nivel === "A" || p.nivel === "B" || p.nivel === "C") return `cliente nível ${p.nivel}: fica com o Felipe, o agente não manda venda nem follow-up`
  return null
}

// O cliente está esperando resposta? Só se a última mensagem é dele e traz pergunta. "Vou fechar com vcs", "vou
// conversar com o cumpadre", "ok", "obrigado" não pedem resposta.
const PEDE_RESPOSTA = /\?|\b(quanto|qual|quais|quando|como|onde|pode|podem|consegue|conseguem|tem como|me (manda|envia|passa|fala|diz))\b/i
export function clienteEsperaResposta(mensagens: { from_me: boolean; corpo: string | null }[]): boolean {
  const ult = mensagens[mensagens.length - 1]
  if (!ult || ult.from_me) return false
  const seguidas: string[] = []
  for (let i = mensagens.length - 1; i >= 0 && !mensagens[i].from_me; i--) seguidas.push(mensagens[i].corpo ?? "")
  return seguidas.some(t => PEDE_RESPOSTA.test(t))
}
