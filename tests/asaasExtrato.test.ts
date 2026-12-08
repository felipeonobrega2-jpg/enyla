import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

// Só dados fictícios.
const est = vi.hoisted(() => ({ cfg: {} as Record<string, unknown>, upserts: [] as { id: string; sugestao?: { acao: string; lancamentoId?: string } }[], gravados: new Set<string>(), openiChamada: 0, openiFalha: false }))
vi.mock("@/app/lib/configAtomica", () => ({
  lerConfigLinha: vi.fn(async () => ({ data: { data: est.cfg } })),
  gravarCampos: vi.fn(async (campos: Record<string, unknown>) => { est.cfg = { ...est.cfg, ...campos }; return est.cfg }),
  mudarConfig: vi.fn(async (f: (d: Record<string, unknown>) => Record<string, unknown> | null) => {
    const m = f(structuredClone(est.cfg)); if (m) est.cfg = { ...est.cfg, ...m }; return est.cfg
  }),
}))
vi.mock("@/app/lib/pluggy", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/app/lib/pluggy")>()), pluggyConfigurada: () => false }))
vi.mock("@/app/lib/openi", async orig => {
  const m = await orig<typeof import("@/app/lib/openi")>()
  return { ...m, transacoesOpeni: vi.fn(async () => { est.openiChamada++; return { ok: true, lista: [] } }) }
})
vi.mock("@/app/lib/supabase", () => {
  const q = (t: string) => {
    const o: Record<string, unknown> = {}
    let ids: string[] = []
    for (const k of ["select", "eq", "is", "not", "order", "limit", "range", "update"]) o[k] = () => o
    o.in = (_c: string, v: string[]) => { ids = v; return o }
    o.upsert = (l: { id: string }[]) => {
      const novas = l.filter(x => !est.gravados.has(x.id))
      if (t === "banco_transacoes") { est.upserts.push(...(novas as typeof est.upserts)); novas.forEach(x => est.gravados.add(x.id)) }
      return { select: async () => ({ data: novas }) }
    }
    o.then = (ok: (r: unknown) => unknown) => ok({ data: t === "banco_transacoes" ? ids.filter(i => est.gravados.has(i)).map(id => ({ id })) : [], error: null })
    return o
  }
  return { supabase: { from: (t: string) => q(t) } }
})
vi.mock("@/app/lib/claude", () => ({ clienteClaude: () => null, FALLBACK: "", MODELO: "" }))

import { sincronizar, ingerirAsaas } from "@/app/lib/bancoServidor"

const tx = (n: number, extra: Record<string, unknown> = {}) => ({ id: `ft${n}`, value: 10, type: "PAYMENT_RECEIVED", date: "2099-01-05", description: `Mov ${n}`, ...extra })
let chamadas: string[] = []
function fakeAsaas(rotas: { extrato?: unknown[]; falhaExtrato?: number; pagamentos?: Record<string, unknown> }) {
  chamadas = []
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const u = String(url); chamadas.push(u)
    const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status })
    if (u.includes("/financialTransactions")) {
      if (rotas.falhaExtrato) return json({ errors: [] }, rotas.falhaExtrato)
      const off = Number(/offset=(\d+)/.exec(u)![1]), lim = Number(/limit=(\d+)/.exec(u)![1])
      const todas = rotas.extrato ?? []
      return json({ hasMore: off + lim < todas.length, totalCount: todas.length, offset: off, limit: lim, data: todas.slice(off, off + lim) })
    }
    if (u.includes("/finance/balance")) return json({ balance: 1234.56 })
    const p = /\/payments\/(.+)$/.exec(u)?.[1]
    if (p && rotas.pagamentos && p in rotas.pagamentos) return rotas.pagamentos[p] ? json(rotas.pagamentos[p]) : json({}, 500)
    return json({}, 404)
  }))
}
beforeEach(() => { est.cfg = { pluggy: { dataCorte: "2098-01-01" }, contas: [] }; est.upserts = []; est.gravados = new Set(); est.openiChamada = 0; process.env.ASAAS_API_KEY = "chave-fake" })
afterEach(() => { vi.unstubAllGlobals(); delete process.env.ASAAS_API_KEY; delete process.env.OPENI_API_KEY; delete process.env.OPENI_CONTAS })

describe("ingerirAsaas", () => {
  it("pagina com offset e limit=100 e grava com id asaas:<id>", async () => {
    fakeAsaas({ extrato: Array.from({ length: 230 }, (_, i) => tx(i)) })
    const r = await ingerirAsaas()
    expect(r.ok).toBe(true); expect(r.novas).toBe(230)
    expect(chamadas.filter(c => c.includes("/financialTransactions")).map(c => /offset=(\d+)/.exec(c)![1])).toEqual(["0", "100", "200"])
    expect(chamadas.every(c => !c.includes("limit=") || c.includes("limit=100"))).toBe(true)
    expect(est.upserts[0].id).toBe("asaas:ft0")
  })
  it("é idempotente: rodar duas vezes não duplica", async () => {
    fakeAsaas({ extrato: [tx(1), tx(2)] })
    expect((await ingerirAsaas()).novas).toBe(2)
    expect((await ingerirAsaas()).novas).toBe(0)
    expect(est.gravados.size).toBe(2)
  })
  it("sinal: entrada positiva (tipo entrada), saída e taxa viram saída", async () => {
    fakeAsaas({ extrato: [tx(1), tx(2, { value: -50, type: "TRANSFER" }), tx(3, { value: -1.99, type: "PAYMENT_FEE", description: "Taxa" })] })
    await ingerirAsaas()
    const l = est.upserts as unknown as { id: string; tipo: string; valor: number; conta_nome: string }[]
    expect(l.map(x => [x.tipo, x.valor, x.conta_nome])).toEqual([["entrada", 10, "Asaas"], ["saida", 50, "Asaas"], ["saida", 1.99, "Asaas"]])
  })
  it("taxa vira só sugestão de tarifa bancária (despesa)", async () => {
    fakeAsaas({ extrato: [tx(3, { value: -1.99, type: "PAYMENT_FEE" })] })
    await ingerirAsaas()
    const sg = est.upserts[0].sugestao as unknown as { acao: string; origem: string; lancamentos: { tipo: string; descricao: string }[] }
    expect(sg.acao).toBe("criar"); expect(sg.lancamentos[0].tipo).toBe("despesa"); expect(sg.lancamentos[0].descricao).toMatch(/Tarifa bancária/)
  })
  it("paymentId de cobrança do Digital vincula ao lançamento do pedido, sem criar receita", async () => {
    fakeAsaas({ extrato: [tx(1, { paymentId: "pay_1" }), tx(2, { paymentId: "pay_2" })], pagamentos: { pay_1: { externalReference: "DIG-0003:sinal" }, pay_2: { externalReference: null } } })
    await ingerirAsaas()
    const l = est.upserts
    expect(l[0].sugestao).toMatchObject({ acao: "vincular", lancamentoId: "dig-DIG-0003-sinal" })
    expect(l[1].sugestao).toBeUndefined()   // cobrança que não é do Digital: fluxo normal
  })
  it("cobrança que não pôde ser lida espera a próxima sincronização (não vira receita duplicada)", async () => {
    fakeAsaas({ extrato: [tx(1, { paymentId: "pay_1" }), tx(2)], pagamentos: { pay_1: null } })
    const r = await ingerirAsaas()
    expect(est.upserts.map(x => x.id)).toEqual(["asaas:ft2"]); expect(r.ok).toBe(false); expect(r.erro).toMatch(/próxima sincronização/)
  })
  it("grava o saldo no status e cria a conta de cadastro uma vez só", async () => {
    fakeAsaas({ extrato: [tx(1)] })
    await ingerirAsaas(); await ingerirAsaas()
    const st = est.cfg.pluggyStatus as { contas: { id: string; saldo: number }[] }
    expect(st.contas).toEqual([{ id: "asaas", nome: "Asaas", banco: "Asaas", saldo: 1234.56 }])
    expect((est.cfg.contas as { banco: string }[]).filter(c => c.banco === "Asaas")).toHaveLength(1)
  })
  it("sem ASAAS_API_KEY ou com erro do Asaas, devolve o motivo sem lançar", async () => {
    delete process.env.ASAAS_API_KEY
    expect((await ingerirAsaas()).ok).toBe(true)
    expect(JSON.stringify(est.cfg.pluggyStatus)).toMatch(/ASAAS_API_KEY/)
    process.env.ASAAS_API_KEY = "chave-fake"; fakeAsaas({ falhaExtrato: 401 })
    const r = await ingerirAsaas()
    expect(r.ok).toBe(false); expect(r.erro).toMatch(/Asaas respondeu 401/)
    expect((est.cfg.pluggyStatus as { erro: string }).erro).toMatch(/Asaas/)
  })
})

describe("sincronizar com o Asaas", () => {
  it("erro do Asaas não derruba a Openi (ela roda e o erro aparece)", async () => {
    process.env.OPENI_API_KEY = "k"; process.env.OPENI_CONTAS = JSON.stringify([{ item: "i1", conta: "conta-fake-9999", banco: "Itaú" }])
    fakeAsaas({ falhaExtrato: 500 })
    const r = await sincronizar()
    expect(est.openiChamada).toBe(1)
    expect(r.ok).toBe(false); expect(r.erro).toMatch(/Asaas respondeu 500/)
  })
})
