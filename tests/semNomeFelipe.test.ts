import { describe, it, expect } from "vitest"
import { limparAbertura, limparGuia } from "@/app/lib/semNomeFelipe"
import { aberturaPara, ABERTURA_B_PADRAO, TesteAbertura } from "@/app/lib/aberturaAB"
import { saudacaoDoFiltro, filtroDoAgente, filtroDoAgenteBruto } from "@/app/lib/agenteLeads"
import { assinaComoFelipe, avaliarTravas } from "@/app/lib/travasAtendimento"

const velhaB = "Oi, tudo bem? Aqui é o Luiz Felipe, da Jerograf / ENYLA 👋 Quantas caixinhas você precisa, mais ou menos? Umas 500, 1.000, 5.000 ou mais?"
const velhaA = "Oi, tudo bem? aqui é o Luiz Felipe, da Jerograf / ENYLA👋 Você já tá vendendo seu produto ou tá lançando agora? E que volume você precisa?"

describe("abertura com o nome do Felipe (ordem de 15/12/2026)", () => {
  it("padrão B é exatamente o texto antigo, com as faixas de sempre", () => {
    expect(ABERTURA_B_PADRAO).toBe(velhaB)
  })
  it("saudação do filtro e abertura A/B saem como salvas, sem limpeza", () => {
    expect(saudacaoDoFiltro(`PRIMEIRA MENSAGEM\n${velhaA}\n\nOUTRA SEÇÃO`)).toBe(velhaA)
    expect(saudacaoDoFiltro(filtroDoAgenteBruto({}))!).toContain("Você já tá vendendo seu produto")
    const t: TesteAbertura = { ligado: true, b: velhaB, inicio: "2026-11-07T00:00:00Z", vencedora: "B" }
    expect(aberturaPara("5511911111111@s.whatsapp.net", velhaA, t).texto).toBe(velhaB)
    expect(aberturaPara("5511911111111@s.whatsapp.net", velhaA, null).texto).toBe(velhaA)
  })
  it("o prompt da IA (resto da conversa) continua sem o nome", () => {
    expect(saudacaoDoFiltro(filtroDoAgente({}))!).not.toMatch(/luiz felipe|jerograf/i)
  })
  it("guia salvo: 'Quem fala' vira primeira pessoa sem nome", () => {
    const g = limparGuia("QUEM FALA\nSou o Luiz Felipe (ou só Felipe), Gerente Comercial da Jerograf / ENYLA\nExemplo: Aqui é o Luiz Felipe, da ENYLA")
    expect(g).not.toMatch(/sou o luiz felipe|aqui é o luiz felipe/i)
    expect(g).toMatch(/equipe da ENYLA/)
  })
})

describe("trava SOU_FELIPE", () => {
  it("a apresentação aprovada depois do pedido de desculpa pela demora não segura (18/12)", () => {
    const t = "Oi, tudo bem? Desculpa a demora pra te responder! Aqui é o Luiz Felipe, da Jerograf / ENYLA 👋 Quantas caixinhas você precisa, mais ou menos?"
    expect(assinaComoFelipe(t)).toBe(false)
    expect(avaliarTravas({ texto: t })).toBeNull()
    expect(assinaComoFelipe(`${t}\n\nAbraço,\nFelipe`)).toBe(true)
    expect(assinaComoFelipe("Oi, tudo bem? Desculpa a demora! Sou o Felipe e já te passo o valor.")).toBe(true)
  })
  it("a frase da saudação aprovada não segura, nem na resposta atrasada gerada pela IA (16/12)", () => {
    expect(assinaComoFelipe("Oi, tudo bem? Aqui é o Luiz Felipe, da ENYLA")).toBe(false)
    expect(assinaComoFelipe(velhaB)).toBe(false)
    expect(avaliarTravas({ texto: velhaB })).toBeNull()
  })
  it("segue segurando assinatura no fim e 'sou o Felipe' fora da saudação", () => {
    expect(assinaComoFelipe(`${velhaB}\n\nAbraço,\nFelipe`)).toBe(true)
    expect(assinaComoFelipe(`${velhaB} - Felipe`)).toBe(true)
    expect(assinaComoFelipe("Posso te ajudar com o orçamento. Sou o Felipe e já te passo o valor.")).toBe(true)
    expect(assinaComoFelipe("Oi, tudo bem? Aqui é o Luiz Felipe, da ENYLA. Depois, sou o Felipe e resolvo.")).toBe(true)
    expect(assinaComoFelipe("Me chama que aqui é o Felipe, da Jerograf, no fim do texto longo longo longo longo longo")).toBe(true)
  })
  it("não vale só na abertura; a trava de contato pessoal segue na abertura", () => {
    expect(assinaComoFelipe(velhaB, { abertura: true })).toBe(false)
    expect(avaliarTravas({ texto: velhaB, abertura: true })).toBeNull()
    expect(avaliarTravas({ texto: "Sou o Felipe, me conta o que precisa." })?.codigo).toBe("assina_como_felipe")
    expect(avaliarTravas({ texto: `${velhaB} Me chama no (11) 98888-7777`, abertura: true })?.codigo).toBe("contato_pessoal")
  })
})
