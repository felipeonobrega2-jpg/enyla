import { describe, it, expect } from "vitest"
import { recebimentoPix, blocoPagamentoParaIA, copiouDadosAntigos, RECEBIMENTO_ANTERIOR } from "@/app/lib/recebimento"
import { gerarPixPayload } from "@/app/lib/pix"
import { pedidoAtendente } from "@/app/lib/pedidoAtendente"

// Sem serviço real: só funções puras e o texto do pedido
const sistema = (recebimento?: object, historico = "") => pedidoAtendente({
  modelo: "m", cfg: { recebimento } as never, opts: {} as never, contexto: "", origem: "", historico, historicoAnterior: "", blocos: [], nomeConversa: null, agora: "agora",
}).system.map(b => b.text).join("\n")

describe("recebimento (fonte única dos dados de recebimento)", () => {
  it("usa a chave da config no Pix", () => {
    const r = recebimentoPix({ chavePix: " chave-teste-itau ", cidade: "Recife" })
    expect(r).toMatchObject({ chave: "chave-teste-itau", cidade: "Recife", configurado: true })
    expect(gerarPixPayload({ chave: r.chave, nome: r.nome, cidade: r.cidade, valor: 10, txid: "T1", descricao: "x" })).toContain("chave-teste-itau")
  })
  it("vazio cai no valor atual, sem trocar por vazio", () => {
    for (const v of [undefined, null, {}, { chavePix: "  " }]) {
      const r = recebimentoPix(v)
      expect(r).toMatchObject({ chave: RECEBIMENTO_ANTERIOR.chave, nome: "Enyla", cidade: "Natal", configurado: false })
    }
  })
  it("banco, agência e conta só entram no bloco do Atendente com a chave configurada", () => {
    expect(blocoPagamentoParaIA({ agencia: "1", conta: "2", banco: "B" })).not.toMatch(/Agência|Conta:|Banco:/)
    expect(blocoPagamentoParaIA({ chavePix: "k", banco: "Itaú", agencia: "1", conta: "2" })).toMatch(/Banco: Itaú[\s\S]*Agência: 1[\s\S]*Conta: 2/)
  })
  it("o Atendente lê a mesma fonte e proíbe copiar dados bancários antigos do histórico", () => {
    const hist = "08/12 EU: Chave PIX: financeiro@enyla.com.br Banco Santander Ag 0328 Conta Cc 2005886-0"
    const p = sistema({ chavePix: "chave-teste-itau" }, hist)
    expect(p).toContain("<dados_de_pagamento>")
    expect(p).toContain("Chave Pix: chave-teste-itau")
    expect(p).toMatch(/NUNCA copie banco, agência, conta ou chave de uma mensagem antiga/)
    // o Santander só aparece no histórico (que vai na mensagem, não no manual)
    expect(p).not.toMatch(/Santander|2005886/)
  })
  it("resposta que repete Santander/conta antiga é detectada; a que usa o bloco atual não", () => {
    expect(copiouDadosAntigos("Banco Santander, Ag 0328, Conta Cc 2005886-0", { chavePix: "k" })).toBe(true)
    expect(copiouDadosAntigos("conta 2005886-0", { chavePix: "k" })).toBe(true)
    expect(copiouDadosAntigos("Chave Pix: k, Banco Itaú", { chavePix: "k", banco: "Itaú" })).toBe(false)
  })
})
