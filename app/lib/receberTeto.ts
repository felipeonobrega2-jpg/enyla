// A receber nunca passa do saldo do pedido (#361). Funções puras, sem banco.
// Regra: receita pendente de um pedido conta, no máximo, valor + sobras − recebido; o que passa disso é fantasma.
import type { LancamentoFinanceiro } from "../types"
import type { Pedido } from "./negocio"

/** Marca gravada no obs ao emitir link Pix: a trava de vencido não depende só da categoria. */
export const MARCA_LINK_PIX = "[link-pix]"

/** Link Pix = meio de cobrança, não dívida. Vale a categoria, a marca no obs ou a descrição de origem ("PIX · Lote X"). */
export const ehLinkPix = (l: Pick<LancamentoFinanceiro, "categoria" | "descricao" | "obs">) =>
  l.categoria === "pix_link" || (l.obs ?? "").includes(MARCA_LINK_PIX) || /^PIX · Lote /.test(l.descricao ?? "")

/** Valor que cada receita pendente dos pedidos pode contar: cobranças ordenadas por vencimento ocupam o saldo; o resto vale 0. */
export function valoresPendentesContaveis(pedidos: Pedido[], hojeIso: string): Map<string, number> {
  const m = new Map<string, number>()
  for (const p of pedidos) {
    let resto = Math.max(0, p.aReceber)
    const pendentes = p.receitas.filter(l => l.status !== "pago").sort((a, b) => a.dataVencimento.localeCompare(b.dataVencimento))
    for (const l of pendentes) {
      const fora = p.sobrasQuitadas.includes(l.id) || (ehLinkPix(l) && l.dataVencimento < hojeIso)
      const v = fora ? 0 : Math.min(l.valor, resto)
      m.set(l.id, v)
      resto -= v
    }
  }
  return m
}

/** Pendente que ainda conta como a receber dentro do teto do pedido (solta, fora do mapa, vale o filtro normal). */
export const valorContavel = (l: LancamentoFinanceiro, teto?: ReadonlyMap<string, number>) => teto?.get(l.id) ?? l.valor

type CardMin = { id: string; numero: string; coluna: number; preco: number }

/** Folga para uma nova receita pendente: valor + sobras − pago − outras pendentes. Só calcula se há card ganho (1 a 9). */
export function folgaDoPedido(cards: CardMin[], lancs: LancamentoFinanceiro[], hojeIso: string, ignorarId?: string): number | null {
  const ganhos = cards.filter(c => c.coluna >= 1 && c.coluna <= 9)
  if (!ganhos.length) return null
  const rec = lancs.filter(l => l.tipo === "receita" && l.id !== ignorarId && !l.estornadoEm && l.formaPagamento !== "conta")
  const pago = rec.filter(l => l.status === "pago").reduce((s, l) => s + l.valor, 0)
  const sobras = rec.filter(l => l.categoria === "sobra").reduce((s, l) => s + l.valor, 0)
  const pendentes = rec.filter(l => l.status !== "pago" && l.categoria !== "sobra" && !(ehLinkPix(l) && l.dataVencimento < hojeIso)).reduce((s, l) => s + l.valor, 0)
  return ganhos.reduce((s, c) => s + c.preco, 0) + sobras - pago - pendentes
}

/** Pedido perdido por inteiro: todos os cards do lote (ou o próprio card) em Perdido (10). */
export const pedidoTodoPerdido = (cards: { coluna: number }[]) => cards.length > 0 && cards.every(c => c.coluna === 10)
