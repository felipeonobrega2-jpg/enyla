// #361: pedido Digital cancelado não deixa a receber fantasma no livro. Só estorno lógico (a linha fica); receita paga não é tocada.
import { supabase } from "./supabase"
import { estornarLogico } from "./lancamentoExterno"

type Linha = { id: string; tipo?: string; status?: string; estornadoEm?: string | null }

export async function estornarReceitasPendentesDigital(pedidoId: string): Promise<{ estornados: number }> {
  const ids = [`dig-${pedidoId}-sinal`, `dig-${pedidoId}-restante`]
  const { data } = await supabase.from("LancamentoFinanceiro").select("*").in("id", ids)
  let n = 0
  for (const l of (data ?? []) as Linha[]) {
    if (l.tipo !== "receita" || l.status === "pago" || l.estornadoEm) continue
    if ((await estornarLogico(l.id, "sistema", "pedido Digital cancelado")).ok) n++
  }
  return { estornados: n }
}
