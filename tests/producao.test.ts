import { describe, it, expect } from "vitest"
import { desfazerMovimentosAteColuna, movimentosPorEtapa, normalizarProducao, MovimentoFornecedor } from "@/app/lib/producao"
import { config } from "./fixtures"

const k = "card-1"
const mov = (id: string, etapa: MovimentoFornecedor["etapa"], recebido?: boolean, key = k): MovimentoFornecedor =>
  ({ id, pedidoKey: key, pedidoLabel: "P", fornecedorId: "jero", etapa, enviadoEm: "2026-10-01", recebidoEm: recebido ? "2026-10-05" : undefined })

describe("voltar o pedido no quadro", () => {
  const base = normalizarProducao({ movimentos: [
    mov("auto-a", "arte", true), mov("auto-i", "impressao", true), mov("auto-c", "acabamento"),
    mov("manual", "colagem"), mov("auto-outro", "arte", false, "card-2"),
  ] })
  const ids = (c: number) => desfazerMovimentosAteColuna(base, k, c)?.map(m => `${m.id}${m.recebidoEm ? "✓" : ""}`)

  it("de acabamento para impressão: some o envio ao acabamento e a impressão reabre", () => {
    expect(ids(5)).toEqual(["auto-a✓", "auto-i", "manual", "auto-outro"])
  })
  it("para orçamento: somem todos os envios automáticos do pedido; manuais e de outros pedidos ficam", () => {
    expect(ids(0)).toEqual(["manual", "auto-outro"])
  })
  it("sem mudança quando ainda está depois de tudo", () => {
    expect(desfazerMovimentosAteColuna(base, k, 8)).toBeNull()
  })
})

describe("automação de envios (#350)", () => {
  const p = normalizarProducao(config().producao)
  it("mover para impressão/acabamento não cria envio com a data de hoje", () => {
    for (const col of [2, 5, 6, 7]) expect(movimentosPorEtapa(p, k, col, "2026-10-01")).toBeNull()
  })
  it("envio registrado com data real vale e é fechado ao avançar", () => {
    const enviado = { ...p, movimentos: [mov("m1", "impressao")] }
    const r = movimentosPorEtapa(enviado, k, 6, "2026-10-03")!
    expect(r[0].enviadoEm).toBe("2026-10-01")
    expect(r[0].recebidoEm).toBe("2026-10-03")
  })
  it("não fecha movimento sem envio real", () => {
    const semEnvio = { ...p, movimentos: [{ ...mov("m1", "impressao"), enviadoEm: "" }] }
    expect(movimentosPorEtapa(semEnvio, k, 6, "2026-10-03")).toBeNull()
  })
})
