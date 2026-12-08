// Leitura de produção da porta externa (?o=detalhe&area=producao), paginada. SÓ LÊ: não grava nada.
// A lista é montada na hora, completa, SEM o teto de 7.000 caracteres do prompt do chat (esse segue em detalheProducao/comDigital).
// Cada pedido sai inteiro: o corte é sempre ENTRE pedidos. Nada é omitido: somando as páginas, todos os pedidos aparecem.
import type { Passagem } from "./etapasProducao"
import type { PedidoDigitalProducao } from "./digitalProducao"

export const TETO_PAGINA_PRODUCAO = 7000

type Offset = { acimaDoNormal: boolean; diasUteisNaEtapa: number | null; etapas?: Passagem[] } & Record<string, unknown>
type Item = { tipo: "offset"; p: Offset } | { tipo: "digital"; p: PedidoDigitalProducao }

export const AJUDA_PRODUCAO = "?o=detalhe&area=producao é paginado (só leitura, nada é cortado nem omitido): &pagina=N (começa em 1, padrão 1; fora de 1..totalPaginas volta 400) devolve pagina, totalPaginas, totalItens (Offset + Digital), totalOffset, totalDigital, prazoMedioPorEtapa, pedidos (Offset desta página, cada pedido inteiro, com o histórico em etapas) e digital.pedidos (Digital desta página). Ordem: Offset acimaDoNormal primeiro, depois por diasUteisNaEtapa decrescente; depois os Digital (mais parados primeiro). Até ~7.000 caracteres por página; some todas as páginas para ter tudo. Etapas do Offset que entram: só as de produção, colunas 2 a 8 do kanban (Arte, Aprovação, Fila, Impressão, Verniz, Acabamento e Expedição). Ficam de fora, de propósito (pedido do COO): Orçamento (0), Fechado (1) e Entregue (9). Digital: sinal_pago, arte e producao (teste fora). Mesmo conteúdo para todas as chaves"

const dias = (x: number | null | undefined) => x ?? -1

/** Offset: acimaDoNormal primeiro, depois diasUteisNaEtapa decrescente (sem data de entrada por último). Digital: mais parados primeiro. */
export function ordenarProducao(offset: Offset[], digital: PedidoDigitalProducao[]): Item[] {
  const o = [...offset].sort((a, b) => Number(b.acimaDoNormal) - Number(a.acimaDoNormal) || dias(b.diasUteisNaEtapa) - dias(a.diasUteisNaEtapa))
  const d = [...digital].sort((a, b) => dias(b.diasUteisNaEtapa) - dias(a.diasUteisNaEtapa))
  return [...o.map<Item>(p => ({ tipo: "offset", p })), ...d.map<Item>(p => ({ tipo: "digital", p }))]
}

/** Páginas de até `teto` caracteres (JSON dos pedidos). Um pedido maior que o teto fica sozinho, inteiro. */
export function paginarProducao(itens: Item[], teto = TETO_PAGINA_PRODUCAO): Item[][] {
  const paginas: Item[][] = []
  let atual: Item[] = [], tam = 2
  for (const it of itens) {
    const n = JSON.stringify(it.p).length + 1
    if (atual.length && tam + n > teto) { paginas.push(atual); atual = []; tam = 2 }
    atual.push(it); tam += n
  }
  if (atual.length) paginas.push(atual)
  return paginas
}

export function lerProducao(base: { medio: Record<string, number>; pedidos: Offset[]; digitais: PedidoDigitalProducao[] }, q: { pagina: string | null }, teto = TETO_PAGINA_PRODUCAO): { status: number; corpo: Record<string, unknown> } {
  const todos = ordenarProducao(base.pedidos, base.digitais)
  const paginas = paginarProducao(todos, teto)
  const totalPaginas = Math.max(paginas.length, 1)
  const bruto = q.pagina ?? "1"
  const pagina = /^\d+$/.test(bruto.trim()) ? Number(bruto) : NaN
  const resumo = { totalItens: todos.length, totalOffset: base.pedidos.length, totalDigital: base.digitais.length }
  if (!Number.isInteger(pagina) || pagina < 1 || pagina > totalPaginas)
    return { status: 400, corpo: { erro: `pagina inválida: ${bruto}. Use um número de 1 a ${totalPaginas} (totalItens: ${todos.length}).`, totalPaginas, ...resumo } }
  const itens = paginas[pagina - 1] ?? []
  return { status: 200, corpo: { area: "producao", pagina, totalPaginas, ...resumo, prazoMedioPorEtapa: base.medio,
    pedidos: itens.filter(i => i.tipo === "offset").map(i => i.p), digital: { pedidos: itens.filter(i => i.tipo === "digital").map(i => i.p) } } }
}
