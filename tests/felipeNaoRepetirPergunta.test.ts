import { describe, it, expect } from "vitest"
import { ENSINADO } from "@/app/lib/agenteAprende"

// Regressão: Douglas (559981834164), 15/12, perguntou "Quanto fica 500 unidades ?" e o agente
// respondeu pedindo a quantidade ("se seria mais umas 100, mil ou mais que isso?").
describe("lição fixa felipe-nao-repetir-pergunta", () => {
  const versoes = ENSINADO.filter(e => e.item.id === "felipe-nao-repetir-pergunta")
  const atual = versoes.sort((a, b) => b.v - a.v)[0]

  it("a versão mais nova é a que vale, e a antiga fica abaixo dela", () => {
    expect(versoes.length).toBeGreaterThanOrEqual(2)
    expect(atual.v).toBeGreaterThanOrEqual(21)
  })
  it("diz que quantidade já dita em qualquer mensagem nunca é perguntada de novo", () => {
    expect(atual.item.texto).toMatch(/já disse a quantidade em qualquer mensagem/)
    expect(atual.item.texto).toMatch(/nunca pergunto a quantidade de novo/)
  })
  it("manda responder o que ele perguntou, inclusive o preço, sem inventar valor", () => {
    expect(atual.item.texto).toMatch(/inclusive quando ele pergunta o preço/)
    expect(atual.item.texto).toMatch(/regras de faixa/)
    expect(atual.item.texto).toMatch(/não invento valor/)
  })
  it("o exemplo de pergunta de quantidade só vale quando o cliente ainda não disse a quantidade", () => {
    const t = atual.item.texto
    expect(t.indexOf("Só quando o cliente ainda não disse a quantidade")).toBeGreaterThan(-1)
    expect(t.indexOf("Só quando")).toBeLessThan(t.indexOf("seria mais umas 500"))
  })
  it("caso Douglas: a pergunta de preço com quantidade é exatamente o caso coberto", () => {
    expect(atual.item.texto).toContain("Quanto fica 500 unidades?")
  })
})
