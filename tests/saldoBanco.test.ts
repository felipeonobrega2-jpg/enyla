import { describe, it, expect, vi, beforeEach } from "vitest"

// Só dados fictícios. Sem Pluggy, Openi, Asaas reais.
const est = vi.hoisted(() => ({ cfg: {} as Record<string, unknown>, openi: {} as Record<string, unknown> }))
vi.mock("@/app/lib/configAtomica", () => ({
  lerConfigLinha: vi.fn(async () => ({ data: { data: est.cfg } })),
  gravarCampos: vi.fn(async () => ({})),
  mudarConfig: vi.fn(async (f: (d: Record<string, unknown>) => Record<string, unknown> | null) => { const m = f(est.cfg); if (m) est.cfg = { ...est.cfg, ...m }; return est.cfg }),
}))
vi.mock("@/app/lib/openi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/lib/openi")>()),
  openiJunto: () => true,
  lerContasOpeni: () => [{ item: "i1", conta: "o-itau", banco: "Itaú" }, { item: "i1", conta: "o-mp", banco: "Mercado Pago" }, { item: "i2", conta: "o-velha", banco: "Velha" }],
  contasOpeni: vi.fn(async (id: string) => { const r = est.openi[id]; return r === "erro" ? { ok: false, dados: null, erro: "x" } : { ok: true, dados: r } }),
}))
vi.mock("@/app/lib/supabase", () => ({ supabase: { from: () => ({}) } }))
vi.mock("@/app/lib/claude", () => ({ clienteClaude: () => null, FALLBACK: "", MODELO: "" }))

import { atualizarSaldosDoBanco } from "@/app/lib/bancoServidor"
import { saldoAtualDaConta, numeroDoSaldo, contasComSaldoMudado } from "@/app/lib/saldoBanco"

const EM = "2026-12-08T12:00:00.000Z"
beforeEach(() => {
  for (const k of ["OPENI_API_KEY", "OPENI_CONTAS", "ASAAS_API_KEY"]) vi.stubEnv(k, "")
  est.openi = { i1: { data: [{ id: "o-itau", currentBalance: "18439.06", updatedAt: EM }, { id: "o-mp", currentBalance: "" }] }, i2: { data: [{ id: "o-velha", currentBalance: "5" }] } }
  est.cfg = {
    contas: [{ id: "c-itau", banco: "Itaú", ativa: true }, { id: "c-mp", banco: "Mercado Pago", ativa: true }, { id: "c-velha", banco: "Velha", ativa: false }, { id: "c-san", banco: "Santander", ativa: true }, { id: "c-asaas", banco: "Asaas", ativa: true }],
    contasDoBanco: { "o-itau": { "c-itau": 1 }, "o-mp": { "c-mp": 1 }, "o-velha": { "c-velha": 1 }, "p-san": { "c-san": 1 }, asaas: { "c-asaas": 1 } },
    saldosDoBanco: { "c-mp": { saldo: 7, em: "2026-12-01T00:00:00.000Z", fonte: "openi" } },
    pluggyStatus: { em: EM, novas: 0, contas: [{ id: "p-san", nome: "Santander", banco: "Santander", saldo: 50 }, { id: "asaas", nome: "Asaas", banco: "Asaas", saldo: 9.5 }] },
  }
})

describe("saldo do banco", () => {
  it("Openi texto, Pluggy e Asaas gravam na conta de cadastro certa; sem saldo ou histórica não mexe", async () => {
    expect((await atualizarSaldosDoBanco()).ok).toBe(true)
    const s = est.cfg.saldosDoBanco as Record<string, { saldo: number; em: string; fonte: string }>
    expect(s["c-itau"]).toEqual({ saldo: 18439.06, em: EM, fonte: "openi" })
    expect(s["c-san"]).toMatchObject({ saldo: 50, fonte: "pluggy", em: EM })
    expect(s["c-asaas"]).toMatchObject({ saldo: 9.5, fonte: "asaas" })
    expect(s["c-mp"].saldo).toBe(7)       // API deu vazio: fica o gravado
    expect(s["c-velha"]).toBeUndefined()  // inativa
  })
  it("erro da Openi não derruba nem apaga", async () => {
    est.openi = { i1: "erro", i2: "erro" }
    expect((await atualizarSaldosDoBanco()).ok).toBe(true)
    expect((est.cfg.saldosDoBanco as Record<string, unknown>)["c-itau"]).toBeUndefined()
    expect((est.cfg.saldosDoBanco as Record<string, { saldo: number }>)["c-mp"].saldo).toBe(7)
  })
  it("duas contas do banco na mesma conta de cadastro: ambíguo, não grava", async () => {
    est.cfg.contasDoBanco = { ...(est.cfg.contasDoBanco as object), "p-san": { "c-itau": 1 } }
    await atualizarSaldosDoBanco()
    expect((est.cfg.saldosDoBanco as Record<string, unknown>)["c-itau"]).toBeUndefined()
  })
})

describe("exibição e edição manual", () => {
  const conta = { id: "c1", saldo: 10 }
  const banco = { c1: { saldo: 99, em: "2026-12-08T12:00:00.000Z", fonte: "openi" as const } }
  it("banco mais novo → banco; manual mais nova → manual; sem banco → manual", () => {
    expect(saldoAtualDaConta(conta, banco, { c1: "2026-12-08T11:00:00.000Z" }).saldo).toBe(99)
    expect(saldoAtualDaConta(conta, banco, undefined).doBanco?.fonte).toBe("openi")
    expect(saldoAtualDaConta(conta, banco, { c1: "2026-12-08T13:00:00.000Z" })).toEqual({ saldo: 10 })
    expect(saldoAtualDaConta(conta, undefined, undefined)).toEqual({ saldo: 10 })
  })
  it("conversão do texto", () => {
    expect(numeroDoSaldo("18439.06")).toBe(18439.06)
    expect([numeroDoSaldo(""), numeroDoSaldo(undefined), numeroDoSaldo("abc")]).toEqual([null, null, null])
  })
  it("saldo mudado (inclusive apagado) é detectado; igual não", () => {
    expect(contasComSaldoMudado([{ id: "a", saldo: 2 }, { id: "b" }, { id: "c", saldo: 1 }], [{ id: "a", saldo: 1 }, { id: "b", saldo: 5 }, { id: "c", saldo: 1 }])).toEqual(["a", "b"])
  })
})
