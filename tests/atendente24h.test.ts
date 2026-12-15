import { describe, it, expect } from "vitest"
import {
  dentroDoHorario, dentroDoHorarioDeLead, horarioDeFollowUp, pedeProdutoQueNaoFazemos, RESPOSTA_PRODUTO_QUE_NAO_FAZEMOS,
  travaDoEnvio, FALA_DE_SISTEMA, valoresEmReais, FILTRO_PADRAO, type ContextoEnvio,
} from "@/app/lib/agenteLeads"

const JANELA = { dias: [1, 2, 3, 4, 5, 6], inicio: "07:00", fim: "21:00" }
const domingo3h = new Date("2026-12-13T06:00:00Z")    // domingo 03h em São Paulo
const segunda23h = new Date("2026-12-15T02:00:00Z")   // segunda 23h... (14/12 23h SP)

describe("Atendente 24 h x 7 dias para lead (issue #385)", () => {
  it("a janela antiga fecha de madrugada e no domingo", () => {
    expect(dentroDoHorario(JANELA, domingo3h)).toBe(false)
    expect(dentroDoHorario(JANELA, segunda23h)).toBe(false)
  })
  it("sem a chave janelaLeads, lead é respondido a qualquer hora", () => {
    expect(dentroDoHorarioDeLead({ horario: JANELA }, domingo3h)).toBe(true)
    expect(dentroDoHorarioDeLead({ horario: JANELA }, segunda23h)).toBe(true)
    expect(dentroDoHorarioDeLead(undefined, domingo3h)).toBe(true)
  })
  it("janelaLeads=true desfaz: volta o horário antigo", () => {
    expect(dentroDoHorarioDeLead({ horario: JANELA, janelaLeads: true }, domingo3h)).toBe(false)
    expect(dentroDoHorarioDeLead({ horario: JANELA, janelaLeads: true }, new Date("2026-12-15T15:00:00Z"))).toBe(true)
  })
  it("Follow-up continua só das 8h às 20h", () => {
    expect(horarioDeFollowUp(domingo3h)).toBe(false)
    expect(horarioDeFollowUp(segunda23h)).toBe(false)
    expect(horarioDeFollowUp(new Date("2026-12-15T15:00:00Z"))).toBe(true)
  })
})

describe("produto que a gente não faz", () => {
  it("sacola e saco de lixo recebem a resposta curta", () => {
    expect(pedeProdutoQueNaoFazemos(["Boa tarde", "vocês fazem sacola?"])).toBe(true)
    expect(pedeProdutoQueNaoFazemos(["preciso de saco de lixo"])).toBe(true)
  })
  it("caixa com sacola no pedido não cai aqui", () => {
    expect(pedeProdutoQueNaoFazemos(["quero caixa e sacola"])).toBe(false)
    expect(pedeProdutoQueNaoFazemos(["caixinha de perfume 50 ml"])).toBe(false)
  })
  it("a resposta fala de caixinhas e cartuchos de papel cartão, não diz que é o Felipe nem fala de sistema", () => {
    expect(RESPOSTA_PRODUTO_QUE_NAO_FAZEMOS).toMatch(/caixinhas e cartuchos de papel cart/)
    expect(RESPOSTA_PRODUTO_QUE_NAO_FAZEMOS).not.toMatch(/felipe|luiz/i)
    expect(FALA_DE_SISTEMA.test(RESPOSTA_PRODUTO_QUE_NAO_FAZEMOS)).toBe(false)
    expect(RESPOSTA_PRODUTO_QUE_NAO_FAZEMOS).not.toMatch(/R\$/)
  })
  it("as travas continuam: MQL, cliente e teto de envios seguram", () => {
    const base: ContextoEnvio = {
      ligado: true, resposta: RESPOSTA_PRODUTO_QUE_NAO_FAZEMOS, alerta: "nenhum", podeSozinho: true,
      lead: { perfil: "indefinido", quantidade_total: null, motivo: "" }, conversaNova: true, clienteCadastrado: false,
      manualRecente: false, enviadasHoje: 0, maxPorDia: 6, jaEncerrouPequeno: false, precosDoFiltro: valoresEmReais(FILTRO_PADRAO),
      naoDeixarEsperando: true,
    }
    expect(travaDoEnvio(base)).toBeNull()
    expect(travaDoEnvio({ ...base, naoDeixarEsperando: false, emMql: true })).toMatch(/MQL/)
    expect(travaDoEnvio({ ...base, enviadasHoje: 6, naoDeixarEsperando: false })).toMatch(/já respondeu/)
    expect(travaDoEnvio({ ...base, naoDeixarEsperando: false, lead: { ...base.lead, perfil: "icp" } })).toMatch(/bom negócio/)
    expect(travaDoEnvio({ ...base, naoDeixarEsperando: false, clienteCadastrado: true })).toMatch(/cliente/)
  })
})

// Conversa viva (ordem do Felipe, 15/12): o desvio avisa, mas não silencia
import { conversaViva } from "@/app/lib/agenteLeads"
describe("conversa viva", () => {
  const base: ContextoEnvio = {
    ligado: true, resposta: "Oi! Qual a quantidade e a medida?", alerta: "nenhum", podeSozinho: true,
    lead: { perfil: "icp", quantidade_total: 5000, motivo: "" }, conversaNova: true, clienteCadastrado: false, manualRecente: false,
    enviadasHoje: 0, maxPorDia: 6, jaEncerrouPequeno: false, precosDoFiltro: [], conversaViva: true,
  }
  it("é o padrão; false desfaz", () => { expect(conversaViva(undefined)).toBe(true); expect(conversaViva({ conversaViva: false })).toBe(false) })
  it("MQL, bom negócio, decisão sua e 'a IA pediu' não calam mais", () => {
    expect(travaDoEnvio({ ...base, emMql: true })).toBeNull()
    expect(travaDoEnvio({ ...base, alerta: "decisao_sua", podeSozinho: false })).toBeNull()
    expect(travaDoEnvio({ ...base, alerta: "prazo" })).toBeNull()
  })
  it("com a chave desligada, volta a calar", () => {
    expect(travaDoEnvio({ ...base, conversaViva: false, emMql: true })).toMatch(/MQL/)
    expect(travaDoEnvio({ ...base, conversaViva: false, lead: { ...base.lead, perfil: "pequeno" }, alerta: "decisao_sua" })).toMatch(/precisa de você/)
  })
  it("as travas firmes ficam", () => {
    expect(travaDoEnvio({ ...base, manualRecente: true })).toMatch(/você está/)
    expect(travaDoEnvio({ ...base, alerta: "desconto" })).toMatch(/desconto/)
    expect(travaDoEnvio({ ...base, resposta: "Sai por R$ 9,99 a unidade." })).toMatch(/valor/)
    expect(travaDoEnvio({ ...base, resposta: "Nosso sistema automático responde." })).toMatch(/sistema/)
    expect(travaDoEnvio({ ...base, enviadasHoje: 30, maxPorDia: 30 })).toMatch(/já respondeu/)
    expect(travaDoEnvio({ ...base, clienteCadastrado: true })).toMatch(/cliente/)
  })
})
