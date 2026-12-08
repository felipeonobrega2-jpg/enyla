import { describe, it, expect } from "vitest"
import { resumirDigital, type PedidoDigital } from "@/app/lib/digitalSemanal"

// quarta 2026-12-09 15:00 em Brasília; a semana começa na segunda 2026-12-07
const agora = Date.parse("2026-12-09T18:00:00Z")
const ped = (status: string, criado: string, valor = 0, extra: Partial<PedidoDigital> = {}): PedidoDigital => ({ status, criado_em: criado, atualizado_em: criado, valor_pago: valor, ...extra })

describe("resumirDigital", () => {
  const r = resumirDigital([
    ped("pago", "2026-12-07T13:00:00Z", 100),
    ped("sinal_pago", "2026-12-08T13:00:00Z", 50),
    ped("aguardando_pagamento", "2026-12-08T14:00:00Z"),
    ped("cancelado", "2026-12-08T14:00:00Z", 999),
    ped("estornado", "2026-12-08T14:00:00Z", 999),
    ped("pago", "2026-12-01T13:00:00Z", 300),
    ped("pago", "2026-12-08T10:00:00Z", 70, { mp_pagamentos: [{ status: "refunded", em: "2026-12-08T11:00:00Z" }] }),
  ], agora)
  it("semana atual: pagos, sem pagamento, receita e ticket, sem estornados/cancelados", () => {
    const s = r.porSemana[r.porSemana.length - 1]
    expect(s).toMatchObject({ de: "2026-12-07", pagos: 2, semPagamento: 1, receitaPaga: 150, ticketMedio: 75 })
  })
  it("semana anterior e últimos 30 dias", () => {
    expect(r.porSemana[r.porSemana.length - 2]).toMatchObject({ de: "2026-11-30", pagos: 1, receitaPaga: 300 })
    expect(r.ultimos30Dias).toMatchObject({ pagos: 3, semPagamento: 1, receitaPaga: 450, ticketMedio: 150 })
    expect(r.metaPedidosPorSemana).toBe(8)
  })
  it("sem pedidos: ticket 0", () => {
    expect(resumirDigital([], agora).ultimos30Dias.ticketMedio).toBe(0)
  })
})
