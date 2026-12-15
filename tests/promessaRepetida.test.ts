import { describe, it, expect } from "vitest"
import { decidirPromessaRepetida, jaPrometeuSemPreco, prometeVoltar, foraDoMotorDigital, TEXTO_SEM_PROMESSA } from "../app/lib/promessaRepetida"

// Caso real 14-15/12: lead ...7476, 500 caixas, cubo com cruz interna
const conversa = [
  { from_me: false, corpo: "Preciso de 500 caixas cubo com cruz interna" },
  { from_me: true, corpo: "vou ver aqui o melhor caminho pras 500 e já te falo" },
  { from_me: false, corpo: "Eai viu?" },
  { from_me: false, corpo: "[arte]" },
]

describe("promessa repetida (#381)", () => {
  it("reconhece as promessas de voltar", () => {
    for (const t of ["já te falo", "vou ver", "te retorno", "tô vendo o melhor caminho pras 500"]) expect(prometeVoltar(t)).toBe(true)
    expect(prometeVoltar("Qual o tamanho da caixa?")).toBe(false)
  })
  it("a última mensagem nossa prometeu e não houve preço", () => {
    expect(jaPrometeuSemPreco(conversa)).toBe(true)
    expect(jaPrometeuSemPreco([...conversa, { from_me: true, corpo: "Fica R$ 1.200,00 no total" }])).toBe(false)
  })
  it("500 está na faixa 201-999", () => {
    expect(foraDoMotorDigital(500)).toBe(true)
    expect(foraDoMotorDigital(200)).toBe(false)
    expect(foraDoMotorDigital(1000)).toBe(false)
  })
  it("caso ...7476: troca a segunda enrolação por frase honesta e marca orcar", () => {
    const d = decidirPromessaRepetida({ resposta: "tô vendo o melhor caminho pras 500. A cruz pode ser branca?", mensagens: conversa, quantidade: 500, resumo: "cubo com cruz interna" })
    expect(d.reescrever).toBe(true)
    if (d.reescrever) {
      expect(d.resposta).toBe(TEXTO_SEM_PROMESSA)
      expect(d.resposta).not.toMatch(/felipe|já te falo|vou ver|te retorno|\?/i)
      expect(d.nota).toContain("500")
      expect(d.nota).toContain("faixa 201-999")
    }
  })
  it("sem promessa anterior, ou resposta sem promessa, não mexe", () => {
    expect(decidirPromessaRepetida({ resposta: "vou ver e já te falo", mensagens: [{ from_me: false, corpo: "oi" }], quantidade: 500 }).reescrever).toBe(false)
    expect(decidirPromessaRepetida({ resposta: "A cruz pode ser branca?", mensagens: conversa, quantidade: 500 }).reescrever).toBe(false)
  })
})
