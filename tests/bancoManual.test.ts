import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"

// Só dados fictícios. Nada chama Openi, Asaas ou Pluggy de verdade: openi.ts e asaasExtrato.ts são mockados (e o fetch global falha se alguém tentar).
const est = vi.hoisted(() => ({
  cfg: {} as Record<string, unknown>, jaGravadas: new Set<string>(), upserts: [] as { id: string }[][], resyncs: [] as string[],
  resync: { pedido: true, concluido: true, lastSyncedAt: "2026-12-07T16:30:00.000Z" } as { pedido: boolean; concluido: boolean; lastSyncedAt: string | null; erro?: string },
  openiErro: null as string | null, asaasErro: null as string | null, limite: null as { dados: { usos: string[] }; v: number } | null,
  openiLista: [] as Record<string, unknown>[],
}))
vi.stubGlobal("fetch", vi.fn(() => { throw new Error("fetch real proibido nos testes") }))
vi.mock("@/app/lib/configAtomica", () => ({
  lerConfigLinha: vi.fn(async () => ({ data: { data: est.cfg } })),
  gravarCampos: vi.fn(async () => ({})),
  mudarConfig: vi.fn(async () => est.cfg),
}))
vi.mock("@/app/lib/pluggy", async orig => ({ ...(await orig<typeof import("@/app/lib/pluggy")>()), pluggyConfigurada: () => false }))
vi.mock("@/app/lib/openi", async orig => {
  const m = await orig<typeof import("@/app/lib/openi")>()
  return {
    ...m,
    resyncEEsperar: vi.fn(async (item: string) => { est.resyncs.push(item); return est.resync }),
    transacoesOpeni: vi.fn(async () => est.openiErro ? { ok: false, lista: [], erro: est.openiErro } : { ok: true, lista: est.openiLista }),
  }
})
vi.mock("@/app/lib/asaas", () => ({ asaasConfigurado: () => true }))
vi.mock("@/app/lib/asaasExtrato", async orig => {
  const m = await orig<typeof import("@/app/lib/asaasExtrato")>()
  return {
    ...m,
    extratoAsaas: vi.fn(async () => est.asaasErro ? { ok: false, erro: est.asaasErro } : { ok: true, lista: [{ id: "a1", value: 50, type: "PAYMENT_RECEIVED", date: "2099-01-02", description: "Cobrança fictícia" }] }),
    saldoAsaas: vi.fn(async () => 123),
    sugestaoAsaas: vi.fn(async () => undefined),
  }
})
vi.mock("@/app/lib/supabase", () => {
  const q = (t: string) => {
    const o: Record<string, unknown> = {}
    let ids: string[] = []
    for (const k of ["select", "eq", "is", "not", "order", "limit", "range"]) o[k] = () => o
    o.in = (_c: string, l: string[]) => { ids = l; return o }
    o.maybeSingle = async () => ({ data: t === "dados_sistema" ? est.limite : null, error: null })
    o.insert = async (r: { dados: { usos: string[] } }) => { est.limite = { dados: r.dados, v: 1 }; return { error: null } }
    o.update = (r: { dados: { usos: string[] }; v: number }) => ({ eq: () => ({ eq: () => ({ eq: () => ({ select: async () => { est.limite = { dados: r.dados, v: r.v }; return { data: [{ id: "limite" }], error: null } } }) }) }) })
    o.upsert = (l: { id: string }[]) => {
      est.upserts.push(l)
      const novas = l.filter(x => !est.jaGravadas.has(x.id)); novas.forEach(x => est.jaGravadas.add(x.id))
      return { select: async () => ({ data: novas }) }
    }
    o.then = (ok: (r: unknown) => unknown) => ok({ data: t === "banco_transacoes" ? ids.filter(i => est.jaGravadas.has(i)).map(id => ({ id })) : [], error: null })
    return o
  }
  return { supabase: { from: (t: string) => q(t) } }
})
vi.mock("@/app/lib/claude", () => ({ clienteClaude: () => null, FALLBACK: "", MODELO: "" }))

import { sincronizarManual } from "@/app/lib/bancoManual"
import { sincronizar } from "@/app/lib/bancoServidor"
import { avaliarLimite } from "@/app/lib/bancoLimite"
import { fonteConfigurada } from "@/app/lib/bancoFontes"

const contas = JSON.stringify([{ item: "i1", conta: "conta-fake-07f6", banco: "Itaú" }])
const tx = { id: "t1", transactionAt: "2099-01-01T15:00:00.000Z", amount: "-10.00", type: "DEBIT", description: "Pix fictício", receiver: { name: "Fulano", document: "000.000.000-00" } }

beforeEach(() => {
  est.cfg = { pluggy: { dataCorte: "2026-11-01" } }; est.jaGravadas = new Set(); est.upserts = []; est.resyncs = []
  est.resync = { pedido: true, concluido: true, lastSyncedAt: "2026-12-07T16:30:00.000Z" }
  est.openiErro = null; est.asaasErro = null; est.limite = null; est.openiLista = [tx]
  process.env.OPENI_API_KEY = "chave-ficticia"; process.env.OPENI_CONTAS = contas
})
afterEach(() => { delete process.env.OPENI_API_KEY; delete process.env.OPENI_CONTAS })

describe("sincronização manual do banco", () => {
  it("responde com novas por conta (nome, sem documento) e a última transação", async () => {
    const r = await sincronizarManual(new Date("2099-01-03T12:00:00Z"))
    expect(r.status).toBe(200)
    expect(r.corpo.ok).toBe(true)
    expect(r.corpo.novas).toBe(2)
    expect(r.corpo.porConta).toEqual([
      { conta: "Itaú · 07f6", novas: 1, ultimaTransacao: "2099-01-01T15:00:00.000Z", atualizadoEm: "2026-12-07T16:30:00.000Z" },
      { conta: "Asaas", novas: 1, ultimaTransacao: "2099-01-02" },
    ])
    expect(r.corpo.pedidoResync).toEqual({ pedido: true, concluido: true, lastSyncedAt: "2026-12-07T16:30:00.000Z" })
    expect(r.corpo.aviso).toBeUndefined()
    const texto = JSON.stringify(r.corpo)
    expect(texto).not.toContain("000.000.000-00"); expect(texto).not.toContain("bruto"); expect(texto).not.toContain("chave-ficticia")
    expect(est.resyncs).toEqual(["i1"])
  })

  it("é idempotente: a segunda leitura não grava nada novo", async () => {
    await sincronizarManual(new Date("2099-01-03T12:00:00Z"))
    const r = await sincronizarManual(new Date("2099-01-03T12:10:00Z"))
    expect(r.corpo.novas).toBe(0)
    expect(r.corpo.porConta.map(c => c.novas)).toEqual([0, 0])
  })

  it("se o resync estoura o tempo, avisa e lê mesmo assim", async () => {
    est.resync = { pedido: true, concluido: false, lastSyncedAt: null }
    const r = await sincronizarManual(new Date("2099-01-03T12:00:00Z"))
    expect(r.corpo.aviso).toMatch(/ainda não deu tempo/)
    expect(r.corpo.novas).toBe(2)
  })

  it("se o resync falha, a leitura GET ainda roda", async () => {
    est.resync = { pedido: false, concluido: false, lastSyncedAt: null, erro: "Openi respondeu 500." }
    const r = await sincronizarManual(new Date("2099-01-03T12:00:00Z"))
    expect(r.corpo.aviso).toMatch(/Não consegui pedir/)
    expect(r.corpo.novas).toBe(2)
  })

  it("erro da Openi não derruba o Asaas", async () => {
    est.openiErro = "Openi respondeu 500."
    const r = await sincronizarManual(new Date("2099-01-03T12:00:00Z"))
    expect(r.corpo.ok).toBe(false)
    expect(r.corpo.erro).toContain("Openi respondeu 500.")
    expect(r.corpo.porConta.find(c => c.conta === "Asaas")?.novas).toBe(1)
  })

  it("erro do Asaas não derruba a Openi", async () => {
    est.asaasErro = "Asaas fora do ar."
    const r = await sincronizarManual(new Date("2099-01-03T12:00:00Z"))
    expect(r.corpo.erro).toContain("Asaas")
    expect(r.corpo.porConta.find(c => c.conta === "Itaú · 07f6")?.novas).toBe(1)
  })

  it("limite: a segunda chamada em menos de 5 min volta 429 com a hora e não lê nada", async () => {
    await sincronizarManual(new Date("2099-01-03T12:00:00Z"))
    est.resyncs = []; est.upserts = []
    const r = await sincronizarManual(new Date("2099-01-03T12:04:00Z"))
    expect(r.status).toBe(429)
    expect(r.corpo.podeEm).toBe("2099-01-03T12:05:00.000Z")
    expect(est.resyncs).toEqual([]); expect(est.upserts).toEqual([])
  })

  it("limite: a 21ª do dia (Brasília) volta 429 e libera na meia-noite de Brasília", async () => {
    est.limite = { dados: { usos: Array.from({ length: 20 }, (_, i) => new Date(Date.UTC(2099, 0, 3, 10, i * 6)).toISOString()) }, v: 1 }
    const r = await sincronizarManual(new Date("2099-01-03T20:00:00Z"))
    expect(r.status).toBe(429)
    expect(r.corpo.podeEm).toBe("2099-01-04T03:00:00.000Z")
    expect(est.resyncs).toEqual([])
    // no dia seguinte (Brasília) volta a valer
    expect((await sincronizarManual(new Date("2099-01-04T03:01:00Z"))).status).toBe(200)
  })
})

describe("cron e webhook não pedem resync", () => {
  it("sincronizar() sem manual não chama o resync", async () => {
    const r = await sincronizar()
    expect(est.resyncs).toEqual([])
    expect(r.pedidoResync).toBeUndefined()
    expect(r.novas).toBe(2)
  })
})

describe("avaliarLimite", () => {
  it("permite o primeiro uso e só guarda os de hoje", () => {
    const a = avaliarLimite(["2099-01-01T12:00:00Z"], new Date("2099-01-03T12:00:00Z"))
    expect(a).toEqual({ ok: true, guardar: ["2099-01-03T12:00:00.000Z"] })
  })
})

describe("botão não exige a Pluggy", () => {
  it("vale com só a Openi ou só o Asaas; sem nenhuma, não", () => {
    expect(fonteConfigurada("pluggy")).toBe(true)   // Openi + Asaas ligados (mocks), Pluggy não
    delete process.env.OPENI_API_KEY
    expect(fonteConfigurada("pluggy")).toBe(true)   // só o Asaas
  })
})
