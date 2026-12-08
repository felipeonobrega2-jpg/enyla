// Saldo atual das contas de cadastro vindo do banco (Openi, Pluggy, Asaas). Gravado só pelo servidor em
// `saldosDoBanco`; a edição à mão fica em contas[].saldo, com a hora em `saldosManuaisEm`. Funções puras.
import { contaDoBanco, contaHistorica, type ContasDoBanco } from "./banco"

export type FonteSaldo = "openi" | "pluggy" | "asaas"
export type SaldoDoBanco = { saldo: number; em: string; fonte: FonteSaldo }
export type SaldosDoBanco = Record<string, SaldoDoBanco>
export type SaldoLido = { contaId: string; banco?: string; fonte: FonteSaldo; saldo: number; em: string }
type ContaCad = { id: string; banco: string; ativa?: boolean }

export const NOME_FONTE: Record<FonteSaldo, string> = { openi: "Openi", pluggy: "Pluggy", asaas: "Asaas" }

// Texto da API ("18439.06") → número. Ausente, vazio ou não numérico = null (a API não deu saldo).
export function numeroDoSaldo(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null
  if (typeof v !== "string" || !v.trim()) return null
  const n = Number(v.trim())
  return Number.isFinite(n) ? n : null
}

const semAcento = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim()
const tempo = (v: string | undefined) => { const t = v ? new Date(v).getTime() : NaN; return Number.isNaN(t) ? null : t }

// Conta de cadastro de uma conta do banco: pelo mapa e, sem mapa, pelo nome do banco (só se for uma conta só)
function cadastroDe(cadastro: ContaCad[], mapa: ContasDoBanco | undefined, contaId: string, banco?: string): ContaCad | undefined {
  const viaMapa = contaDoBanco(mapa, contaId)
  const c = viaMapa ? cadastro.find(x => x.id === viaMapa) : undefined
  if (c) return c
  const nb = banco ? semAcento(banco) : ""
  const porNome = nb ? cadastro.filter(x => semAcento(x.banco) === nb) : []
  return porNome.length === 1 ? porNome[0] : undefined
}

// Junta as leituras no que está gravado. Histórica/inativa não atualiza; duas contas do banco na mesma conta de
// cadastro = ambíguo, nenhuma grava; leitura mais velha que a gravada não volta atrás; nunca apaga.
export function aplicarSaldos(antes: SaldosDoBanco | undefined, lidos: SaldoLido[], cadastro: ContaCad[] | undefined, mapa: ContasDoBanco | undefined): SaldosDoBanco {
  const cad = cadastro ?? []
  const alvos = new Map<string, SaldoLido[]>()
  for (const l of lidos) {
    if (contaHistorica(cad, mapa, l.contaId, l.banco)) continue
    const c = cadastroDe(cad, mapa, l.contaId, l.banco)
    if (!c || c.ativa === false) continue
    alvos.set(c.id, [...(alvos.get(c.id) ?? []), l])
  }
  const novo: SaldosDoBanco = { ...(antes ?? {}) }
  for (const [id, ls] of alvos) {
    if (new Set(ls.map(l => l.contaId)).size > 1) continue
    const l = ls[0], ta = tempo(novo[id]?.em), tl = tempo(l.em)
    if (ta != null && tl != null && tl < ta) continue
    novo[id] = { saldo: l.saldo, em: l.em, fonte: l.fonte }
  }
  return novo
}

export type SaldoExibido = { saldo: number | undefined; doBanco?: SaldoDoBanco }
// O que a tela mostra: o saldo do banco, a menos que a edição manual seja mais nova que ele
export function saldoAtualDaConta(conta: { id: string; saldo?: number }, saldosDoBanco?: SaldosDoBanco, saldosManuaisEm?: Record<string, string>): SaldoExibido {
  const b = saldosDoBanco?.[conta.id]
  if (b && numeroDoSaldo(b.saldo) != null) {
    const m = tempo(saldosManuaisEm?.[conta.id]), tb = tempo(b.em)
    if (saldosManuaisEm?.[conta.id] == null || m == null || tb == null || m < tb) return { saldo: b.saldo, doBanco: b }
  }
  return { saldo: conta.saldo }
}

// "dd/mm hh:mm" no horário de Brasília
export function emBrasilia(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const p = Object.fromEntries(new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map(x => [x.type, x.value]))
  return `${p.day}/${p.month} ${p.hour}:${p.minute}`
}
export const textoSaldoDoBanco = (b: SaldoDoBanco) => `saldo do banco em ${emBrasilia(b.em)} (${NOME_FONTE[b.fonte] ?? b.fonte})`

// POST /api/config: contas cujo saldo mudou (inclusive apagado) em relação ao salvo
export function contasComSaldoMudado(novas: unknown, salvas: unknown): string[] {
  if (!Array.isArray(novas)) return []
  const antes = new Map((Array.isArray(salvas) ? salvas : []).map((c: { id: string; saldo?: number }) => [c.id, c.saldo]))
  return (novas as { id: string; saldo?: number }[]).filter(c => c && typeof c.id === "string" && antes.has(c.id) && (antes.get(c.id) ?? null) !== (c.saldo ?? null)).map(c => c.id)
}
