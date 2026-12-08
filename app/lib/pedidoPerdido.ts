// #361: pedido perdido não deixa a receber fantasma, e a receita pendente nova respeita o saldo do pedido.
// Só estorno lógico (estornarLogico): a linha fica no livro e dá para desfazer. Nada é apagado.
import { supabase } from "./supabase"
import { estornarLogico } from "./lancamentoExterno"
import { ehLinkPix, folgaDoPedido, pedidoTodoPerdido } from "./receberTeto"
import { COL_PERDIDO } from "../types"
import type { LancamentoFinanceiro } from "../types"

type Linha = LancamentoFinanceiro & { cardNumero?: string | null }
const hojeIso = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" })

async function lancamentosDe(cardIds: string[], numeros: string[], loteId?: string | null): Promise<Linha[]> {
  const porId = new Map<string, Linha>()
  const juntar = (d: unknown) => { for (const l of (d ?? []) as Linha[]) porId.set(l.id, l) }
  if (cardIds.length) juntar((await supabase.from("LancamentoFinanceiro").select("*").in("cardId", cardIds)).data)
  if (numeros.length) juntar((await supabase.from("LancamentoFinanceiro").select("*").in("cardNumero", numeros)).data)
  if (loteId) juntar((await supabase.from("LancamentoFinanceiro").select("*").eq("loteId", loteId)).data)
  return [...porId.values()]
}

export type ResultadoPerdido = { estornados: number; aviso?: string }

/**
 * Depois de um card ir para Perdido: se o pedido (lote, ou o próprio card) ficou todo perdido, estorna sozinho
 * as receitas pendentes dele. Se algum card do lote segue ganho, não mexe e devolve um aviso com o que está em aberto.
 */
export async function tratarPedidoPerdido(cardId: string): Promise<ResultadoPerdido> {
  const { data: c } = await supabase.from("KanbanCard").select("id, numero, coluna, loteId, loteNumero, preco").eq("id", cardId).maybeSingle()
  const card = c as { id: string; numero: string; coluna: number; loteId?: string | null; loteNumero?: string | null; preco: number } | null
  if (!card || card.coluna !== COL_PERDIDO) return { estornados: 0 }
  let cards = [card]
  if (card.loteId) {
    const { data } = await supabase.from("KanbanCard").select("id, numero, coluna, preco").eq("loteId", card.loteId)
    if (data?.length) cards = data as typeof cards
  }
  const lancs = await lancamentosDe(cards.map(x => x.id), cards.map(x => x.numero), card.loteId)
  const abertas = lancs.filter(l => l.tipo === "receita" && l.status !== "pago" && !l.estornadoEm && l.formaPagamento !== "conta")
  if (!abertas.length) return { estornados: 0 }
  if (!pedidoTodoPerdido(cards)) {
    const total = abertas.reduce((s, l) => s + l.valor, 0)
    return { estornados: 0, aviso: `${card.loteNumero ?? card.numero} ainda tem card ganho: ${abertas.length} a receber em aberto (${brl(total)}) não foram estornados. Confira: ${abertas.map(l => `${l.descricao} ${brl(l.valor)}`).join("; ")}.` }
  }
  let n = 0
  for (const l of abertas) if ((await estornarLogico(l.id, "sistema", "pedido perdido/cancelado")).ok) n++
  return { estornados: n, ...(n ? { aviso: `${n} a receber de ${card.loteNumero ?? card.numero} estornado${n > 1 ? "s" : ""} (pedido perdido).` } : {}) }
}

export type Avaliacao = { acao: "gravar"; valor: number; aviso?: string } | { acao: "ignorar"; motivo: string } | { acao: "recusar"; motivo: string }

/** Antes de gravar uma receita pendente: link Pix sem pedido fechado não entra no livro; o resto não passa do saldo. */
export async function avaliarReceitaPendente(l: { id?: string; tipo?: string; status?: string; valor?: number; categoria?: string | null; descricao?: string; obs?: string | null; formaPagamento?: string | null; cardId?: string | null; cardNumero?: string | null; loteId?: string | null }): Promise<Avaliacao> {
  const valor = Number(l.valor)
  if (l.tipo !== "receita" || l.status === "pago" || l.categoria === "sobra" || l.formaPagamento === "conta" || !(valor > 0)) return { acao: "gravar", valor }
  const link = ehLinkPix({ categoria: l.categoria ?? undefined, descricao: l.descricao ?? "", obs: l.obs ?? undefined })
  const cardsMap = new Map<string, { id: string; numero: string; coluna: number; preco: number }>()
  const juntar = (d: unknown) => { for (const x of (d ?? []) as { id: string; numero: string; coluna: number; preco: number }[]) cardsMap.set(x.id, x) }
  const campos = "id, numero, coluna, preco"
  if (l.cardId) juntar((await supabase.from("KanbanCard").select(campos).eq("id", l.cardId)).data)
  if (l.loteId) juntar((await supabase.from("KanbanCard").select(campos).eq("loteId", l.loteId)).data)
  if (!cardsMap.size && l.cardNumero) juntar((await supabase.from("KanbanCard").select(campos).eq("numero", l.cardNumero)).data)
  const cards = [...cardsMap.values()]
  const lancs = cards.length ? await lancamentosDe(cards.map(x => x.id), cards.map(x => x.numero), l.loteId) : []
  const folga = folgaDoPedido(cards, lancs, hojeIso(), l.id)
  if (folga === null) return link ? { acao: "ignorar", motivo: "Link Pix gerado, mas o pedido ainda não está fechado: não entra no a receber." } : { acao: "gravar", valor }
  if (folga <= 0.5) return link ? { acao: "ignorar", motivo: "O pedido já está quitado ou coberto por outras cobranças: o link não entra no a receber." } : { acao: "recusar", motivo: "O a receber deste pedido já cobre o saldo (valor + sobras − recebido). Nada a lançar." }
  if (valor > folga + 0.005) return { acao: "gravar", valor: Math.round(folga * 100) / 100, aviso: `Valor limitado a ${brl(folga)}: é o que falta no pedido.` }
  return { acao: "gravar", valor }
}
