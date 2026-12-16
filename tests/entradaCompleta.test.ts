import { describe, it, expect } from "vitest"
import { podeEnviarPelaEntrada, atrasadasComResposta } from "@/app/lib/entradaCompleta"

// Horários de Brasília (UTC-3)
const br = (dia: string, hora: string) => new Date(`2026-12-${dia}T${hora}:00-03:00`).toISOString()
const ms = (dia: string, hora: string) => new Date(br(dia, hora)).getTime()

describe("trava de entrada antes de enviar", () => {
  it("claudeson (16/12 00h40): instância fora do ar não envia", () => {
    expect(podeEnviarPelaEntrada({ agora: ms("16", "00:40"), estado: "close", ultimaRecebidaEm: br("15", "16:24") })).toMatchObject({ pode: false })
  })
  it("estado desconhecido (Evolution sem resposta) não envia", () => {
    expect(podeEnviarPelaEntrada({ agora: ms("15", "19:04"), estado: null })).toMatchObject({ pode: false })
  })
  it("douglas (15/12 19h04): open mas muda (nada recebido desde as 14h) não envia", () => {
    expect(podeEnviarPelaEntrada({ agora: ms("15", "19:04"), estado: "open", ultimaRecebidaEm: br("15", "14:00") })).toMatchObject({ pode: false })
  })
  it("open recebendo normalmente: envia", () => {
    expect(podeEnviarPelaEntrada({ agora: ms("15", "19:04"), estado: "open", ultimaRecebidaEm: br("15", "18:50") }).pode).toBe(true)
  })
  it("de madrugada o silêncio é normal: open não conta como mudo", () => {
    expect(podeEnviarPelaEntrada({ agora: ms("16", "00:40"), estado: "open", ultimaRecebidaEm: br("15", "21:00") }).pode).toBe(true)
  })
  it("início do dia: mudo só depois de 60 min desde as 8h", () => {
    expect(podeEnviarPelaEntrada({ agora: ms("16", "08:30"), estado: "open", ultimaRecebidaEm: br("15", "21:00") }).pode).toBe(true)
    expect(podeEnviarPelaEntrada({ agora: ms("16", "09:05"), estado: "open", ultimaRecebidaEm: br("15", "21:00") }).pode).toBe(false)
  })
})

describe("mensagem atrasada com resposta do agente depois", () => {
  it("douglas: 'Quanto fica 500 unidades?' (14h00) gravada às 20h43; agente respondeu 19h04 → revisão", () => {
    const resp = new Map([["559981834164@s.whatsapp.net", br("15", "19:04")]])
    const r = atrasadasComResposta([{ id: "D1", jid: "559981834164@s.whatsapp.net", fromMe: false, ts: br("15", "14:00") }], ms("15", "20:43"), resp)
    expect(r).toHaveLength(1)
    expect(r[0]).toMatchObject({ jid: "559981834164@s.whatsapp.net", msgId: "D1", msgTs: br("15", "14:00"), respostaTs: br("15", "19:04") })
  })
  it("claudeson: 'Vou fechar com vcs' (15/12 16h16) gravada 16/12 02h16; agente mandou 00h40 → revisão", () => {
    const resp = new Map([["558398208257@s.whatsapp.net", br("16", "00:40")]])
    expect(atrasadasComResposta([{ id: "C1", jid: "558398208257@s.whatsapp.net", fromMe: false, ts: br("15", "16:16") }], ms("16", "02:16"), resp)).toHaveLength(1)
  })
  it("mensagem em tempo real não é atrasada", () => {
    const resp = new Map([["j", br("15", "19:04")]])
    expect(atrasadasComResposta([{ id: "x", jid: "j", fromMe: false, ts: br("15", "14:00") }], ms("15", "14:00") + 5_000, resp)).toHaveLength(0)
  })
  it("agente respondeu antes da mensagem: nada a revisar", () => {
    const resp = new Map([["j", br("15", "13:00")]])
    expect(atrasadasComResposta([{ id: "x", jid: "j", fromMe: false, ts: br("15", "14:00") }], ms("15", "20:43"), resp)).toHaveLength(0)
  })
  it("mensagem nossa e histórico velho (sincronização em lote) não contam", () => {
    const resp = new Map([["j", br("15", "19:04")]])
    expect(atrasadasComResposta([{ id: "a", jid: "j", fromMe: true, ts: br("15", "14:00") }], ms("15", "20:43"), resp)).toHaveLength(0)
    expect(atrasadasComResposta([{ id: "b", jid: "j", fromMe: false, ts: br("10", "14:00") }], ms("15", "20:43"), resp)).toHaveLength(0)
  })
})
