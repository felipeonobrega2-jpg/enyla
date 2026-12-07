// Cliente da Openi (Open Finance, https://of.openi.com.br/v1). Só roda no servidor.
// Chave na Vercel: OPENI_API_KEY (nunca no código). Webhook protegido por OPENI_WEBHOOK_SECRET.
// Quais itens/contas valem, e de que data a que data, vêm de OPENI_CONTAS (JSON), preenchida fora do código:
//   [{"item":"<id>","conta":"<id>","banco":"Itaú","antesDe":"2026-12-01"},{"item":"<id>","conta":"<id>","aPartirDe":"2026-12-01"}]
// "banco" (opcional) = nome da conta no cadastro, criada sozinha na primeira vez. Só conta corrente (cartão fica de fora).
// Com OPENI_API_KEY e OPENI_CONTAS presentes a Openi roda junto com a Pluggy, mesmo com bankFeedSource em pluggy.
// "antesDe" = vale para movimentos com data anterior à data; "aPartirDe" = vale da data em diante (inclusive).

import { timingSafeEqual } from "crypto"
import type { TxBanco } from "./banco"

const BASE = "https://of.openi.com.br/v1"

export type FonteExtrato = "pluggy" | "openi"
export const fonteDoExtrato = (v: unknown): FonteExtrato => (v === "openi" ? "openi" : "pluggy")   // padrão: pluggy

export const openiConfigurada = () => !!process.env.OPENI_API_KEY

export type ContaOpeni = { item: string; conta: string; banco?: string; antesDe?: string; aPartirDe?: string }

export function lerContasOpeni(bruto = process.env.OPENI_CONTAS): ContaOpeni[] {
  if (!bruto) return []
  try {
    const j = JSON.parse(bruto)
    if (!Array.isArray(j)) return []
    const dia = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined)
    return j.filter(c => c && typeof c.item === "string" && typeof c.conta === "string" && c.item && c.conta)
      .map(c => ({ item: c.item, conta: c.conta, banco: typeof c.banco === "string" && c.banco.trim() ? c.banco.trim() : undefined, antesDe: dia(c.antesDe), aPartirDe: dia(c.aPartirDe) }))
  } catch { return [] }
}

// Openi roda junto com a Pluggy quando a chave e as contas existem
export const openiJunto = () => openiConfigurada() && lerContasOpeni().length > 0

// A conta vale para esta data? (por conta e por período)
export const contaValeNaData = (c: Pick<ContaOpeni, "antesDe" | "aPartirDe">, data: string) =>
  (!c.antesDe || data < c.antesDe) && (!c.aPartirDe || data >= c.aPartirDe)

export function segredoValido(recebido: string | null) {
  const esperado = process.env.OPENI_WEBHOOK_SECRET
  if (!esperado || !recebido) return false
  const a = Buffer.from(recebido), b = Buffer.from(esperado)
  return a.length === b.length && timingSafeEqual(a, b)
}

export async function openi<T>(caminho: string, metodo: "GET" | "POST" = "GET"): Promise<{ ok: boolean; dados: T | null; erro?: string }> {
  const chave = process.env.OPENI_API_KEY
  if (!chave) return { ok: false, dados: null, erro: "Openi não configurada (OPENI_API_KEY na Vercel)." }
  const r = await fetch(BASE + caminho, { method: metodo, headers: { Authorization: `Bearer ${chave}`, "X-API-KEY": chave, Accept: "application/json" } }).catch(() => null)
  if (!r) return { ok: false, dados: null, erro: "Sem conexão com a Openi." }
  const j = await r.json().catch(() => null) as (T & { message?: string }) | null
  if (!r.ok) return { ok: false, dados: null, erro: j?.message ?? `Openi respondeu ${r.status}.` }
  return { ok: true, dados: j }
}

const seg = (s: string) => encodeURIComponent(s)
export const itemOpeni = (id: string) => openi<{ data?: Record<string, unknown> }>(`/items/${seg(id)}`)
export const contasOpeni = (id: string) => openi<{ data?: unknown }>(`/items/${seg(id)}/accounts`)
export const cartoesOpeni = (id: string) => openi<{ data?: unknown }>(`/items/${seg(id)}/credit-cards`)

export type PartesOpeni = { name?: string | null; document?: string | null; documentType?: string | null }
export type TxOpeni = {
  id?: string; transactionAt?: string; date?: string; postedAt?: string; transactionDate?: string; amount?: number | string
  type?: string; description?: string; descriptionRaw?: string | null; category?: { id?: string; name?: string | null } | string | null
  payer?: PartesOpeni | null; receiver?: PartesOpeni | null
  counterpartyName?: string | null; counterpartyDocument?: string | null
}

// transactionAt vem em UTC; o dia que vale é o de São Paulo. Já em AAAA-MM-DD ou meia-noite UTC: 10 primeiros caracteres.
function diaDaOpeni(t: TxOpeni): string {
  const iso = String(t.transactionAt ?? t.date ?? t.postedAt ?? t.transactionDate ?? "").trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso) || /^\d{4}-\d{2}-\d{2}T00:00:00(\.0+)?Z$/.test(iso)) return iso.slice(0, 10)
  const d = new Date(iso)
  return iso && !Number.isNaN(d.getTime()) ? d.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }) : ""
}

// Pede à Openi para buscar de novo no banco (POST /items/:id/resync). Assíncrono: a resposta volta na hora e não há garantia
// de quando os dados chegam. Só a sincronização MANUAL chama; o cron e o webhook não.
export const resyncOpeni = (id: string) => openi<unknown>(`/items/${seg(id)}/resync`, "POST")

export type SituacaoItemOpeni = { status: string; lastSyncedAt: string | null }
export async function situacaoItemOpeni(id: string): Promise<{ ok: boolean; situacao?: SituacaoItemOpeni; erro?: string }> {
  const r = await itemOpeni(id)
  if (!r.ok) return { ok: false, erro: r.erro }
  const d = (r.dados?.data ?? r.dados ?? {}) as Record<string, unknown>
  return { ok: true, situacao: { status: String(d.status ?? "").toLowerCase(), lastSyncedAt: typeof d.lastSyncedAt === "string" ? d.lastSyncedAt : null } }
}

const dormir = (ms: number) => new Promise(r => setTimeout(r, ms))

// Resync de um item e espera curta até ele voltar a "synced" com lastSyncedAt novo. Nunca lança.
// pedido=false: a Openi recusou (ou sem conexão); concluido=false: pediu, mas não deu tempo de a instituição devolver dado novo.
export async function resyncEEsperar(item: string, esperaMs = 25_000, passoMs = 3_000): Promise<{ pedido: boolean; concluido: boolean; lastSyncedAt: string | null; erro?: string }> {
  const antes = await situacaoItemOpeni(item)
  const r = await resyncOpeni(item).catch(() => ({ ok: false, erro: "Sem conexão com a Openi." } as { ok: boolean; erro?: string }))
  if (!r.ok) return { pedido: false, concluido: false, lastSyncedAt: antes.situacao?.lastSyncedAt ?? null, erro: r.erro }
  const limite = Date.now() + esperaMs
  let viuSincronizando = false
  let ultimo = antes.situacao?.lastSyncedAt ?? null
  while (Date.now() < limite) {
    await dormir(Math.min(passoMs, Math.max(0, limite - Date.now())))
    const s = await situacaoItemOpeni(item)
    if (!s.ok || !s.situacao) continue
    ultimo = s.situacao.lastSyncedAt ?? ultimo
    if (s.situacao.status !== "synced") { viuSincronizando = true; continue }
    if (viuSincronizando || (s.situacao.lastSyncedAt && s.situacao.lastSyncedAt !== (antes.situacao?.lastSyncedAt ?? null))) return { pedido: true, concluido: true, lastSyncedAt: ultimo }
  }
  return { pedido: true, concluido: false, lastSyncedAt: ultimo }
}

// Instante (ISO) do movimento, para dizer até quando o extrato vai. "" se não tem data legível.
export function instanteDaOpeni(t: TxOpeni): string {
  const iso = String(t.transactionAt ?? t.date ?? t.postedAt ?? t.transactionDate ?? "").trim()
  const d = new Date(iso)
  return iso && !Number.isNaN(d.getTime()) ? (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : d.toISOString()) : ""
}

// Todas as páginas de movimentos de uma conta (data.pagination.totalPages). `desde` (AAAA-MM-DD) vira o filtro `from`:
// não pagina o histórico inteiro. Se a Openi recusar o filtro, tenta de novo sem ele.
export async function transacoesOpeni(item: string, conta: string, maxPaginas = 50, desde?: string): Promise<{ ok: boolean; lista: TxOpeni[]; erro?: string }> {
  const lista: TxOpeni[] = []
  let total = 1
  let filtro = desde && /^\d{4}-\d{2}-\d{2}$/.test(desde) ? `&from=${desde}` : ""
  type Pagina = { data?: { transactions?: TxOpeni[]; items?: TxOpeni[]; results?: TxOpeni[]; pagination?: { totalPages?: number } } }
  const base = `/items/${seg(item)}/accounts/${seg(conta)}/transactions`
  for (let p = 1; p <= Math.min(total, maxPaginas); p++) {
    let r = await openi<Pagina>(`${base}?page=${p}${filtro}`)
    if (!r.ok && filtro && p === 1) { filtro = ""; r = await openi<Pagina>(`${base}?page=${p}`) }
    if (!r.ok) return { ok: false, lista, erro: r.erro }
    const d = r.dados?.data
    lista.push(...(d?.transactions ?? d?.items ?? d?.results ?? (Array.isArray(d) ? (d as TxOpeni[]) : [])))
    total = Number(d?.pagination?.totalPages) || 1
  }
  return { ok: true, lista }
}

// Mesmo formato dos movimentos da Pluggy. O id leva o prefixo da fonte: a chave (fonte, id externo) não colide com a Pluggy.
export function daOpeni(t: TxOpeni, conta: string, contaNome: string | null): Omit<TxBanco, "estado" | "lancamento_ids" | "sugestao" | "historico"> | null {
  const bruto = Number(t.amount)
  const data = diaDaOpeni(t)
  if (!t.id || !Number.isFinite(bruto) || !/^\d{4}-\d{2}-\d{2}$/.test(data)) return null
  const tipo = String(t.type ?? "").toUpperCase()
  const saida = tipo ? /DEBIT|DEBITO|SAIDA/.test(tipo) : bruto < 0
  const parte = saida ? t.receiver : t.payer
  const categoria = typeof t.category === "string" ? t.category : t.category?.name
  return {
    id: `openi:${t.id}`, conta_id: conta, conta_nome: contaNome, data, valor: Math.abs(bruto),
    tipo: saida ? "saida" : "entrada", descricao: (t.description || t.descriptionRaw || "").trim(),
    contraparte_nome: parte?.name || t.counterpartyName || null, contraparte_doc: (parte?.document ?? t.counterpartyDocument ?? "").replace(/\D/g, "") || null,
    categoria_pluggy: categoria || null,
  }
}
