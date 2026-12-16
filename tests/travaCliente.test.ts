import { describe, it, expect } from "vitest"
import { cardFechadoDoCliente, motivoTravaCliente, clienteEsperaResposta } from "@/app/lib/travaCliente"
import { contextoDaConversa } from "@/app/lib/pedidoAtendente"
import { COL_PERDIDO } from "@/app/types"

// Caso Claudeson (Dyamond Pharma), 15–16/12/2026: card ORC-2026-332 fechado em 15/12, lote CLA-001
const conv = { jid: "558398208257@s.whatsapp.net", nome: "Claudeson Dyamond Pharma" }
const card = { numero: "ORC-2026-332", nomeCliente: "Claudeson Dyamond Pharma", coluna: 5, preco: 9000, quantidade: 3000, dimensoes: "5x5x10", loteId: "CLA-001", dataFechamento: "2026-12-15" }

describe("trava de cliente fechado", () => {
  it("card com fechamento ou lote trava, mesmo sem a mensagem do fechamento no sistema", () => {
    expect(cardFechadoDoCliente([card], COL_PERDIDO)).toBe("ORC-2026-332")
    expect(cardFechadoDoCliente([{ ...card, loteId: null }], COL_PERDIDO)).toBe("ORC-2026-332")
    expect(cardFechadoDoCliente([{ ...card, dataFechamento: null }], COL_PERDIDO)).toBe("ORC-2026-332")
  })
  it("orçamento aberto ou perdido não trava", () => {
    expect(cardFechadoDoCliente([{ ...card, loteId: null, dataFechamento: null }], COL_PERDIDO)).toBeNull()
    expect(cardFechadoDoCliente([{ ...card, coluna: COL_PERDIDO }], COL_PERDIDO)).toBeNull()
  })
  it("contextoDaConversa expõe o card fechado do cliente da conversa", () => {
    const r = contextoDaConversa({ conv, cards: [card], mensagens: [{ from_me: true }, { from_me: false }] })
    expect(r.cardFechado).toBe("ORC-2026-332")
    expect(contextoDaConversa({ conv, cards: [{ ...card, loteId: null, dataFechamento: null }], mensagens: [{ from_me: false }] }).cardFechado).toBeNull()
  })
  it("motivo: card fechado e nível A/B/C seguram; lead e indefinido não", () => {
    expect(motivoTravaCliente({ cardFechado: "ORC-2026-332" })).toMatch(/ORC-2026-332/)
    expect(motivoTravaCliente({ cardFechado: null, nivel: "B" })).toMatch(/nível B/)
    expect(motivoTravaCliente({ cardFechado: null, nivel: "lead" })).toBeNull()
    expect(motivoTravaCliente({ cardFechado: null, nivel: "indefinido" })).toBeNull()
  })
  it("atrasada: 'vou fechar' e 'vou conversar com o cumpadre' não pedem resposta; pergunta pede", () => {
    const m = (...t: [boolean, string][]) => t.map(([from_me, corpo]) => ({ from_me, corpo }))
    expect(clienteEsperaResposta(m([true, "Segue a proposta"], [false, "Vou fechar com vcs"], [false, "Vou conversar com o cumpadre"]))).toBe(false)
    expect(clienteEsperaResposta(m([false, "Qual o prazo?"]))).toBe(true)
    expect(clienteEsperaResposta(m([false, "Qual o prazo?"], [true, "10 dias"]))).toBe(false)
  })
})
