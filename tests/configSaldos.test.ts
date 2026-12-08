import { describe, it, expect, vi, beforeEach } from "vitest"
const est = vi.hoisted(() => ({ cfg: {} as Record<string, unknown> }))
vi.mock("@/app/lib/configAtomica", () => ({
  mudarConfig: vi.fn(async (f: (d: Record<string, unknown>) => Record<string, unknown> | null) => {
    const m = f(est.cfg); if (m) est.cfg = Object.fromEntries(Object.entries({ ...est.cfg, ...m }).filter(([, v]) => v !== undefined)); return est.cfg
  }),
}))
import { POST } from "@/app/api/config/route"

const post = (body: unknown) => POST(new Request("http://x/api/config", { method: "POST", body: JSON.stringify(body) }) as never)
beforeEach(() => {
  for (const k of ["OPENI_API_KEY", "OPENI_CONTAS", "ASAAS_API_KEY"]) vi.stubEnv(k, "")
  est.cfg = { contas: [{ id: "a", nome: "A", saldo: 1 }], saldosDoBanco: { a: { saldo: 5, em: "2026-12-08T10:00:00.000Z", fonte: "openi" } }, outro: "x" }
})
describe("POST /api/config e saldos", () => {
  it("mudar contas[].saldo grava saldosManuaisEm", async () => {
    await post({ contas: [{ id: "a", nome: "A", saldo: 2 }], outro: "x" })
    expect((est.cfg.saldosManuaisEm as Record<string, string>).a).toBeTruthy()
  })
  it("salvar sem mudar não grava; a tela não apaga nem troca saldosDoBanco", async () => {
    await post({ contas: [{ id: "a", nome: "A", saldo: 1 }], outro: "y", saldosDoBanco: {}, saldosManuaisEm: { a: "2030-01-01" } })
    expect(est.cfg.saldosManuaisEm).toBeUndefined()
    expect((est.cfg.saldosDoBanco as Record<string, { saldo: number }>).a.saldo).toBe(5)
  })
})
