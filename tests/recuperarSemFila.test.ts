import { describe, it, expect } from "vitest"
import { completarRecebida, juntarEspera, msgsParaRetentar } from "@/app/lib/recuperarSemFila"
import { quemEspera } from "@/app/lib/esperando"

const agora = new Date("2026-12-16T09:00:00Z").getTime()
const gperfumes = {
  jid: "5500000000427@s.whatsapp.net", nome: "gperfumes", etiquetas: [] as string[], status_lead: null, ultima_msg: "Olá",
  ultima_at: "2026-12-14T20:57:00Z", ultima_recebida_at: null, ultima_enviada_at: null,
}

describe("recuperação sem respostasPendentes (caso ...0427)", () => {
  it("'Olá' gravado sem ultima_recebida_at entra em quem espera", () => {
    expect(quemEspera([gperfumes] as never, agora)).toEqual([])   // antes: nunca aparecia
    const lista = quemEspera(completarRecebida([gperfumes], agora), agora)
    expect(lista.map(x => x.jid)).toEqual([gperfumes.jid])
    expect(lista[0].minutos).toBeGreaterThan(24 * 60)
  })
  it("não pega o que já respondemos, grupo, fora de 7 dias nem quem já tem ultima_recebida_at", () => {
    expect(completarRecebida([{ ...gperfumes, ultima_enviada_at: "2026-12-14T21:00:00Z" }], agora)).toEqual([])
    expect(completarRecebida([{ ...gperfumes, jid: "1@g.us" }], agora)).toEqual([])
    expect(completarRecebida([{ ...gperfumes, ultima_at: "2026-12-01T00:00:00Z" }], agora)).toEqual([])
    expect(completarRecebida([{ ...gperfumes, ultima_recebida_at: "2026-12-14T20:57:00Z" }], agora)).toEqual([])
  })
  it("contato antigo não segura: etiqueta ou status não tira a conversa da lista", () => {
    const lista = quemEspera(completarRecebida([{ ...gperfumes, etiquetas: ["Contato antigo"] }], agora), agora)
    expect(lista).toHaveLength(1)
  })
  it("junta sem repetir conversa", () => {
    const base = completarRecebida([gperfumes], agora)
    expect(juntarEspera(base, base)).toHaveLength(1)
  })
})

describe("retentativa da saudação segurada pela trava do nome", () => {
  const reg = (jid: string, motivo: string, enviou = false, em = "2026-12-16T08:37:00Z") => ({ jid, motivo, enviou, em })
  const motivo = "precisa de você: o texto assina ou se apresenta como o Felipe"
  it("dá uma nova tentativa por mensagem e não repete", () => {
    const ult = new Map([["a", "m1"], ["b", "m2"]])
    expect([...msgsParaRetentar([reg("a", motivo), reg("b", "já respondeu 2× hoje")], ult, [], agora)]).toEqual(["m1"])
    expect(msgsParaRetentar([reg("a", motivo)], ult, ["m1"], agora).size).toBe(0)
  })
  it("ignora o que já foi enviado e registro velho", () => {
    const ult = new Map([["a", "m1"]])
    expect(msgsParaRetentar([reg("a", motivo, true)], ult, [], agora).size).toBe(0)
    expect(msgsParaRetentar([reg("a", motivo, false, "2026-12-10T00:00:00Z")], ult, [], agora).size).toBe(0)
  })
})
