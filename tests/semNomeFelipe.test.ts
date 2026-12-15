import { describe, it, expect } from "vitest"
import { limparAbertura, limparGuia } from "@/app/lib/semNomeFelipe"
import { aberturaPara, ABERTURA_B_PADRAO, TesteAbertura } from "@/app/lib/aberturaAB"
import { saudacaoDoFiltro, filtroDoAgente } from "@/app/lib/agenteLeads"
import { assinaComoFelipe, avaliarTravas } from "@/app/lib/travasAtendimento"

const velhaB = "Oi, tudo bem? Aqui é o Luiz Felipe, da Jerograf / ENYLA 👋 Quantas caixinhas você precisa, mais ou menos? Umas 500, 1.000, 5.000 ou mais?"
const velhaA = "Oi, tudo bem? aqui é o Luiz Felipe, da Jerograf / ENYLA👋 Você já tá vendendo seu produto ou tá lançando agora? E que volume você precisa?"
const sem = (t: string) => expect(t).not.toMatch(/felipe|jerograf/i)

describe("abertura mantém o nome (ordem do Felipe, 15/12/2026)", () => {
  it("padrão B tem o nome e as faixas novas (Até 200)", () => {
    expect(ABERTURA_B_PADRAO).toBe("Oi, tudo bem? Aqui é o Luiz Felipe, da Jerograf / ENYLA 👋 Quantas caixinhas você precisa, mais ou menos? Até 200, 1.000, 5.000 ou mais?")
  })
  it("a abertura sai como está salva, sem limpeza (A e B)", () => {
    const t: TesteAbertura = { ligado: true, b: velhaB, inicio: "2026-11-07T00:00:00Z", vencedora: "B" }
    expect(aberturaPara("5511911111111@s.whatsapp.net", velhaA, t).texto).toBe(velhaB)
    expect(aberturaPara("5511911111111@s.whatsapp.net", velhaA, null).texto).toBe(velhaA)
  })
  it("saudação do filtro não é limpa; o prompt (filtro limpo) segue sem o nome", () => {
    const cfg = { filtroLeads: "PRIMEIRA MENSAGEM (lead)\n" + velhaA }
    expect(saudacaoDoFiltro(filtroDoAgente(cfg, false))).toBe(velhaA)
    sem(filtroDoAgente(cfg))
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
  it("não segura a abertura, mas segura o resto da conversa", () => {
    const texto = "Oi, tudo bem? Aqui é o Luiz Felipe, da Jerograf / ENYLA 👋"
    expect(avaliarTravas({ texto, abertura: true })).toBeNull()
    expect(avaliarTravas({ texto })?.codigo).toBe("assina_como_felipe")
    expect(avaliarTravas({ texto: "Fale com o Felipe no 11 98888-7777", abertura: true })?.codigo).toBe("contato_pessoal")
  })
})
