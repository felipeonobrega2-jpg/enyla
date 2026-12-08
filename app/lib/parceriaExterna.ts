// Ação corrigir_parceria da porta externa (SÓ a chave do CFO; liberado pelo Felipe em 30/11). Corrige negócios da tela
// Parcerias (tabela NegocioParceiro): valores de um ganho (venda/custo/margem), cancelamento lógico de um negócio e o valor
// de uma comissão. Nunca apaga linha, não mexe em cobrança nem pagamento (status pago/pendente fica como está) e não manda
// mensagem a ninguém. Cada correção grava auditoria em AppConfig.correcoesParcerias: antes, depois, quem, quando e motivo.
// Nada de valor nem de motivo vai para o log.
import { randomUUID } from "crypto"
import { supabase } from "./supabase"
import { lerCampos, mudarConfig } from "./configAtomica"

export const PODE_CORRIGIR_PARCERIA = ["cfo"]
export const OPERACOES_PARCERIA = ["valores", "cancelar", "comissao"] as const
type Operacao = typeof OPERACOES_PARCERIA[number]
const MAX_AUDITORIA = 1000

export type CorrecaoParceria = {
  id: string; em: string; por: string; operacao: Operacao; negocioId: string; motivo: string
  antes: Record<string, unknown>; depois: Record<string, unknown>
}
type Negocio = { id: string; tipo: string; status: string; valorVenda: number; valorCusto: number | null; comissaoPerc: number; comissaoValor: number; obs: string | null }
type Resposta = { status: number; corpo: Record<string, unknown> }

export const AJUDA_CORRIGIR_PARCERIA = {
  "POST {acao:'corrigir_parceria', operacao:'valores', id, motivo, valorVenda?, valorCusto?, margem?}": "SÓ A CHAVE DO CFO (as outras recebem 403). Corrige um ganho da tela Parcerias (tipo 'ganho'). Mande valorVenda e/ou valorCusto (reais, venda > 0, custo >= 0); a margem (comissaoValor) é sempre venda - custo e o percentual é margem/custo, como na tela. margem é opcional e só confere: se não bater com venda - custo, 400",
  "POST {acao:'corrigir_parceria', operacao:'cancelar', id, motivo}": "SÓ A CHAVE DO CFO. Cancela um negócio (status 'cancelado'); a linha NUNCA é apagada e sai das somas da tela. Já cancelado: 409",
  "POST {acao:'corrigir_parceria', operacao:'comissao', id, motivo, comissaoValor, comissaoPerc?, valorVenda?}": "SÓ A CHAVE DO CFO. Corrige o valor de uma comissão (tipo 'comissao'). comissaoValor > 0 obrigatório; sem comissaoPerc, o percentual é recalculado sobre a venda (valorVenda novo, se mandar, ou o atual)",
  "corrigir_parceria: regras comuns": "id do negócio (texto) e motivo (5 a 300 caracteres) obrigatórios. valorAtual opcional: o comissaoValor que você espera encontrar; se o registro mudou, 409 e nada é gravado. Não mexe em pago/pendente, não cobra, não paga e não manda mensagem. Cada correção fica auditada (antes, depois, cfo, data, motivo): leia em ?o=correcoes_parceria&id=&limite=. Resposta: { ok, resultado, correcao }",
}
export const AJUDA_CORRECOES_PARCERIA = "SÓ A CHAVE DO CFO (as outras recebem 403). Auditoria das correções feitas por corrigir_parceria, mais nova primeiro: id, em, por, operacao, negocioId, motivo, antes, depois. id= filtra por negócio; limite= (padrão 50, máx. 1000)"

const r2 = (n: number) => Math.round(n * 100) / 100
const r1 = (n: number) => Math.round(n * 10) / 10
const num = (v: unknown) => typeof v === "number" && Number.isFinite(v)
const n = (v: unknown) => (v == null ? null : Number(v))
const erro = (status: number, e: string): Resposta => ({ status, corpo: { erro: e } })

export function lerCorpo(b: Record<string, unknown>): { ok: true; op: Operacao; id: string; motivo: string } | { ok: false; erro: string } {
  if (!OPERACOES_PARCERIA.includes(b.operacao as Operacao)) return { ok: false, erro: "operacao: valores, cancelar ou comissao." }
  const id = typeof b.id === "string" || typeof b.id === "number" ? String(b.id).trim() : ""
  if (!id || id.length > 64) return { ok: false, erro: "id: o id do negócio (texto), obrigatório." }
  const motivo = typeof b.motivo === "string" ? b.motivo.trim() : ""
  if (motivo.length < 5 || motivo.length > 300) return { ok: false, erro: "motivo: obrigatório, de 5 a 300 caracteres." }
  if (b.valorAtual !== undefined && !num(b.valorAtual)) return { ok: false, erro: "valorAtual: número em reais." }
  return { ok: true, op: b.operacao as Operacao, id, motivo }
}

// Calcula o que muda. Não toca no banco: devolve as colunas novas ou o erro.
export function calcularMudanca(op: Operacao, atual: Negocio, b: Record<string, unknown>): { ok: true; mudar: Record<string, unknown> } | { ok: false; status: number; erro: string } {
  if (op === "cancelar") {
    if (atual.status === "cancelado") return { ok: false, status: 409, erro: "Esse negócio já está cancelado." }
    return { ok: true, mudar: { status: "cancelado" } }
  }
  if (atual.status === "cancelado") return { ok: false, status: 409, erro: "Negócio cancelado: não corrijo valores." }
  if (op === "valores") {
    if (atual.tipo !== "ganho") return { ok: false, status: 400, erro: "valores é para negócio do tipo ganho; comissão usa operacao 'comissao'." }
    if (b.valorVenda === undefined && b.valorCusto === undefined) return { ok: false, status: 400, erro: "Mande valorVenda e/ou valorCusto." }
    if (b.valorVenda !== undefined && (!num(b.valorVenda) || (b.valorVenda as number) <= 0)) return { ok: false, status: 400, erro: "valorVenda: número maior que zero, em reais." }
    if (b.valorCusto !== undefined && (!num(b.valorCusto) || (b.valorCusto as number) < 0)) return { ok: false, status: 400, erro: "valorCusto: número maior ou igual a zero, em reais." }
    if (b.margem !== undefined && !num(b.margem)) return { ok: false, status: 400, erro: "margem: número em reais." }
    const venda = r2(b.valorVenda !== undefined ? b.valorVenda as number : atual.valorVenda)
    const custo = r2(b.valorCusto !== undefined ? b.valorCusto as number : atual.valorCusto ?? 0)
    const margem = r2(venda - custo)
    if (b.margem !== undefined && Math.abs((b.margem as number) - margem) > 0.009) return { ok: false, status: 400, erro: `margem não bate: venda - custo dá ${margem}.` }
    return { ok: true, mudar: { valorVenda: venda, valorCusto: custo, comissaoValor: margem, comissaoPerc: custo > 0 ? r1(margem / custo * 100) : 0 } }
  }
  if (atual.tipo !== "comissao") return { ok: false, status: 400, erro: "comissao é para negócio do tipo comissao; ganho usa operacao 'valores'." }
  if (!num(b.comissaoValor) || (b.comissaoValor as number) <= 0) return { ok: false, status: 400, erro: "comissaoValor: número maior que zero, em reais." }
  if (b.valorVenda !== undefined && (!num(b.valorVenda) || (b.valorVenda as number) <= 0)) return { ok: false, status: 400, erro: "valorVenda: número maior que zero, em reais." }
  if (b.comissaoPerc !== undefined && (!num(b.comissaoPerc) || (b.comissaoPerc as number) < 0 || (b.comissaoPerc as number) > 100)) return { ok: false, status: 400, erro: "comissaoPerc: número de 0 a 100." }
  const venda = r2(b.valorVenda !== undefined ? b.valorVenda as number : atual.valorVenda)
  const valor = r2(b.comissaoValor as number)
  const perc = b.comissaoPerc !== undefined ? r1(b.comissaoPerc as number) : venda > 0 ? r1(valor / venda * 100) : 0
  return { ok: true, mudar: { comissaoValor: valor, comissaoPerc: perc, ...(b.valorVenda !== undefined ? { valorVenda: venda } : {}) } }
}

export async function corrigirParceria(diretor: string, b: Record<string, unknown>): Promise<Resposta> {
  if (!PODE_CORRIGIR_PARCERIA.includes(diretor)) return erro(403, "corrigir_parceria é só para a chave do CFO.")
  const c = lerCorpo(b)
  if (!c.ok) return erro(400, c.erro)
  const { data, error } = await supabase.from("NegocioParceiro").select("id, tipo, status, valorVenda, valorCusto, comissaoPerc, comissaoValor, obs").eq("id", c.id).maybeSingle()
  if (error) return erro(502, "Não consegui ler o negócio.")
  if (!data) return erro(404, "Negócio não encontrado.")
  const bruto = data as Record<string, unknown>
  const atual: Negocio = { id: String(bruto.id), tipo: String(bruto.tipo), status: String(bruto.status), valorVenda: n(bruto.valorVenda) ?? 0, valorCusto: n(bruto.valorCusto),
    comissaoPerc: n(bruto.comissaoPerc) ?? 0, comissaoValor: n(bruto.comissaoValor) ?? 0, obs: (bruto.obs as string | null) ?? null }
  if (b.valorAtual !== undefined && Math.abs((b.valorAtual as number) - atual.comissaoValor) > 0.009) return erro(409, `O registro mudou: comissaoValor atual é ${atual.comissaoValor}. Nada foi gravado.`)
  const m = calcularMudanca(c.op, atual, b)
  if (!m.ok) return erro(m.status, m.erro)

  const em = new Date().toISOString()
  const antes = Object.fromEntries(Object.keys(m.mudar).map(k => [k, (atual as Record<string, unknown>)[k] ?? null]))
  const obs = [atual.obs, `[corrigido (${c.op}) pela chave ${diretor} em ${em}]`].filter(Boolean).join(" ")
  // Trava: só grava se o registro ainda está como foi lido (status e comissaoValor)
  const { data: gravado, error: e2 } = await supabase.from("NegocioParceiro").update({ ...m.mudar, obs }).eq("id", atual.id).eq("status", atual.status).eq("comissaoValor", atual.comissaoValor).select("id")
  if (e2) return erro(502, "Não consegui gravar a correção.")
  if (!gravado || (gravado as unknown[]).length !== 1) return erro(409, "O registro mudou enquanto eu corrigia. Nada foi gravado; leia de novo.")

  const correcao: CorrecaoParceria = { id: randomUUID(), em, por: diretor, operacao: c.op, negocioId: atual.id, motivo: c.motivo, antes, depois: m.mudar }
  try {
    await mudarConfig((d: { correcoesParcerias?: CorrecaoParceria[] }) => ({ correcoesParcerias: [correcao, ...(d.correcoesParcerias ?? [])].slice(0, MAX_AUDITORIA) }))
  } catch {
    // Sem auditoria não fica a correção: volta os valores antigos
    await supabase.from("NegocioParceiro").update({ ...antes, obs: atual.obs }).eq("id", atual.id)
    return erro(502, "Não consegui gravar a auditoria; a correção foi desfeita.")
  }
  const resultado = c.op === "cancelar" ? `Negócio ${atual.id} cancelado (a linha fica).` : `Negócio ${atual.id} corrigido.`
  return { status: 200, corpo: { ok: true, resultado, correcao } }
}

export async function lerCorrecoesParceria(diretor: string, q: URLSearchParams): Promise<Resposta> {
  if (!PODE_CORRIGIR_PARCERIA.includes(diretor)) return erro(403, "correcoes_parceria é só para a chave do CFO.")
  const lim = q.get("limite")
  const limite = lim == null ? 50 : Number(lim)
  if (!Number.isInteger(limite) || limite < 1) return erro(400, "limite: inteiro de 1 a 1000.")
  const id = q.get("id")?.trim()
  const { correcoesParcerias = [] } = await lerCampos<{ correcoesParcerias?: CorrecaoParceria[] }>(["correcoesParcerias"])
  const lista = correcoesParcerias.filter(x => !id || x.negocioId === id)
  return { status: 200, corpo: { total: lista.length, correcoes: lista.slice(0, Math.min(limite, MAX_AUDITORIA)) } }
}
