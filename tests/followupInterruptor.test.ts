// Interruptor próprio do Follow-up (followupAuto.ligado): ausente = ligado; false = não pega a rodada nem envia.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { ehErro } from "@/app/lib/agendador"

const e = vi.hoisted(() => ({ cfg: {} as Record<string, unknown> }))
const ligado = { ligado: true, horario: { dias: [0, 1, 2, 3, 4, 5, 6], inicio: "00:00", fim: "24:00" } }

describe("talvezFollowUps com followupAuto", () => {
  beforeEach(() => { vi.resetModules() })
  async function rodar(cfg: Record<string, unknown>) {
    vi.doMock("@/app/lib/atendenteServidor", async (orig) => ({ ...(await orig() as object), lerConfigAtendente: vi.fn(async () => cfg) }))
    vi.doMock("@/app/lib/registroAgente", async (orig) => ({ ...(await orig() as object), lerRegistros: vi.fn(async () => null), lerIdsAgente: vi.fn(async () => null) }))
    const m = await import("@/app/lib/agenteAuto")
    const r = await m.talvezFollowUps().catch(x => `erro: ${String(x)}`)
    return r
  }
  it("false: devolve 'follow-up desligado' antes de pegar a rodada", async () => {
    e.cfg = { agenteAuto: ligado, followupAuto: { ligado: false } }
    const r = await rodar(e.cfg)
    expect(r).toBe("follow-up desligado")
    expect(ehErro(r)).toBe(false)
  })
  it("ausente ou true: não é barrado pelo interruptor", async () => {
    for (const extra of [{}, { followupAuto: { ligado: true } }]) {
      const r = await rodar({ agenteAuto: ligado, ...extra })
      expect(r).not.toBe("follow-up desligado")
    }
  })
})

describe("ordenar_funcionario followup", () => {
  // horarioDeFollowUp() só libera 8h–20h de Brasília: fixa o relógio numa quarta às 10h (13:00 UTC)
  // para o teste não depender da hora em que o CI roda. Só o Date é falso; timers continuam reais.
  beforeEach(() => {
    vi.resetModules()
    vi.useFakeTimers({ toFake: ["Date"] })
    vi.setSystemTime(new Date("2026-12-16T13:00:00Z"))
  })
  afterEach(() => { vi.useRealTimers() })
  async function travas(cfg: Record<string, unknown>, id: string) {
    vi.doMock("@/app/lib/agenteAuto", () => ({ lerCfg: vi.fn(async () => cfg) }))
    vi.doMock("@/app/lib/supabase", () => ({ supabase: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) } }))
    const { travasAntesDeRedigir } = await import("@/app/lib/ordemDireta")
    return travasAntesDeRedigir({ id } as never, { jid: "5511999990001@s.whatsapp.net" } as never)
  }
  it("false: 409 'follow-up desligado' só para o followup", async () => {
    const cfg = { agenteAuto: ligado, followupAuto: { ligado: false } }
    expect(await travas(cfg, "followup")).toMatchObject({ recusa: true, status: 409, motivo: "follow-up desligado" })
    expect(await travas(cfg, "atendente")).toBeNull()
  })
  it("ausente ou true: followup passa", async () => {
    expect(await travas({ agenteAuto: ligado }, "followup")).toBeNull()
    expect(await travas({ agenteAuto: ligado, followupAuto: { ligado: true } }, "followup")).toBeNull()
  })
})
