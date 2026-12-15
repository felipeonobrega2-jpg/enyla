// Dinheiro do digital no Financeiro, como LINHA SEPARADA (unidade "digital"): a margem do Offset não se mistura.
// Cada pedido gera até 4 lançamentos (o restante pendente vira recebido quando cai), com id fixo (sincronizar de novo não duplica):
//   sinal recebido (receita) · restante recebido (receita) · custo da Villa (despesa; paga no acerto da semana)
// O Pix que o sistema achou no extrato já fica conciliado com o lançamento.
import type { LancamentoFinanceiro } from "../types"
import { SEM_VENCIMENTO } from "./receberDigital"

type Pedido = {
  id: string; nome: string | null; status: string; teste?: boolean; custo: number; sinal: number; restante?: number; total: number
  sinalPagoEm?: string; restantePagoEm?: string; villaEnviadoEm?: string; acertadoEm?: string
  prontoEm?: string
  pagamento?: { txId: string; valor: number; data: string } | null; pagamentoFinal?: { txId: string; valor: number; data: string } | null
}
export type LancamentoDigital = LancamentoFinanceiro & { unidade: "digital"; txBanco?: string | null }

const dia = (iso?: string | null) => (iso ?? "").slice(0, 10)
// Acerto com a Villa é toda segunda: o custo vence na segunda seguinte ao envio
export const segundaDoAcerto = (iso: string) => {
  const d = new Date(dia(iso) + "T12:00:00Z"); const falta = ((8 - d.getUTCDay()) % 7) || 7
  d.setUTCDate(d.getUTCDate() + falta); return d.toISOString().slice(0, 10)
}
const forma = (txId?: string | null): LancamentoFinanceiro["formaPagamento"] => /^infinitepay:/.test(txId ?? "") ? "cartao_credito" : "pix"
const doBanco = (txId?: string | null) => txId && !/^(infinitepay|asaas):/.test(txId) ? txId : null

export function lancamentosDoPedido(p: Pedido, criadoEm = new Date().toLocaleString("pt-BR")): LancamentoDigital[] {
  if (p.teste) return []
  const nome = p.nome ?? "Cliente"
  const base = { nomeCliente: nome, unidade: "digital" as const, criadoEm }
  const out: LancamentoDigital[] = []
  if (p.sinalPagoEm) out.push({ ...base, id: `dig-${p.id}-sinal`, tipo: "receita", categoria: "sinal", descricao: `Sinal ${p.id} — ${nome}`,
    valor: p.pagamento?.valor ?? p.sinal, dataVencimento: dia(p.sinalPagoEm), dataPagamento: dia(p.pagamento?.data ?? p.sinalPagoEm), status: "pago",
    formaPagamento: forma(p.pagamento?.txId), obs: `digital:${p.id}:sinal`, txBanco: doBanco(p.pagamento?.txId) })
  if (p.restantePagoEm) out.push({ ...base, id: `dig-${p.id}-restante`, tipo: "receita", categoria: "saldo-final", descricao: `Restante ${p.id} — ${nome}`,
    valor: p.pagamentoFinal?.valor ?? p.restante ?? Math.max(0, p.total - p.sinal), dataVencimento: dia(p.restantePagoEm), dataPagamento: dia(p.pagamentoFinal?.data ?? p.restantePagoEm), status: "pago",
    formaPagamento: forma(p.pagamentoFinal?.txId), obs: `digital:${p.id}:restante`, txBanco: doBanco(p.pagamentoFinal?.txId) })
  // Saldo pendente: o sinal caiu e o restante não. Só vence quando o material fica pronto (antes disso, sem vencimento = não atrasa)
  if (p.sinalPagoEm && !p.restantePagoEm && p.status !== "cancelado") {
    const valor = p.restante ?? Math.max(0, p.total - p.sinal)
    if (valor > 0) out.push({ ...base, id: `dig-${p.id}-restante`, tipo: "receita", categoria: "saldo-final", descricao: `Restante ${p.id} — ${nome}`,
      valor, dataVencimento: p.prontoEm ? dia(p.prontoEm) : SEM_VENCIMENTO, status: "pendente", obs: `digital:${p.id}:restante` })
  }
  if (p.villaEnviadoEm && p.status !== "cancelado" && p.custo > 0) out.push({ ...base, id: `dig-${p.id}-villa`, tipo: "despesa", categoria: "fornecedor", descricao: `Villa · ${p.id} — ${nome}`,
    valor: p.custo, dataVencimento: segundaDoAcerto(p.villaEnviadoEm), ...(p.acertadoEm ? { dataPagamento: dia(p.acertadoEm) } : {}), status: p.acertadoEm ? "pago" : "pendente",
    obs: `digital:${p.id}:villa` })
  return out
}
// O que mudou num lançamento que já existe (só os campos que o digital controla)
export const mudou = (a: Partial<LancamentoFinanceiro>, b: Partial<LancamentoFinanceiro>) =>
  a.valor !== b.valor || a.status !== b.status || (a.dataPagamento ?? null) !== (b.dataPagamento ?? null)
  // vencimento do saldo muda quando o material fica pronto (e deixa de ser a data-sentinela quando é pago)
  || (b.categoria === "saldo-final" && (a.dataVencimento ?? null) !== (b.dataVencimento ?? null))

const ehRestante = (id: string) => /^dig-.+-restante$/.test(id)

/** Restante com Pix vinculado a uma linha do extrato (aba Banco) é pago: o status do pedido/Asaas ("aguardando pagamento") não sobrescreve.
 *  `vinculos`: lancamentoId → data da transação do banco. Só leitura; não mexe na cobrança do Asaas. */
export function restanteVinculadoVaiPago<T extends LancamentoFinanceiro>(l: T, vinculos: Map<string, string | null>): T {
  if (!ehRestante(l.id) || l.status === "pago" || !vinculos.has(l.id)) return l
  const data = (vinculos.get(l.id) ?? "").slice(0, 10) || new Date().toISOString().slice(0, 10)
  return { ...l, status: "pago", dataPagamento: data, dataVencimento: data }
}

/** Edição manual para pago (porta ou tela) não é revertida pela sincronização: pago existente nunca volta a pendente aqui. */
export const reverteriaPago = (existente: Partial<LancamentoFinanceiro>, desejado: Partial<LancamentoFinanceiro>) =>
  existente.status === "pago" && desejado.status !== "pago"

// Servidor: cria o que falta, atualiza o que mudou (custo da Villa acertado) e concilia o Pix com o banco
export async function sincronizarDigitalNoFinanceiro(): Promise<{ criados: number; atualizados: number; conciliados: number } | string> {
  const { supabase } = await import("./supabase")
  const { lerTodosLancamentos } = await import("./lancamentosServidor")
  const { lerConfig } = await import("./configAtomica")
  const cfg = await lerConfig<{ pedidosDigitais?: Pedido[] }>()
  const { vinculosDoBanco } = await import("./digitalReceber")
  const { data: vincs } = await supabase.from("banco_transacoes").select("lancamento_ids, data").not("lancamento_ids", "is", null).limit(5000)
  const vinculos = vinculosDoBanco((vincs ?? []) as { lancamento_ids: string[] | null; data?: string | null }[])
  const desejados = (cfg.pedidosDigitais ?? []).flatMap(p => lancamentosDoPedido(p)).map(l => restanteVinculadoVaiPago(l, vinculos))
  if (!desejados.length) return { criados: 0, atualizados: 0, conciliados: 0 }
  let existentes: Partial<LancamentoFinanceiro>[]
  try {
    existentes = await lerTodosLancamentos<Partial<LancamentoFinanceiro>>({ colunas: "id, valor, status, dataPagamento, dataVencimento", filtros: q => q.like("id", "dig-%") })
  } catch (e) { return `erro: ${e instanceof Error ? e.message : String(e)}` }
  const ja = new Map(existentes.map(e => [e.id as string, e as Partial<LancamentoFinanceiro>]))
  let criados = 0, atualizados = 0, conciliados = 0
  for (const l of desejados) {
    const { txBanco, ...linha } = l
    const e = ja.get(l.id)
    if (!e) {
      const { error: er } = await supabase.from("LancamentoFinanceiro").insert(linha)
      if (er) return `erro ao lançar ${l.id}: ${er.message}`
      criados++
    } else if (!reverteriaPago(e, l) && mudou(e, l)) {
      await supabase.from("LancamentoFinanceiro").update({ valor: l.valor, status: l.status, dataPagamento: l.dataPagamento ?? null, ...(l.categoria === "saldo-final" ? { dataVencimento: l.dataVencimento } : {}) }).eq("id", l.id)
      atualizados++
    }
    // Pix achado no extrato: o movimento do banco fica conciliado com este lançamento
    if (txBanco) {
      const { data: tx } = await supabase.from("banco_transacoes").select("id, lancamento_ids").eq("id", txBanco).maybeSingle()
      const ids = (tx?.lancamento_ids as string[] | null) ?? []
      if (tx && !ids.includes(l.id) && !ids.length) {
        await supabase.from("banco_transacoes").update({ lancamento_ids: [l.id], estado: "vinculada" }).eq("id", txBanco)
        conciliados++
      }
    }
  }
  return { criados, atualizados, conciliados }
}
