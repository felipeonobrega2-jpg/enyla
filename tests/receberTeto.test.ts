// #361: a receber nunca passa do saldo do pedido. Um cenário para cada fantasma que o CFO estornou na mão.
import { describe, it, expect, vi, beforeEach } from "vitest"

type Linha = Record<string, unknown>
const db = vi.hoisted(() => ({ KanbanCard: [] as Linha[], LancamentoFinanceiro: [] as Linha[] }))
vi.mock("@/app/lib/supabase", () => {
  const filtrar = (tabela: keyof typeof db, fs: ((r: Linha) => boolean)[]) => db[tabela].filter(r => fs.every(f => f(r)))
  return {
    supabase: {
      from: (tabela: keyof typeof db) => ({
        select: () => {
          const fs: ((r: Linha) => boolean)[] = []
          const b: Record<string, unknown> = {
            eq: (c: string, v: unknown) => { fs.push(r => r[c] === v); return b },
            in: (c: string, vs: unknown[]) => { fs.push(r => vs.includes(r[c])); return b },
            maybeSingle: async () => ({ data: filtrar(tabela, fs)[0] ?? null }),
            then: (ok: (x: unknown) => unknown) => Promise.resolve({ data: filtrar(tabela, fs) }).then(ok),
          }
          return b
        },
        upsert: (d: Linha) => {
          const i = db[tabela].findIndex(r => r.id === d.id)
          if (i >= 0) Object.assign(db[tabela][i], d); else db[tabela].push({ ...d })
          return { select: async () => ({ data: [d], error: null }) }
        },
        update: (d: Linha) => ({ eq: async (c: string, v: unknown) => { for (const r of db[tabela]) if (r[c] === v) Object.assign(r, d); return { error: null } } }),
      }),
    },
  }
})

import { tratarPedidoPerdido, avaliarReceitaPendente } from "@/app/lib/pedidoPerdido"
import { montarPedidos, recebiveis, caixaDoPeriodo } from "@/app/lib/negocio"
import { valoresPendentesContaveis, ehLinkPix } from "@/app/lib/receberTeto"
import { isReceitaPendenteDentroDoTeto } from "@/app/lib/financeiro"
import { POST } from "@/app/api/lancamentos/route"
import { estornarReceitasPendentesDigital } from "@/app/lib/digitalCancelado"
import { card, receita } from "./fixtures"
import type { LancamentoFinanceiro } from "@/app/types"

const pend = (p: Partial<LancamentoFinanceiro> & { valor: number }) => receita({ status: "pendente", dataPagamento: undefined, dataVencimento: "2099-01-01", ...p })
const periodo = { inicio: "2026-01-01", fim: "2026-12-31" } as never
const caixa = (ls: LancamentoFinanceiro[], pedidos: ReturnType<typeof montarPedidos>) => caixaDoPeriodo(ls, periodo, new Date("2026-12-08T12:00:00"), undefined, pedidos)
const estornado = (id: string) => !!(db.LancamentoFinanceiro.find(l => l.id === id) as Linha).estornadoEm

beforeEach(() => { db.KanbanCard = []; db.LancamentoFinanceiro = [] })

describe("#361 a receber nunca passa do saldo", () => {
  it("ADA-001: link Pix nunca pago, sem pedido ganho, não entra no livro", async () => {
    db.KanbanCard = [{ id: "c1", numero: "ORC-1", coluna: 0, preco: 1845, loteId: "L1" }]
    const r = await avaliarReceitaPendente({ id: "x", tipo: "receita", status: "pendente", valor: 1845, descricao: "PIX · Lote ADA-001", categoria: "pix_link", loteId: "L1", cardId: null })
    expect(r.acao).toBe("ignorar")
  })

  it("link Pix continua reconhecido com a categoria trocada (descrição ou marca no obs)", () => {
    expect(ehLinkPix({ categoria: "venda-de-embalagem-fabricada", descricao: "PIX · Lote JUA-001" })).toBe(true)
    expect(ehLinkPix({ categoria: "x", descricao: "Outro", obs: "[link-pix]" })).toBe(true)
    expect(ehLinkPix({ categoria: "x", descricao: "Sinal · ORC-1" })).toBe(false)
  })

  it("JUA-001: lote todo perdido estorna sozinho o link Pix pendente (lógico, autor sistema)", async () => {
    db.KanbanCard = [{ id: "c1", numero: "ORC-2026-096", coluna: 10, preco: 3030.57, loteId: "L2", loteNumero: "JUA-001" }]
    db.LancamentoFinanceiro = [{ id: "p1", tipo: "receita", status: "pendente", valor: 3030.57, descricao: "PIX · Lote JUA-001", categoria: "venda-de-embalagem-fabricada", loteId: "L2", obs: "" }]
    const r = await tratarPedidoPerdido("c1")
    expect(r.estornados).toBe(1)
    const l = db.LancamentoFinanceiro[0]
    expect(l.estornadoPor).toBe("sistema")
    expect(String(l.obs)).toContain("pedido perdido/cancelado")
    expect(db.LancamentoFinanceiro).toHaveLength(1) // a linha fica
  })

  it("BEN-001: sinal da aprovação online (cardId nulo, só cardNumero e lote) é estornado com o card perdido", async () => {
    db.KanbanCard = [{ id: "c1", numero: "ORC-2026-305", coluna: 10, preco: 4300, loteId: "L3", loteNumero: "BEN-001" }]
    db.LancamentoFinanceiro = [{ id: "s1", tipo: "receita", status: "pendente", valor: 4300, descricao: "Sinal · ORC-2026-305", categoria: "sinal", cardId: null, cardNumero: "ORC-2026-305", loteId: "L3" }]
    await tratarPedidoPerdido("c1")
    expect(estornado("s1")).toBe(true)
  })

  it("não estorna o que já foi pago", async () => {
    db.KanbanCard = [{ id: "c1", numero: "O1", coluna: 10, preco: 100, loteId: "L9" }]
    db.LancamentoFinanceiro = [{ id: "g1", tipo: "receita", status: "pago", valor: 100, descricao: "Pgto", loteId: "L9" }]
    expect((await tratarPedidoPerdido("c1")).estornados).toBe(0)
    expect(estornado("g1")).toBe(false)
  })

  it("RAN-002: lote já pago, o link Pix pendente não conta (saldo zero)", () => {
    const c = card({ numero: "R1", preco: 6175, loteId: "L4", loteNumero: "RAN-002", coluna: 9 })
    const pix = pend({ valor: 3087.5, loteId: "L4", descricao: "PIX · Lote RAN-002", categoria: "venda-de-embalagem-fabricada" })
    const lancs = [receita({ valor: 6675, loteId: "L4" }), pix]
    const ps = montarPedidos([c], lancs)
    expect(ps[0].aReceber).toBe(0)
    expect(valoresPendentesContaveis(ps, "2026-12-08").get(pix.id)).toBe(0)
    expect(caixa(lancs, ps).aReceber).toBe(0)
    expect(recebiveis(ps, lancs).aConferir).toHaveLength(0)
    expect(isReceitaPendenteDentroDoTeto(pix, valoresPendentesContaveis(ps, "2026-12-08"))).toBe(false)
  })

  it("nova cobrança nunca passa do saldo: recusa quando já está quitado e limita quando passa", async () => {
    db.KanbanCard = [{ id: "c1", numero: "O1", coluna: 3, preco: 1000, loteId: "L5" }]
    db.LancamentoFinanceiro = [{ id: "g1", tipo: "receita", status: "pago", valor: 700, descricao: "Pgto", loteId: "L5" }]
    const base = { tipo: "receita", status: "pendente", descricao: "Parcela", loteId: "L5" }
    const limitada = await avaliarReceitaPendente({ ...base, id: "n1", valor: 500 })
    expect(limitada).toMatchObject({ acao: "gravar", valor: 300 })
    expect((await avaliarReceitaPendente({ ...base, id: "n2", valor: 200 })).acao).toBe("gravar")
    db.LancamentoFinanceiro.push({ id: "g2", tipo: "receita", status: "pago", valor: 300, descricao: "Pgto", loteId: "L5" })
    expect((await avaliarReceitaPendente({ ...base, id: "n3", valor: 50 })).acao).toBe("recusar")
  })

  it("CAM-001: sobra pendente já incluída nos pagamentos em dinheiro não conta", () => {
    const c = card({ numero: "ORC-2026-221", preco: 15936, coluna: 9 })
    const sobra = pend({ valor: 2600, cardId: c.id, categoria: "sobra", descricao: "Sobra Pedido ORC-2026-221" })
    const lancs = [receita({ valor: 8173, cardId: c.id, formaPagamento: "dinheiro" }), receita({ valor: 10363, cardId: c.id, formaPagamento: "dinheiro" }), sobra]
    const ps = montarPedidos([c], lancs)
    expect(ps[0].aReceber).toBe(0)
    expect(caixa(lancs, ps).aReceber).toBe(0)
    expect(recebiveis(ps, lancs).aConferir).toHaveLength(0)
  })

  it("ROBE-001: um card perdido e outro entregue só avisa; a sobra já incluída nos recebimentos não conta", async () => {
    db.KanbanCard = [
      { id: "a", numero: "ORC-2026-187", coluna: 10, preco: 5000, loteId: "L6", loteNumero: "ROBE-001" },
      { id: "b", numero: "ORC-2026-188", coluna: 9, preco: 9000, loteId: "L6", loteNumero: "ROBE-001" },
    ]
    db.LancamentoFinanceiro = [{ id: "pend", tipo: "receita", status: "pendente", valor: 500, descricao: "Parcela", loteId: "L6" }]
    const r = await tratarPedidoPerdido("a")
    expect(r.estornados).toBe(0)
    expect(r.aviso).toMatch(/ainda tem card ganho/)
    expect(r.aviso).toMatch(/Parcela/)
    expect(estornado("pend")).toBe(false)

    const c = card({ numero: "ORC-2026-188", preco: 13620, loteId: "L6", coluna: 9 })
    const sobra = pend({ valor: 300, loteId: "L6", categoria: "sobra", descricao: "Sobras Lote ROBE-001" })
    const lancs = [receita({ valor: 6920, loteId: "L6" }), receita({ valor: 7300, loteId: "L6" }), sobra]
    const ps = montarPedidos([c], lancs)
    expect(ps[0].aReceber).toBe(0)
    expect(caixa(lancs, ps).aReceber).toBe(0)
  })

  const post = async (b: Record<string, unknown>) => {
    const r = await POST(new Request("http://x/api/lancamentos", { method: "POST", body: JSON.stringify(b) }) as never)
    return { status: r.status, json: await r.json() as Record<string, unknown> }
  }
  const base = { tipo: "receita", status: "pendente", descricao: "Parcela", dataVencimento: "2099-01-01", loteId: "L5", criadoEm: "x" }

  it("upsert de lançamento que já existe: grava como veio (valor mantido, sem 409, sem ignorado)", async () => {
    db.KanbanCard = [{ id: "c1", numero: "O1", coluna: 3, preco: 1000, loteId: "L5" }]
    db.LancamentoFinanceiro = [
      { id: "g1", tipo: "receita", status: "pago", valor: 1000, descricao: "Pgto", loteId: "L5" },
      { id: "e1", tipo: "receita", status: "pendente", valor: 200, descricao: "Parcela", loteId: "L5" },
    ]
    const r = await post({ ...base, id: "e1", valor: 500 })
    expect(r.status).toBe(200)
    expect(r.json.ignorado).toBeUndefined()
    expect(db.LancamentoFinanceiro.find(l => l.id === "e1")?.valor).toBe(500)
  })

  it("lançamento novo acima do saldo continua limitado; sem saldo, recusado (409)", async () => {
    db.KanbanCard = [{ id: "c1", numero: "O1", coluna: 3, preco: 1000, loteId: "L5" }]
    db.LancamentoFinanceiro = [{ id: "g1", tipo: "receita", status: "pago", valor: 700, descricao: "Pgto", loteId: "L5" }]
    const r = await post({ ...base, id: "n1", valor: 500 })
    expect(r.status).toBe(200)
    expect(db.LancamentoFinanceiro.find(l => l.id === "n1")?.valor).toBe(300)
    db.LancamentoFinanceiro.push({ id: "g2", tipo: "receita", status: "pago", valor: 300, descricao: "Pgto", loteId: "L5" })
    expect((await post({ ...base, id: "n2", valor: 50 })).status).toBe(409)
    expect(db.LancamentoFinanceiro.some(l => l.id === "n2")).toBe(false)
  })

  it("link Pix novo sem pedido fechado fica fora do livro", async () => {
    db.KanbanCard = [{ id: "c1", numero: "ORC-1", coluna: 0, preco: 1845, loteId: "L1" }]
    const r = await post({ ...base, id: "pix1", valor: 1845, descricao: "PIX · Lote ADA-001", categoria: "pix_link", loteId: "L1" })
    expect(r.json.ignorado).toBe(true)
    expect(db.LancamentoFinanceiro).toHaveLength(0)
  })

  it("Digital cancelado: estorna o restante pendente (lógico, sistema) e não toca no sinal pago", async () => {
    db.LancamentoFinanceiro = [
      { id: "dig-DIG-1-sinal", tipo: "receita", status: "pago", valor: 100, descricao: "Sinal" },
      { id: "dig-DIG-1-restante", tipo: "receita", status: "pendente", valor: 300, descricao: "Restante", obs: "digital:DIG-1:restante" },
    ]
    expect((await estornarReceitasPendentesDigital("DIG-1")).estornados).toBe(1)
    const l = db.LancamentoFinanceiro.find(x => x.id === "dig-DIG-1-restante") as Linha
    expect(l.estornadoPor).toBe("sistema")
    expect(String(l.obs)).toContain("pedido Digital cancelado")
    expect(estornado("dig-DIG-1-sinal")).toBe(false)
    expect(db.LancamentoFinanceiro).toHaveLength(2)
  })

  it("Digital cancelado com receita paga: nada estornado", async () => {
    db.LancamentoFinanceiro = [
      { id: "dig-DIG-2-sinal", tipo: "receita", status: "pago", valor: 100, descricao: "Sinal" },
      { id: "dig-DIG-2-restante", tipo: "receita", status: "pago", valor: 300, descricao: "Restante" },
    ]
    expect((await estornarReceitasPendentesDigital("DIG-2")).estornados).toBe(0)
    expect(estornado("dig-DIG-2-sinal") || estornado("dig-DIG-2-restante")).toBe(false)
  })

  it("com saldo, o a receber conta só até o saldo", () => {
    const c = card({ numero: "S1", preco: 1000, coluna: 3 })
    const lancs = [receita({ valor: 400, cardId: c.id }), pend({ valor: 500, cardId: c.id }), pend({ valor: 500, cardId: c.id, dataVencimento: "2099-02-01" })]
    const ps = montarPedidos([c], lancs)
    expect(caixa(lancs, ps).aReceber).toBe(600)
  })
})
