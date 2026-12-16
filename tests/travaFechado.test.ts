import { describe, it, expect } from "vitest"
import { motivoPedidoFechado, temPedidoFechado, clienteEstaEsperando, atrasadaNaConversaDoFelipe } from "@/app/lib/travaFechado"
import { contextoDaConversa } from "@/app/lib/pedidoAtendente"

// Caso real (15–16/12/2026): Claudeson, Dyamond Pharma, ORC-2026-332 fechado em 15/12, lote CLA-001
const card = { numero: "ORC-2026-332", nomeCliente: "Claudeson Dyamond Pharma", coluna: 5, preco: 0, quantidade: 3000, dimensoes: "x", dataFechamento: "2026-12-15", loteNumero: "CLA-001" }

describe("trava de pedido fechado (#396)", () => {
  it("dataFechamento ou lote travam; card em aberto não", () => {
    expect(temPedidoFechado([{ dataFechamento: "2026-12-15" }])).toBe(true)
    expect(temPedidoFechado([{ loteNumero: "CLA-001" }])).toBe(true)
    expect(temPedidoFechado([{ dataFechamento: null, loteNumero: "" }, {}])).toBe(false)
  })
  it("cliente A, B ou C trava; lead e indefinido seguem para as outras travas", () => {
    for (const n of ["A", "B", "C"]) expect(motivoPedidoFechado({ cards: [], nivel: n })).toMatch(/nível/)
    expect(motivoPedidoFechado({ cards: [], nivel: "lead" })).toBeNull()
    expect(motivoPedidoFechado({ cards: [], nivel: "indefinido" })).toBeNull()
  })
  it("o contexto da conversa do Claudeson marca o pedido como fechado", () => {
    const r = contextoDaConversa({
      conv: { jid: "558398208257@s.whatsapp.net", nome: "Claudeson Dyamond Pharma" }, cards: [card],
      vinculos: { "558398208257@s.whatsapp.net": "Claudeson Dyamond Pharma" } as never, mensagens: [{ from_me: false }],
    })
    expect(r.fechado).toBe(true)
    expect(motivoPedidoFechado({ cards: r.fechado ? [{ dataFechamento: "x" }] : [] })).toMatch(/fechado/)
  })
  it("'Vou fechar com vcs' e 'vou conversar com o cumpadre' não são espera de resposta", () => {
    expect(clienteEstaEsperando("Vou fechar com vcs")).toBe(false)
    expect(clienteEstaEsperando("vou conversar com o cumpadre")).toBe(false)
    expect(clienteEstaEsperando("Qual o prazo?")).toBe(true)
    expect(clienteEstaEsperando("Manda o pix")).toBe(true)
  })
  it("atrasada em conversa em que o Felipe escreveu (00h40 do caso): não entra", () => {
    const m = atrasadaNaConversaDoFelipe({ voceEscreveu24h: true, ultimaEhNossa: false, textoUltimaDoCliente: "vou conversar com o cumpadre" })
    expect(m).toMatch(/não está esperando/)
    expect(atrasadaNaConversaDoFelipe({ voceEscreveu24h: true, ultimaEhNossa: true, textoUltimaDoCliente: null })).toMatch(/nossa/)
  })
  it("atrasada com cliente esperando, ou sem o Felipe na conversa, segue", () => {
    expect(atrasadaNaConversaDoFelipe({ voceEscreveu24h: true, ultimaEhNossa: false, textoUltimaDoCliente: "Qual o valor?" })).toBeNull()
    expect(atrasadaNaConversaDoFelipe({ voceEscreveu24h: false, ultimaEhNossa: false, textoUltimaDoCliente: "ok" })).toBeNull()
  })
})
