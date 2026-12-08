import { describe, it, expect } from "vitest"
import { candidato, ordenar, podeEnviar, textoComOrcamento, textoPergunta, emCampanha, enviadosHoje, travaCampanha, falaDeDigital, textoDoEnvio, mascararJid, jidExcluidoPorFinal, foraDaCampanhaV2, grupoDeJids, jaRecebeuEnvio, medicaoV2, modoCampanha, REGRA_LEAD_NOVO, escolherDaFila, MAX_CONFERIR } from "@/app/lib/campanhaDigital"
import type { DadosPedido } from "@/app/lib/atendente"

const agora = new Date("2026-11-13T15:00:00Z").getTime()   // sexta, 12h em SP
const dias = (n: number) => new Date(agora - n * 86_400_000).toISOString()
const dados = (x: Partial<DadosPedido>): DadosPedido => ({ produto: "perfume", volume_ml: null, caixa_cm: null, frasco_cm: null, quantidade: null, tem_arte: null, resumo: "", ...x })
const conv = (x: Record<string, unknown>) => ({ jid: "1@s.whatsapp.net", nome: "Ana Souza", etiquetas: ["Lead pequeno"], status_lead: null, ultima_at: dias(10), dados: null, ...x }) as never

describe("campanha digital: quem entra", () => {
  it("lead pequeno parado entre 3 e 180 dias", () => {
    expect(candidato(conv({}), null, agora)).not.toBeNull()
    expect(candidato(conv({ ultima_at: dias(1) }), null, agora)).toBeNull()      // ativo
    expect(candidato(conv({ ultima_at: dias(200) }), null, agora)).toBeNull()    // frio demais
    expect(candidato(conv({ etiquetas: ["Lead pequeno", "Fornecedora"] }), null, agora)).toBeNull()
    expect(candidato(conv({ etiquetas: ["MQL"] }), null, agora)).toBeNull()
    expect(candidato(conv({ etiquetas: [] }), "pequeno", agora)).not.toBeNull()  // perfil do registro do agente
    expect(candidato(conv({ dados: dados({ quantidade: 3000 }) }), null, agora)).toBeNull()   // volume de offset
  })
  it("orçamento pronto primeiro, depois quantidade conhecida, depois os mais recentes", () => {
    const a = candidato(conv({ jid: "a", dados: dados({ quantidade: 100, volume_ml: 50 }), ultima_at: dias(90) }), null, agora)!
    const b = candidato(conv({ jid: "b", dados: dados({ quantidade: 100 }), ultima_at: dias(5) }), null, agora)!
    const c = candidato(conv({ jid: "c", ultima_at: dias(4) }), null, agora)!
    expect(a.cotavel).toBe(true)
    expect(ordenar([c, b, a]).map(x => x.jid)).toEqual(["a", "b", "c"])
  })
})

describe("campanha digital: mensagens e ritmo", () => {
  it("com orçamento: lembra o pedido e manda o link", () => {
    const t = textoComOrcamento("Ana Souza", dados({ quantidade: 100, volume_ml: 50 }), { quantidade: 100, total: 619.95, padrao: true }, "LINK")
    expect(t).toMatch(/^Oi, Ana! Você tinha me perguntado sobre 100 caixinhas para frasco de 50 ml[\s\S]*a partir de 20 unidades[\s\S]*R\$\s?619,95[\s\S]*LINK[\s\S]*medida padrão/)
  })
  it("sem dados: pergunta só o que falta", () => {
    expect(textoPergunta("Ana", null)).toMatch(/^Oi, Ana![\s\S]*Quantas você precisa e qual o tamanho/)
    expect(textoPergunta("Ana", dados({ quantidade: 200 }))).toMatch(/Qual o tamanho: o ml do frasco, ou a altura e a largura do produto/)
  })
  it("nome só quando parece nome de gente", () => {
    expect(textoPergunta("umds", null)).toMatch(/^Oi! /)
    expect(textoPergunta("Eu", null)).toMatch(/^Oi! /)
    expect(textoPergunta("Thais • 🌻", null)).toMatch(/^Oi, Thais! /)
  })
  it("só ligada, seg a sáb das 9h às 19h, respeitando intervalo e limite do dia", () => {
    const sexta12h = new Date("2026-11-13T15:00:00Z")
    expect(podeEnviar({ ligada: false }, sexta12h).ok).toBe(false)
    expect(podeEnviar({ ligada: true }, sexta12h).ok).toBe(true)
    expect(podeEnviar({ ligada: true }, new Date("2026-11-15T15:00:00Z")).ok).toBe(false)   // domingo
    expect(podeEnviar({ ligada: true }, new Date("2026-11-13T23:30:00Z")).ok).toBe(false)   // 20h30
    expect(podeEnviar({ ligada: true, proximaEm: "2026-11-13T15:10:00Z" }, sexta12h).ok).toBe(false)
    const hoje = Object.fromEntries([1, 2].map(i => [`${i}@x`, { em: "2026-11-13T13:00:00Z", tipo: "pergunta" as const }]))
    expect(enviadosHoje({ enviados: hoje }, sexta12h)).toBe(2)
    expect(podeEnviar({ ligada: true, porDia: 2, enviados: hoje }, sexta12h).ok).toBe(false)
  })
  it("quem respondeu em até 15 dias é atendido como conversa nova", () => {
    const e = { enviados: { "1@x": { em: dias(3), tipo: "pergunta" as const } } }
    expect(emCampanha(e, "1@x", agora)).toBe(true)
    expect(emCampanha(e, "2@x", agora)).toBe(false)
  })
})

describe("campanha digital: travas de 30/11", () => {
  it("etiqueta Digital: já recebeu a oferta, não entra", () => {
    expect(candidato(conv({ etiquetas: ["Digital", "Lead pequeno", "F2"] }), null, agora)).toBeNull()
  })
  it("conversa do Felipe ou que já falou de digital não recebe", () => {
    expect(travaCampanha({})).toBeNull()
    expect(travaCampanha({ estrela: true })).toMatch(/estrela/)
    expect(travaCampanha({ felipeEscreveu: true })).toMatch(/Felipe escreveu/)
    expect(travaCampanha({ promessaAberta: true })).toMatch(/promessa/)
    expect(travaCampanha({ jaOfereceuDigital: true })).toMatch(/digital/)
    expect(falaDeDigital("500 a gente faz em impressão digital, com a arte inclusa")).toBe(true)
    expect(falaDeDigital("Quantas caixinhas você precisa?")).toBe(false)
  })
})


describe("campanha digital v2: modo pergunta e lead novo", () => {
  it("modo padrão é pergunta; só 'orcamento' volta ao comportamento antigo", () => {
    expect(modoCampanha(undefined)).toBe("pergunta")
    expect(modoCampanha({})).toBe("pergunta")
    expect(modoCampanha({ modo: "pergunta" })).toBe("pergunta")
    expect(modoCampanha({ modo: "orcamento" })).toBe("orcamento")
  })
  it("no modo pergunta a primeira mensagem nunca leva orçamento nem link", () => {
    const d = dados({ quantidade: 100, volume_ml: 50 })
    const orc = { dados: d, preco: { quantidade: 100, total: 619.95, padrao: true }, link: "https://app.enyla.com.br/d/DIG-0001" }
    const t = textoDoEnvio("pergunta", "Ana Souza", d, orc)
    expect(t).toMatch(/Qual o tamanho: o ml do frasco, ou a altura e a largura do produto/)
    expect(t).not.toMatch(/DIG-/)
    expect(t).not.toMatch(/https?:\/\//)
    expect(t).not.toMatch(/R\$\s?619,95/)
    expect(t).not.toMatch(/Já montei o seu orçamento/)
    expect(textoDoEnvio("orcamento", "Ana Souza", d, orc)).toMatch(/LINK|DIG-|619,95|Já montei o seu orçamento/)
  })
  it("mascara o jid e reconhece os finais excluídos", () => {
    expect(mascararJid("5511999990414@s.whatsapp.net")).toBe("***0414@s.whatsapp.net")
    expect(mascararJid("1234560141@lid")).toBe("***0141@lid")
    expect(jidExcluidoPorFinal("5511999990414@s.whatsapp.net")).toBe(true)
    expect(jidExcluidoPorFinal("1234560141@lid")).toBe(true)
    expect(jidExcluidoPorFinal("5511999990000@s.whatsapp.net")).toBe(false)
    expect(REGRA_LEAD_NOVO).toMatch(/0414/)
  })
  it("não reenvia a quem já está em enviados, nem ao apelido @lid juntado, nem ao final excluído", () => {
    const lid = "999000@lid"
    const tel = "5511999998888@s.whatsapp.net"
    const apelidos = { [lid]: tel }
    const enviados = { [lid]: { em: "2026-11-17T17:00:00Z", tipo: "pergunta" as const } }
    expect(grupoDeJids(tel, apelidos).sort()).toEqual([lid, tel].sort())
    expect(jaRecebeuEnvio(tel, enviados, apelidos)).toBe(true)
    expect(foraDaCampanhaV2(tel, enviados, apelidos)).toBe(true)
    expect(foraDaCampanhaV2("5511988887777@s.whatsapp.net", enviados, apelidos)).toBe(false)
    expect(foraDaCampanhaV2("5511999990414@s.whatsapp.net", {}, {})).toBe(true)
    expect(foraDaCampanhaV2("5511988887777@s.whatsapp.net", {}, {}, ["5511988887777@s.whatsapp.net"])).toBe(true)
  })
  it("emCampanha reconhece a resposta no jid juntado", () => {
    const lid = "999000@lid"
    const tel = "5511999998888@s.whatsapp.net"
    const e = { enviados: { [lid]: { em: dias(3), tipo: "pergunta" as const, versao: "v2" as const } } }
    expect(emCampanha(e, tel, agora, { [lid]: tel })).toBe(true)
    expect(emCampanha(e, "outro@s.whatsapp.net", agora, { [lid]: tel })).toBe(false)
  })
})

describe("campanha digital v2: medição por envio", () => {
  it("conta enviados, respostas (com @lid), DIG- e sinal pago, por dia e no total", () => {
    const lid = "111@lid"
    const tel = "5511900001111@s.whatsapp.net"
    const outro = "5511900002222@s.whatsapp.net"
    const enviados = {
      [lid]: { em: "2026-12-01T12:00:00Z", tipo: "pergunta" as const, versao: "v2" as const },
      [outro]: { em: "2026-12-02T12:00:00Z", tipo: "pergunta" as const, versao: "v2" as const },
      "5511900003333@s.whatsapp.net": { em: "2026-11-17T12:00:00Z", tipo: "pergunta" as const }, // v1, fora da conta
    }
    const r = medicaoV2({
      enviados,
      apelidos: { [lid]: tel },
      respostas: [
        { jid: tel, em: "2026-12-01T13:00:00Z" }, // resposta do 1º no telefone juntado
        { jid: outro, em: "2026-12-01T10:00:00Z" }, // antes do 2º envio: não conta
      ],
      pedidos: [
        { jid: tel, em: "2026-12-01T14:00:00Z", id: "DIG-0100", total: 400, sinal: 200 },
        { jid: tel, em: "2026-12-01T15:00:00Z", id: "DIG-0101", total: 200, sinal: 100, sinalPagoEm: "2026-12-01T18:00:00Z" },
        { jid: outro, em: "2026-12-03T12:00:00Z", id: "DIG-0102", total: 300, sinal: 150, sinalPagoEm: "2026-12-03T15:00:00Z" },
        { jid: tel, em: "2026-12-01T14:30:00Z", id: "DIG-0999", total: 50, sinal: 25, teste: true },
      ],
    })
    expect(r.porDia).toHaveLength(2)
    expect(r.porDia[0]).toMatchObject({ dia: "2026-12-01", enviados: 1, responderam: 1, orcamentos: 2, valorOrcamentos: 600, sinalPago: 1, valorSinal: 100 })
    expect(r.porDia[1]).toMatchObject({ dia: "2026-12-02", enviados: 1, responderam: 0, orcamentos: 1, valorOrcamentos: 300, sinalPago: 1, valorSinal: 150 })
    expect(r.total).toMatchObject({ dia: "total", enviados: 2, responderam: 1, orcamentos: 3, valorOrcamentos: 900, sinalPago: 2, valorSinal: 250 })
  })
})


describe("campanha digital v2: rodada não trava no topo da fila", () => {
  const fila = (n: number) => Array.from({ length: n }, (_, i) => ({ jid: `${i + 1}@x` }))
  it("pula os primeiros barrados e escolhe o primeiro que passa das travas", () => {
    const felipe = "o Felipe escreveu nesta conversa: fica com ele"
    const travaDe = (a: { jid: string }) => Number(a.jid.split("@")[0]) <= 25 ? felipe : null
    const r = escolherDaFila(fila(61), travaDe, 100)
    expect(r.escolhido).toEqual({ jid: "26@x" })
    expect(r.conferidos).toBe(26)
    expect(r.barrados[felipe]).toBe(25)
  })
  it("não escolhe ninguém se todos os conferidos forem barrados, e respeita o teto", () => {
    const r = escolherDaFila(fila(61), () => "já recebeu a oferta do digital", 25)
    expect(r.escolhido).toBeNull()
    expect(r.conferidos).toBe(25)
    expect(r.barrados["já recebeu a oferta do digital"]).toBe(25)
  })
  it("não enfraquece as travas: quem tem estrela, promessa ou oferta Digital nunca é escolhido", () => {
    const travaDe = (a: { jid: string }) => ({
      "1@x": "conversa com estrela: fica com o Felipe",
      "2@x": "promessa em aberto na conversa: fica com o Felipe",
      "3@x": "já recebeu a oferta do digital",
    }[a.jid] ?? null)
    const r = escolherDaFila([{ jid: "1@x" }, { jid: "2@x" }, { jid: "3@x" }, { jid: "4@x" }], travaDe)
    expect(r.escolhido).toEqual({ jid: "4@x" })
    expect(r.barrados).toEqual({
      "conversa com estrela: fica com o Felipe": 1,
      "promessa em aberto na conversa: fica com o Felipe": 1,
      "já recebeu a oferta do digital": 1,
    })
  })
  it("o teto da rodada é 100", () => {
    expect(MAX_CONFERIR).toBe(100)
    const r = escolherDaFila(fila(200), () => "o Felipe escreveu nesta conversa: fica com ele")
    expect(r.escolhido).toBeNull()
    expect(r.conferidos).toBe(100)
  })
})
