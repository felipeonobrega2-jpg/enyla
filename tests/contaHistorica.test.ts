import { describe, it, expect, vi, beforeEach } from "vitest"

// Só dados fictícios. Sem Pluggy, Openi, Asaas ou WhatsApp reais.
const est = vi.hoisted(() => ({ cfg: {} as Record<string, unknown>, atualizar: [] as string[], contasLidas: [] as string[], txLidas: [] as string[], salvo: {} as Record<string, unknown> }))
vi.mock("@/app/lib/configAtomica", () => ({
  lerConfigLinha: vi.fn(async () => ({ data: { data: est.cfg } })),
  gravarCampos: vi.fn(async (c: Record<string, unknown>) => { est.salvo = { ...est.salvo, ...c }; est.cfg = { ...est.cfg, ...c }; return {} }),
  mudarConfig: vi.fn(async () => est.cfg),
}))
vi.mock("@/app/lib/pluggy", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/app/lib/pluggy")>()),
  pluggyConfigurada: () => true,
  atualizarItem: vi.fn(async (id: string) => { est.atualizar.push(id); return { ok: true } }),
  item: vi.fn(async () => ({ ok: true, dados: { lastUpdatedAt: new Date().toISOString(), status: "UPDATED" } })),
  contas: vi.fn(async (id: string) => { est.contasLidas.push(id); return { ok: true, dados: { results: [{ id: `c-${id}`, type: "BANK", number: "1111", balance: 5 }] } } }),
  transacoes: vi.fn(async (id: string) => { est.txLidas.push(id); return { ok: true, lista: [] } }),
}))
vi.mock("@/app/lib/supabase", () => {
  const q = () => {
    const o: Record<string, unknown> = {}
    for (const k of ["select", "eq", "is", "not", "order", "limit", "in", "range", "update"]) o[k] = () => o
    o.upsert = (l: unknown[]) => ({ select: async () => ({ data: l }) })
    o.then = (ok: (r: unknown) => unknown) => ok({ data: [], error: null })
    return o
  }
  return { supabase: { from: () => q() } }
})
vi.mock("@/app/lib/claude", () => ({ clienteClaude: () => null, FALLBACK: "", MODELO: "" }))

import { sincronizar } from "@/app/lib/bancoServidor"
import { itemHistorico, contaHistorica, itensAtivosPluggy } from "@/app/lib/banco"

const velho = "2026-11-27T10:00:00.000Z"
beforeEach(() => {
  // Na Vercel o build tem as chaves reais no ambiente: sem isto o sync manual pediria resync à Openi e esperaria até 25 s.
  for (const k of ["OPENI_API_KEY", "OPENI_CONTAS", "ASAAS_API_KEY"]) vi.stubEnv(k, "")
  est.atualizar = []; est.contasLidas = []; est.txLidas = []; est.salvo = {}
  est.cfg = {
    pluggy: { itens: [{ id: "it-santander", nome: "Santander" }, { id: "it-itau", nome: "Itaú" }], dataCorte: "2026-11-10" },
    contas: [
      { id: "cad-santander", nome: "Santander", banco: "Santander", ativa: false },
      { id: "cad-itau", nome: "Itaú", banco: "Itaú", ativa: true },
    ],
    contasDoBanco: { "c-it-santander": { "cad-santander": 3 }, "c-it-itau": { "cad-itau": 3 } },
    pluggyStatus: { em: velho, novas: 0, contas: [{ id: "c-it-santander", nome: "Santander · 0000", banco: "Santander", saldo: 12 }], bancos: [{ banco: "Santander", atualizadoEm: velho, parado: true, motivo: null }] },
  }
})

describe("conta histórica (conta de cadastro desativada)", () => {
  it("item histórico não recebe atualizarItem, contas nem transações; a ativa sincroniza como antes", async () => {
    const r = await sincronizar({ manual: true })
    expect(est.atualizar).toEqual(["it-itau"])
    expect(est.contasLidas).toEqual(["it-itau"])
    expect(est.txLidas).toEqual(["c-it-itau"])
    expect(r.porConta?.map(p => p.conta)).toEqual(["Itaú · 1111"])
  })

  it("não vira banco parado e o último saldo fica marcado como histórico", async () => {
    await sincronizar()
    const st = est.cfg.pluggyStatus as { bancos: { banco: string; parado: boolean; historico?: boolean; atualizadoEm: string | null }[]; contas: { banco: string; saldo: number | null; historico?: boolean }[] }
    const s = st.bancos.find(b => b.banco === "Santander")!
    expect(s).toMatchObject({ parado: false, historico: true, atualizadoEm: velho })
    expect(st.contas.find(c => c.banco === "Santander")).toMatchObject({ saldo: 12, historico: true })
    expect(st.bancos.filter(b => b.parado && b.banco !== "Asaas")).toEqual([])   // o Asaas não está configurado no teste
  })

  it("reativar a conta volta a sincronizar", async () => {
    ;(est.cfg.contas as { ativa: boolean }[])[0].ativa = true
    await sincronizar()
    expect(est.atualizar.sort()).toEqual(["it-itau", "it-santander"])
  })
})

describe("regras puras", () => {
  const cad = [{ id: "a", banco: "Santander", ativa: false }, { id: "b", banco: "Itaú" }]
  it("historico: true no item vale sem olhar o cadastro", () => {
    expect(itemHistorico({ id: "x", nome: "Itaú", historico: true }, cad, undefined, undefined)).toBe(true)
  })
  it("sem mapa nem status, vale o nome do banco; conta omitida (ativa) não é histórica", () => {
    expect(itemHistorico({ id: "x", nome: "Santander" }, cad, undefined, undefined)).toBe(true)
    expect(itemHistorico({ id: "x", nome: "Itaú" }, cad, undefined, undefined)).toBe(false)
    expect(itemHistorico({ id: "x" }, cad, undefined, undefined)).toBe(false)
  })
  it("Openi: conta apontada por contasDoBanco para cadastro inativo é histórica", () => {
    expect(contaHistorica(cad, { "conta-1": { a: 1 } }, "conta-1", "Itaú")).toBe(true)
    expect(contaHistorica(cad, { "conta-2": { b: 1 } }, "conta-2", "Santander")).toBe(false)
  })
  it("a pendência 'banco conectado' conta só os bancos ativos", () => {
    expect(itensAtivosPluggy({ pluggy: { itens: [{ id: "1", nome: "Santander" }] }, contas: cad })).toBe(0)
    expect(itensAtivosPluggy({ pluggy: { itens: [{ id: "1", nome: "Santander" }, { id: "2", nome: "Itaú" }] }, contas: cad })).toBe(1)
  })
})
