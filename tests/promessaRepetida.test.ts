import { describe, it, expect } from "vitest"
import { promessaSemRetorno, travaPromessaRepetida, faixaSemOrcamento, TEXTO_SEM_ORCAMENTO, PROMETE_VOLTAR } from "@/app/lib/promessaRepetida"

const m = (from_me: boolean, corpo: string, tipo = "text") => ({ from_me, corpo, tipo })
// Caso ...7476 (14–15/12): 500 caixas, cubo com cruz; promessa sem retorno, cobrança, arte
const caso = [
  m(false, "Preciso de 500 caixas cubo com cruz interna"),
  m(true, "Vou ver aqui o melhor caminho pras 500 e já te falo"),
  m(false, "Eai viu?"),
  m(false, "arte.pdf", "document"),
]

describe("promessa repetida (#381)", () => {
  it("detecta a promessa sem preço depois", () => {
    expect(promessaSemRetorno(caso)).toBe(true)
    expect(promessaSemRetorno([...caso, m(true, "Fica R$ 900,00 o total")])).toBe(false)
    expect(promessaSemRetorno([m(true, "Oi, tudo bem?")])).toBe(false)
    expect(PROMETE_VOLTAR.test("Tô vendo o melhor caminho pras 500")).toBe(true)
  })
  it("faixa 201–999: troca a promessa pelas duas opções", () => {
    const t = travaPromessaRepetida("Tô vendo o melhor caminho pras 500. A cruz pode ser branca?", { mensagens: caso, quantidade: 500 })
    expect(t.reescrita).toBe(true)
    expect(t.resposta).toMatch(/Digital/); expect(t.resposta).toMatch(/Offset/); expect(t.resposta).toMatch(/1\.000/)
    expect(t.resposta).not.toMatch(PROMETE_VOLTAR)
    expect(t.resposta).not.toMatch(/Felipe/)
    expect(t.marcarOrcar).toBe(false)
  })
  it("com o preço do Digital quando o motor cota", () => {
    expect(travaPromessaRepetida("vou ver e já te falo", { mensagens: caso, quantidade: 500, digital200: "1.234,56" }).resposta).toContain("R$ 1.234,56")
  })
  it("fora da faixa, promessa repetida vira frase honesta e marca orçar", () => {
    const t = travaPromessaRepetida("Já te falo, tô vendo aqui", { mensagens: caso, quantidade: 150 })
    expect(t).toMatchObject({ reescrita: true, marcarOrcar: true, resposta: TEXTO_SEM_ORCAMENTO })
    expect(t.resposta).not.toMatch(PROMETE_VOLTAR); expect(t.resposta).not.toMatch(/Felipe/)
  })
  it("primeira promessa fora da faixa e resposta sem promessa passam intactas", () => {
    expect(travaPromessaRepetida("Já te falo", { mensagens: [m(false, "oi")], quantidade: 150 }).reescrita).toBe(false)
    expect(travaPromessaRepetida("Qual o tamanho da caixa?", { mensagens: caso, quantidade: 500 }).reescrita).toBe(false)
    expect(travaPromessaRepetida("Fica R$ 900,00, já te falo o prazo", { mensagens: caso, quantidade: 150 }).reescrita).toBe(false)
  })
  it("faixa", () => { expect([200, 201, 999, 1000].map(faixaSemOrcamento)).toEqual([false, true, true, false]) })
})
