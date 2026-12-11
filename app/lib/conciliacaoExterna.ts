// Ação conciliacao da porta externa (só a chave do CFO): decide movimentos de banco_transacoes com aplicar() de bancoServidor
// (vincular, vincularVarios, atualizar, criar, ignorar). O "desfazer" de aplicar() apaga lançamentos de verdade e NÃO é exposto:
// aqui desfazer é lógico (lançamentos criados são estornados, a linha fica; a transação volta a pendente).
import { aplicar, type Decisao } from "./bancoServidor"
import { randomUUID } from "crypto"
import { campos, estornarLogico, categoriaValida, type RegistroEdicao } from "./lancamentoExterno"
import { mudarConfig, lerCampos } from "./configAtomica"
import { brasilia } from "./lancarDespesaExterno"
import type { CategoriaFinanceira } from "@/app/config"
import { supabase } from "./supabase"
import type { LancamentoFinanceiro } from "@/app/types"

export type Pedido = Record<string, unknown>
export type Resultado = { ok: true; resultado: string; tx: Record<string, unknown> | null; lancamentos?: unknown; vinculoRemovido?: unknown; dividido?: unknown } | { ok: false; status: 400 | 404 | 409 | 500; erro: string }

const OPS = ["vincular", "vincularVarios", "atualizar", "criar", "ignorar", "desfazer", "desvincular", "dividir"]
const agora = () => new Date().toISOString()
// Nunca sai documento da contraparte nem o JSON bruto do banco
const limpa = (t: unknown): Record<string, unknown> | null => {
  if (!t || typeof t !== "object") return null
  const { contraparte_doc: _d, bruto: _b, ...resto } = t as Record<string, unknown>
  void _d; void _b
  return resto
}
const lista = (v: unknown) => Array.isArray(v) && v.length > 0 && v.every(x => typeof x === "string" && x.trim())

async function desfazerLogico(txId: string): Promise<Resultado> {
  const { data } = await supabase.from("banco_transacoes").select("*").eq("id", txId).maybeSingle()
  const tx = data as { estado: string; historico?: { em: string; acao: string; detalhe?: string }[] } | null
  if (!tx) return { ok: false, status: 404, erro: "Transação não encontrada." }
  if (tx.estado === "pendente") return { ok: false, status: 409, erro: "A transação já está pendente; não há o que desfazer." }
  const hist = [...(tx.historico ?? [])]
  const ultimo = [...hist].reverse().find(h => h.acao !== "desfeito" && h.acao !== "desvinculado" && h.acao !== "dividido")
  let antes: { criados?: string[]; restaurar?: { id: string; campos: Partial<LancamentoFinanceiro> }; restaurarVarios?: { id: string; campos: Partial<LancamentoFinanceiro> }[] } = {}
  try { antes = ultimo?.detalhe ? JSON.parse(ultimo.detalhe) : {} } catch { /* detalhe sem JSON: só volta a transação */ }
  for (const r of [...(antes.restaurarVarios ?? []), ...(antes.restaurar ? [antes.restaurar] : [])]) await supabase.from("LancamentoFinanceiro").update(r.campos).eq("id", r.id)
  for (const id of antes.criados ?? []) await estornarLogico(id, "cfo", "estornado ao desfazer a conciliação")
  hist.push({ em: agora(), acao: "desfeito", detalhe: `por cfo (${ultimo?.acao ?? "?"}); lançamentos criados estornados, nenhum apagado` })
  const { data: nova } = await supabase.from("banco_transacoes").update({ estado: "pendente", lancamento_ids: [], historico: hist, atualizado_em: agora() }).eq("id", txId).select("*").maybeSingle()
  return { ok: true, resultado: `Transação devolvida a pendente; ${antes.criados?.length ?? 0} lançamento(s) criado(s) estornado(s), nenhum apagado.`, tx: limpa(nova), lancamentos: { estornados: antes.criados ?? [] } }
}

// Tira só o vínculo de um lançamento já estornado (estornadoEm). Não estorna, não altera e não apaga nenhum lançamento.
async function desvincular(txId: string, lancamentoId: string): Promise<Resultado> {
  const { data } = await supabase.from("banco_transacoes").select("*").eq("id", txId).maybeSingle()
  const tx = data as { estado: string; lancamento_ids?: string[] | null; historico?: { em: string; acao: string; detalhe?: string }[] } | null
  if (!tx) return { ok: false, status: 404, erro: "Transação não encontrada." }
  if (tx.estado === "pendente" || tx.estado === "ignorada") return { ok: false, status: 409, erro: "A transação não está conciliada; não há vínculo para remover." }
  const antes = tx.lancamento_ids ?? []
  if (!antes.includes(lancamentoId)) return { ok: false, status: 409, erro: "O lançamento não está ligado a esta transação." }
  const { data: l } = await supabase.from("LancamentoFinanceiro").select("*").eq("id", lancamentoId).maybeSingle()
  if (!l) return { ok: false, status: 409, erro: "O lançamento não existe no livro; não dá para confirmar que está estornado." }
  if (!(l as { estornadoEm?: string | null }).estornadoEm) return { ok: false, status: 409, erro: "O lançamento está ativo; só dá para desvincular lançamento estornado. Use estornar antes." }
  const depois = antes.filter(id => id !== lancamentoId)
  const estadoDepois = depois.length > 0 ? tx.estado : "pendente"
  const em = agora()
  const hist = [...(tx.historico ?? []), { em, acao: "desvinculado", detalhe: JSON.stringify({ lancamentoId, por: "cfo", lancamentoIdsAntes: antes, estadoAntes: tx.estado, estadoDepois }) }]
  const { data: nova } = await supabase.from("banco_transacoes").update({ estado: estadoDepois, lancamento_ids: depois, historico: hist, atualizado_em: em }).eq("id", txId).select("*").maybeSingle()
  return {
    ok: true, resultado: `Vínculo com o lançamento ${lancamentoId} removido; transação ${estadoDepois === "pendente" ? "voltou a pendente" : `continua ${estadoDepois}`}. Nenhum lançamento alterado ou apagado.`,
    tx: limpa(nova ?? { ...tx, estado: estadoDepois, lancamento_ids: depois, historico: hist, atualizado_em: em }),
    vinculoRemovido: { txId, lancamentoId, em, por: "cfo", estadoAntes: tx.estado, estadoDepois, lancamentoIdsAntes: antes, lancamentoIdsDepois: depois },
    lancamentos: { desvinculado: lancamentoId },
  }
}

const CAMPOS_PARTE = ["valor", "loteId", "loteNumero", "cardId", "cardNumero", "categoria", "subcategoria", "descricao"] as const
const LIMITE_REGISTROS = 2000

// Divide um lançamento em partes. Nada é apagado: o original é estornado (lógico) e as partes herdam tudo dele, menos o que vier em cada parte.
// Em toda transação do banco que tem o original, o original sai de lancamento_ids e entram as partes (estado e outros vínculos intactos).
async function dividir(b: Pedido, autor: string): Promise<Resultado> {
  const lid = typeof b.lancamentoId === "string" ? b.lancamentoId.trim() : ""
  if (!lid) return { ok: false, status: 400, erro: "lancamentoId: obrigatório." }
  if (!Array.isArray(b.partes) || b.partes.length < 2 || b.partes.some(p => !p || typeof p !== "object" || Array.isArray(p))) return { ok: false, status: 400, erro: "partes: lista com ao menos duas partes." }
  const partes: Record<string, unknown>[] = []
  for (const p of b.partes as Pedido[]) {
    if (typeof p.valor !== "number") return { ok: false, status: 400, erro: "cada parte exige valor (número maior que zero, em reais)." }
    const c = campos(Object.fromEntries(CAMPOS_PARTE.filter(k => p[k] !== undefined).map(k => [k, p[k]])))
    if (!c.ok) return { ok: false, status: 400, erro: c.erro }
    partes.push(c.v)
  }
  const { data: l } = await supabase.from("LancamentoFinanceiro").select("*").eq("id", lid).maybeSingle()
  if (!l) return { ok: false, status: 404, erro: `Lançamento ${lid} não encontrado.` }
  const orig = l as Record<string, unknown> & { valor: number; obs?: string | null; descricao?: string }
  if (orig.estornadoEm) return { ok: false, status: 409, erro: "O lançamento já está estornado; não dá para dividir." }
  const soma = partes.reduce((a, p) => a + (p.valor as number), 0)
  if (Math.abs(soma - Number(orig.valor)) > 0.01 + 1e-9) return { ok: false, status: 400, erro: `A soma das partes (R$ ${soma.toFixed(2)}) tem de ser igual ao valor do lançamento (R$ ${Number(orig.valor).toFixed(2)}), com tolerância de R$ 0,01. Nada foi gravado.` }
  if (partes.some(p => p.categoria !== undefined)) {
    const cfg = await lerCampos<{ categoriasDespesa?: CategoriaFinanceira[]; categoriasReceita?: CategoriaFinanceira[] }>(["categoriasDespesa", "categoriasReceita"])
    if (partes.some(p => p.categoria !== undefined && !categoriaValida(String(p.categoria), orig.tipo, cfg))) return { ok: false, status: 400, erro: "categoria: mande o id de uma categoria cadastrada e ativa (não um nome livre). Nada foi gravado." }
  }
  const { data: txs } = await supabase.from("banco_transacoes").select("*").contains("lancamento_ids", [lid])
  const afetadas = (txs ?? []) as { id: string; lancamento_ids?: string[] | null; historico?: { em: string; acao: string; detalhe?: string }[] }[]
  const em = agora()
  const marca = ` [dividido de ${lid} por ${autor} em ${em}]`
  const { id: _i, estornadoEm: _e, estornadoPor: _p, obs: _o, ...herdado } = orig
  void _i; void _e; void _p; void _o
  const linhas = partes.map(p => ({ ...herdado, ...p, id: randomUUID(), criadoEm: new Date().toLocaleString("pt-BR"), obs: marca.trim() }))
  const ins = await supabase.from("LancamentoFinanceiro").insert(linhas)
  if (ins.error) return { ok: false, status: 500, erro: `Não gravou: ${ins.error.message}` }
  const ids = linhas.map(x => x.id)
  const resumo = linhas.map(x => ({ id: x.id, valor: x.valor }))
  const registro: RegistroEdicao = { autor, em: brasilia(new Date(em)), emIso: em, lancamentoId: lid, campo: "dividido", antes: { valor: orig.valor, vinculos: afetadas.map(t => t.id) }, depois: { partes: resumo, motivo: `dividido em ${linhas.length} partes` } }
  const desfaz = async () => { for (const id of ids) await estornarLogico(id, autor, "dividir não concluído") }
  try { await mudarConfig<{ edicoesLancamento?: RegistroEdicao[] }>(cfg => ({ edicoesLancamento: [...(cfg.edicoesLancamento ?? []), registro].slice(-LIMITE_REGISTROS) })) }
  catch (e) { await desfaz(); return { ok: false, status: 500, erro: `Não gravou (registro da edição falhou; partes estornadas, original intacto): ${e instanceof Error ? e.message : "erro"}` } }
  let primeira: unknown = null
  for (const t of afetadas) {
    const depois = (t.lancamento_ids ?? []).flatMap(id => id === lid ? ids : [id])
    const hist = [...(t.historico ?? []), { em, acao: "dividido", detalhe: JSON.stringify({ original: lid, valorOriginal: orig.valor, partes: resumo, por: autor, lancamentoIdsAntes: t.lancamento_ids ?? [], lancamentoIdsDepois: depois }) }]
    const { data: nova } = await supabase.from("banco_transacoes").update({ lancamento_ids: depois, historico: hist, atualizado_em: em }).eq("id", t.id).select("*").maybeSingle()
    primeira ??= nova ?? { ...t, lancamento_ids: depois, historico: hist }
  }
  const est = await estornarLogico(lid, autor, `dividido em ${linhas.length} partes`)
  if (!est.ok) return { ok: false, status: 500, erro: `Partes criadas e vínculo trocado, mas o estorno do original falhou: ${est.erro}. Estorne o ${lid} à mão.` }
  return {
    ok: true, resultado: `Lançamento ${lid} dividido em ${linhas.length} partes (${resumo.map(x => `R$ ${Number(x.valor).toFixed(2)}`).join(" + ")}); original estornado e mantido no livro; ${afetadas.length} transação(ões) do banco com o vínculo trocado.`,
    tx: limpa(primeira), lancamentos: { criados: ids, estornado: lid }, dividido: { original: lid, partes: resumo, transacoes: afetadas.map(t => t.id), em, por: autor },
  }
}

export async function conciliacao(b: Pedido, autor = "cfo"): Promise<Resultado> {
  const op = b.operacao
  if (typeof op !== "string" || !OPS.includes(op)) return { ok: false, status: 400, erro: `operacao: ${OPS.join(", ")}.` }
  if (op === "dividir") return dividir(b, autor)
  const txId = typeof b.txId === "string" ? b.txId.trim() : ""
  if (!txId) return { ok: false, status: 400, erro: "txId: obrigatório." }
  if (op === "desfazer") return desfazerLogico(txId)
  if (op === "desvincular") {
    const lid = typeof b.lancamentoId === "string" ? b.lancamentoId.trim() : ""
    if (!lid) return { ok: false, status: 400, erro: "lancamentoId: obrigatório." }
    return desvincular(txId, lid)
  }

  let d: Decisao
  if (op === "vincular" || op === "atualizar") {
    if (typeof b.lancamentoId !== "string" || !b.lancamentoId.trim()) return { ok: false, status: 400, erro: "lancamentoId: obrigatório." }
    if (op === "vincular") d = { acao: "vincular", lancamentoId: b.lancamentoId }
    else {
      const c = b.campos && typeof b.campos === "object" && !Array.isArray(b.campos) ? campos(b.campos as Pedido) : null
      if (!c || !c.ok || Object.keys(c.v).length === 0) return { ok: false, status: 400, erro: c && !c.ok ? c.erro : "campos: objeto com ao menos um campo do lançamento." }
      d = { acao: "atualizar", lancamentoId: b.lancamentoId, campos: c.v as Partial<LancamentoFinanceiro> }
    }
  } else if (op === "vincularVarios") {
    if (!lista(b.lancamentoIds)) return { ok: false, status: 400, erro: "lancamentoIds: lista de ids." }
    d = { acao: "vincularVarios", lancamentoIds: b.lancamentoIds as string[] }
  } else if (op === "criar") {
    if (!Array.isArray(b.lancamentos) || b.lancamentos.length === 0 || b.lancamentos.some(l => !l || typeof l !== "object")) return { ok: false, status: 400, erro: "lancamentos: lista com ao menos um lançamento." }
    const out: Partial<LancamentoFinanceiro>[] = []
    for (const l of b.lancamentos as Pedido[]) {
      const c = campos(l)
      if (!c.ok) return { ok: false, status: 400, erro: c.erro }
      if (c.v.tipo === undefined || c.v.descricao === undefined) return { ok: false, status: 400, erro: "cada lançamento exige tipo e descricao." }
      out.push(c.v as Partial<LancamentoFinanceiro>)
    }
    d = { acao: "criar", lancamentos: out, ...(typeof b.ensinar === "boolean" ? { ensinar: b.ensinar } : {}) }
  } else d = { acao: "ignorar", ...(typeof b.sempre === "boolean" ? { sempre: b.sempre } : {}) }

  const r = await aplicar(txId, d)
  if (!r.ok) return { ok: false, status: r.erro === "Transação não encontrada." ? 404 : 409, erro: r.erro ?? "Não aplicou." }
  return { ok: true, resultado: `Transação ${txId}: ${op} aplicada.`, tx: limpa(r.tx), lancamentos: { criados: r.criados?.map(l => l.id), atualizados: r.atualizados?.map(a => a.id) } }
}
