import { describe, it, expect } from "vitest"
import { idsJaTentados, comNovasMarcas, marcaVale } from "@/app/lib/marcaTentativa"
import { COLECOES } from "@/app/lib/configAtomica"
import { quemEspera } from "@/app/lib/esperando"

const agora = new Date("2026-12-14T21:00:00Z").getTime()
const h = (n: number) => new Date(agora - n * 3600_000).toISOString()

describe("marca de tentativa com validade (6 h)", () => {
  it("marca recente (< 6 h) vale: mensagem já tentada", () => {
    expect(idsJaTentados([{ id: "A", em: h(1) }, { id: "B", em: h(5.9) }], agora)).toEqual(new Set(["A", "B"]))
  })
  it("marca vencida (>= 6 h) não vale: ganha nova tentativa", () => {
    expect(marcaVale({ id: "A", em: h(6) }, agora)).toBe(false)
    expect(idsJaTentados([{ id: "A", em: h(30) }], agora).size).toBe(0)
  })
  it("marca no formato antigo (só o id) conta como vencida", () => {
    expect(idsJaTentados(["A", "B"], agora).size).toBe(0)
    expect(idsJaTentados(undefined, agora).size).toBe(0)
  })
  it("a nova tentativa grava no formato novo e substitui a marca antiga do mesmo id", () => {
    const r = comNovasMarcas(["A", { id: "B", em: h(2) }], ["A"], agora)
    expect(r).toEqual([{ id: "A", em: new Date(agora).toISOString() }, { id: "B", em: h(2) }])
    expect(idsJaTentados(r, agora).has("A")).toBe(true)
  })
})

describe("coleção vigiaTentouV3 na tabela", () => {
  const ida = (v: unknown) => { const l = COLECOES.vigiaTentouV3.paraLinhas(v); return COLECOES.vigiaTentouV3.deLinhas([...l.entries()].map(([id, dados]) => ({ id, dados }))) }
  it("lê o formato antigo (texto) e o novo ({ id, em }) juntos, mais novo primeiro", () => {
    const novo = { id: "N", em: new Date(Date.now() + 5000).toISOString() }
    expect(ida([novo, "c", "b"])).toEqual([novo, "c", "b"])
  })
})

describe("lead que volta depois de follow-up", () => {
  const min = (m: number) => new Date(agora - m * 60_000).toISOString()
  const c = (p: Record<string, unknown>) => ({ jid: "1@s", nome: "Ana", etiquetas: [], status_lead: null, ultima_msg: "Olá", ultima_recebida_at: min(30), ultima_enviada_at: min(60 * 24 * 18), ...p })
  it("etiqueta Sem resposta velha não esconde quem escreveu depois da nossa última mensagem", () => {
    expect(quemEspera([c({ etiquetas: ["Sem resposta"] })], agora).length).toBe(1)
  })
  it("menos de 20 min ainda não entra", () => {
    expect(quemEspera([c({ ultima_recebida_at: min(8) })], agora).length).toBe(0)
  })
})
