// Extrato e saldo do Asaas para a aba Banco. SÓ LEITURA (GET): nada de cobrar, estornar ou transferir.
// O id da transação no banco é "asaas:<id da transação do extrato>" (o webhook das cobranças usa "asaas:<id da cobrança>"
// no pagamento do pedido: são coisas diferentes, o vínculo é feito pelo paymentId).
import { asaas, lerReferencia } from "./asaas"
import type { TxBanco, SugestaoBanco } from "./banco"

export const CONTA_ASAAS = "asaas"
export const NOME_ASAAS = "Asaas"

export type TxAsaas = { id: string; value: number; type?: string; date: string; description?: string | null; paymentId?: string | null; transferId?: string | null; balance?: number }
type Pagina = { hasMore?: boolean; totalCount?: number; data?: TxAsaas[] }

const POR_PAGINA = 100
const MAX_PAGINAS = 50   // teto de segurança: 5.000 transações por sincronização

export const diasAtras = (hoje: string, dias: number) => { const d = new Date(`${hoje}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - dias); return d.toISOString().slice(0, 10) }
export const ehTaxa = (t: TxAsaas) => /FEE/i.test(t.type ?? "")

// Extrato a partir de `desde`, paginado com offset/limit=100. Erro do Asaas devolve o motivo (não lança).
export async function extratoAsaas(desde: string): Promise<{ ok: true; lista: TxAsaas[] } | { ok: false; erro: string }> {
  const lista: TxAsaas[] = []
  for (let p = 0; p < MAX_PAGINAS; p++) {
    const r = await asaas<Pagina>(`/financialTransactions?startDate=${desde}&offset=${p * POR_PAGINA}&limit=${POR_PAGINA}`)
    if (!r.ok || !r.corpo) return { ok: false, erro: r.status ? `Asaas respondeu ${r.status} no extrato.` : "Sem conexão com o Asaas." }
    lista.push(...(r.corpo.data ?? []))
    if (!r.corpo.hasMore || !(r.corpo.data ?? []).length) break
  }
  return { ok: true, lista }
}

export async function saldoAsaas(): Promise<number | null> {
  const r = await asaas<{ balance?: number }>("/finance/balance")
  return r.ok && typeof r.corpo?.balance === "number" ? r.corpo.balance : null
}

// valor sempre positivo e o sentido em `tipo` (como na Pluggy/Openi): entrada = valor > 0; saída e taxa = valor < 0
export function daAsaas(t: TxAsaas): Omit<TxBanco, "estado" | "lancamento_ids" | "sugestao" | "historico"> | null {
  const v = Number(t.value)
  const data = String(t.date ?? "").slice(0, 10)
  if (!t.id || !Number.isFinite(v) || v === 0 || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return null
  const saida = v < 0 || ehTaxa(t)
  return {
    id: `asaas:${t.id}`, conta_id: CONTA_ASAAS, conta_nome: NOME_ASAAS, data, valor: Math.abs(v), tipo: saida ? "saida" : "entrada",
    descricao: (t.description ?? "").trim() || (ehTaxa(t) ? "Taxa do Asaas" : "Movimento do Asaas"),
    contraparte_nome: null, contraparte_doc: null, categoria_pluggy: t.type ?? null,
  }
}

// Sugestão de nascença: cobrança do Digital → vincular ao lançamento do pedido (nunca receita nova, para não contar duas vezes);
// taxa → despesa "tarifa bancária" (só sugestão). Devolve undefined quando não há pista (segue o fluxo normal) e
// "falhou" quando a cobrança não pôde ser lida (a transação espera a próxima sincronização, para não virar receita duplicada).
export async function sugestaoAsaas(t: TxAsaas, m: { valor: number; data: string }): Promise<SugestaoBanco | undefined | "falhou"> {
  if (ehTaxa(t)) return {
    acao: "criar", origem: "regra", motivo: "taxa do Asaas: tarifa bancária (confira antes de lançar)",
    lancamentos: [{ tipo: "despesa", categoria: "outros", descricao: `Tarifa bancária — Asaas${t.description ? ` (${t.description.trim()})` : ""}`, valor: m.valor, status: "pago", dataVencimento: m.data, dataPagamento: m.data, formaPagamento: "conta" }],
  }
  if (!t.paymentId || Number(t.value) <= 0) return undefined
  const r = await asaas<{ externalReference?: string | null }>(`/payments/${t.paymentId}`)
  if (!r.ok || !r.corpo) return "falhou"
  const ref = lerReferencia(r.corpo.externalReference)
  if (!ref) return undefined   // cobrança que não é do Digital
  return { acao: "vincular", lancamentoId: `dig-${ref.id}-${ref.parte}`, motivo: `cobrança do Digital ${ref.id} (${ref.parte}) paga pelo Asaas` }
}
