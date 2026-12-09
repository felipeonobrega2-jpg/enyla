// Calendário da ENYLA (30/11/2026, pedido do Felipe): junta numa agenda só as datas que estavam espalhadas pelo sistema.
// Entregas previstas dos pedidos, receitas a receber, contas a pagar e a volta dos envios a fornecedores. Mais tarde,
// os compromissos do Google Agenda do Felipe entram pelo link iCal. Puro: a tela e o link para o Google usam a mesma lista.
import { COL_FECHADO, COL_EXPEDICAO, COLUNAS_KANBAN, type KanbanCard, type LancamentoFinanceiro } from "../types"
import type { FornecedorProducao, MovimentoFornecedor } from "./producao"

export type TipoEvento = "entrega" | "receber" | "pagar" | "fornecedor" | "google"
export type EventoCalendario = {
  id: string
  data: string                 // yyyy-mm-dd
  hora?: string                // HH:MM (compromissos com horário)
  tipo: TipoEvento
  titulo: string
  detalhe?: string
  valor?: number
  atrasado?: boolean
  cardId?: string              // abre o pedido
  lancamentoId?: string
}

export const ROTULO_TIPO: Record<TipoEvento, string> = {
  entrega: "Entregas", receber: "A receber", pagar: "A pagar", fornecedor: "Fornecedores", google: "Google Agenda",
}

const ehData = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}/.test(s)

export function eventosDoSistema(a: {
  kanban: KanbanCard[]; lancamentos: LancamentoFinanceiro[]
  movimentos?: MovimentoFornecedor[]; fornecedores?: FornecedorProducao[]; hoje: string
}): EventoCalendario[] {
  const ev: EventoCalendario[] = []
  // Pedidos em andamento (fechado até expedição) com entrega prevista
  for (const c of a.kanban) {
    if (c.coluna < COL_FECHADO || c.coluna > COL_EXPEDICAO || !ehData(c.dataEntregaPrevista) || c.dataEntregaReal) continue
    const data = c.dataEntregaPrevista.slice(0, 10)
    ev.push({
      id: `entrega-${c.id}`, data, tipo: "entrega", titulo: `Entrega · ${c.nomeCliente}`,
      detalhe: `${c.numero} · ${(c.quantidade ?? 0).toLocaleString("pt-BR")} un · ${COLUNAS_KANBAN[c.coluna] ?? ""}`,
      valor: c.preco || undefined, atrasado: data < a.hoje, cardId: c.id,
    })
  }
  // Receitas e despesas em aberto
  for (const l of a.lancamentos) {
    if (l.status === "pago" || l.estornadoEm || !ehData(l.dataVencimento) || !(l.valor > 0)) continue
    const data = l.dataVencimento.slice(0, 10)
    const receber = l.tipo === "receita"
    ev.push({
      id: `lanc-${l.id}`, data, tipo: receber ? "receber" : "pagar",
      titulo: receber ? `Receber · ${l.nomeCliente || l.descricao}` : `Pagar · ${l.descricao}`,
      detalhe: [l.cardNumero, receber && l.nomeCliente ? l.descricao : null].filter(Boolean).join(" · ") || undefined,
      valor: l.valor, atrasado: data < a.hoje, lancamentoId: l.id,
    })
  }
  // Envios a fornecedor ainda não recebidos: o dia em que devem voltar
  const nome = new Map((a.fornecedores ?? []).map(f => [f.id, f.nome]))
  for (const m of a.movimentos ?? []) {
    if (m.recebidoEm || !ehData(m.prazoPrevisto)) continue
    const data = m.prazoPrevisto.slice(0, 10)
    ev.push({
      id: `forn-${m.id}`, data, tipo: "fornecedor", titulo: `Volta do fornecedor · ${nome.get(m.fornecedorId) ?? "Fornecedor"}`,
      detalhe: `${m.pedidoLabel} · ${m.etapa}`, atrasado: data < a.hoje,
    })
  }
  return ev.sort((x, y) => x.data.localeCompare(y.data) || (x.hora ?? "").localeCompare(y.hora ?? "") || x.tipo.localeCompare(y.tipo))
}

// ── Grade do mês ─────────────────────────────────────────────────────────────
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

/** Semanas (domingo a sábado) que cobrem o mês de `ano`/`mes` (mes 0–11), em datas ISO. */
export function semanasDoMes(ano: number, mes: number): string[][] {
  const primeiro = new Date(ano, mes, 1, 12)
  const inicio = new Date(primeiro); inicio.setDate(1 - primeiro.getDay())
  const semanas: string[][] = []
  const d = new Date(inicio)
  do {
    const s: string[] = []
    for (let i = 0; i < 7; i++) { s.push(iso(d)); d.setDate(d.getDate() + 1) }
    semanas.push(s)
  } while (d.getMonth() === mes && d.getFullYear() === ano)
  return semanas
}

/** Os 7 dias (domingo a sábado) da semana de uma data ISO. */
export function diasDaSemana(dataIso: string): string[] {
  const d = new Date(`${dataIso}T12:00:00`); d.setDate(d.getDate() - d.getDay())
  return Array.from({ length: 7 }, () => { const x = iso(d); d.setDate(d.getDate() + 1); return x })
}

export function porDia(ev: EventoCalendario[]): Map<string, EventoCalendario[]> {
  const m = new Map<string, EventoCalendario[]>()
  for (const e of ev) { const l = m.get(e.data); if (l) l.push(e); else m.set(e.data, [e]) }
  return m
}

// ── Agenda (visão de bater o olho) ───────────────────────────────────────────
export const somarDiasIso = (dataIso: string, n: number) => { const d = new Date(`${dataIso}T12:00:00`); d.setDate(d.getDate() + n); return iso(d) }

export type ResumoAgenda = {
  hoje: number
  entregasSemana: number
  receberSemana: { n: number; total: number }
  pagarSemana: { n: number; total: number }
  atrasados: { n: number; receber: number; pagar: number }
}
/** Números do topo: hoje, próximos 7 dias (hoje incluído) e o que já passou da data. */
export function resumoAgenda(ev: EventoCalendario[], hoje: string): ResumoAgenda {
  const fim = somarDiasIso(hoje, 6)
  const semana = ev.filter(e => e.data >= hoje && e.data <= fim)
  const soma = (l: EventoCalendario[]) => l.reduce((s, e) => s + (e.valor ?? 0), 0)
  const rec = semana.filter(e => e.tipo === "receber"), pag = semana.filter(e => e.tipo === "pagar")
  const atr = ev.filter(e => e.atrasado && e.tipo !== "google")
  return {
    hoje: ev.filter(e => e.data === hoje).length,
    entregasSemana: semana.filter(e => e.tipo === "entrega").length,
    receberSemana: { n: rec.length, total: soma(rec) },
    pagarSemana: { n: pag.length, total: soma(pag) },
    atrasados: { n: atr.length, receber: soma(atr.filter(e => e.tipo === "receber")), pagar: soma(atr.filter(e => e.tipo === "pagar")) },
  }
}

/** Dias da agenda: de `hoje` até `hoje + dias - 1`, só os que têm algo (hoje sempre aparece). Atrasados ficam fora. */
export function diasDaAgenda(ev: EventoCalendario[], hoje: string, dias: number): { data: string; eventos: EventoCalendario[] }[] {
  const fim = somarDiasIso(hoje, dias - 1)
  const m = porDia(ev.filter(e => e.data >= hoje && e.data <= fim))
  if (!m.has(hoje)) m.set(hoje, [])
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([data, eventos]) => ({ data, eventos }))
}

/** Entradas e saídas de um dia (para o rodapé da célula e o cabeçalho do dia). */
export function totaisDoDia(ev: EventoCalendario[]): { entra: number; sai: number } {
  return {
    entra: ev.filter(e => e.tipo === "receber").reduce((s, e) => s + (e.valor ?? 0), 0),
    sai: ev.filter(e => e.tipo === "pagar").reduce((s, e) => s + (e.valor ?? 0), 0),
  }
}

/** "R$ 850", "R$ 1,2 mil", "R$ 15 mil". */
export function valorCurto(n: number): string {
  if (n < 1000) return `R$ ${Math.round(n).toLocaleString("pt-BR")}`
  const mil = n / 1000
  return `R$ ${mil.toLocaleString("pt-BR", { maximumFractionDigits: mil < 10 ? 1 : 0 })} mil`
}
