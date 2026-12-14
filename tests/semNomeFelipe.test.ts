import { describe, it, expect } from "vitest"
import { limparAbertura, limparGuia } from "@/app/lib/semNomeFelipe"
import { aberturaPara, ABERTURA_B_PADRAO, TesteAbertura } from "@/app/lib/aberturaAB"
import { saudacaoDoFiltro, filtroDoAgente } from "@/app/lib/agenteLeads"
import { assinaComoFelipe } from "@/app/lib/travasAtendimento"

const velhaB = "Oi, tudo bem? Aqui é o Luiz Felipe, da Jerograf / ENYLA 👋 Quantas caixinhas você precisa, mais ou menos? Umas 500, 1.000, 5.000 ou mais?"
const velhaA = "Oi, tudo bem? aqui é o Luiz Felipe, da Jerograf / ENYLA👋 Você já tá vendendo seu produto ou tá lançando agora? E que volume você precisa?"
const sem = (t: string) => expect(t).not.toMatch(/felipe|jerograf/i)

describe("abertura sem nome e sem Jerograf", () => {
  it("padrão B e A (filtro) não citam Felipe nem Jerograf, com a mesma pergunta", () => {
    sem(ABERTURA_B_PADRAO)
    expect(ABERTURA_B_PADRAO).toBe("Oi, tudo bem? Aqui é da ENYLA 👋 Quantas caixinhas você precisa, mais ou menos? Umas 500, 1.000, 5.000 ou mais?")
    const a = saudacaoDoFiltro(filtroDoAgente({}))!
    sem(a); expect(a).toContain("Você já tá vendendo seu produto")
  })
  it("texto salvo antigo é limpo na hora (A e B), sem reescrever o banco", () => {
    const t: TesteAbertura = { ligado: true, b: velhaB, inicio: "2026-11-07T00:00:00Z", vencedora: "B" }
    const b = aberturaPara("5511911111111@s.whatsapp.net", velhaA, t)
    sem(b.texto); expect(b.texto).toContain("Aqui é da ENYLA")
    sem(aberturaPara("5511911111111@s.whatsapp.net", velhaA, null).texto)
  })
  it("guia salvo: 'Quem fala' vira primeira pessoa sem nome", () => {
    const g = limparGuia("QUEM FALA\nSou o Luiz Felipe (ou só Felipe), Gerente Comercial da Jerograf / ENYLA\nExemplo: Aqui é o Luiz Felipe, da ENYLA")
    expect(g).not.toMatch(/sou o luiz felipe|aqui é o luiz felipe/i)
    expect(g).toMatch(/equipe da ENYLA/)
  })
})

describe("trava SOU_FELIPE", () => {
  it("bloqueia 'Aqui é o Luiz Felipe, da ENYLA'", () => {
    expect(assinaComoFelipe("Oi, tudo bem? Aqui é o Luiz Felipe, da ENYLA")).toBe(true)
  })
})
