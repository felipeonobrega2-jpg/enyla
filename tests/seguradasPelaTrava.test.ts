import { describe, it, expect } from "vitest"
import { vagasDaFila, ehTravaDeVoce, juntarSegurada, itensSeguradosParaCaixa } from "@/app/lib/seguradasPelaTrava"
import { readFileSync } from "node:fs"

const agora = new Date("2026-12-08T13:00:00Z").getTime()
const seg = (o = {}) => ({ jid: "5511@s.whatsapp.net", nome: "Ana", msgId: "m1", motivo: "precisa de você: telefone no texto", em: new Date(agora - 3_600_000).toISOString(), ...o })

describe("vagas justas", () => {
  it("a fila de recuperação nunca fica com todas as vagas da rodada", () => {
    expect(vagasDaFila(3)).toBe(2)
    expect(3 - vagasDaFila(3)).toBeGreaterThanOrEqual(1)
    expect(vagasDaFila(1)).toBe(0)
    expect(vagasDaFila(0)).toBe(0)
  })
})

describe("conversa segurada pela trava", () => {
  it("só a trava 'precisa de você' vira item", () => {
    expect(ehTravaDeVoce("precisa de você: R$ fora da tabela")).toBe(true)
    expect(ehTravaDeVoce("conversa sua")).toBe(false)
    expect(ehTravaDeVoce(null)).toBe(false)
  })
  it("aparece na caixa com o motivo, inclusive lead pequeno (sem filtro de peso)", () => {
    const itens = itensSeguradosParaCaixa(juntarSegurada([], seg(), agora), agora)
    expect(itens).toHaveLength(1)
    expect(itens[0]).toMatchObject({ tipo: "esperando", titulo: "Ana", jid: "5511@s.whatsapp.net" })
    expect(itens[0].detalhe).toBe("segurada pela trava: telefone no texto")
  })
  it("uma por conversa e expira em 48 h", () => {
    const l = juntarSegurada(juntarSegurada([], seg(), agora), seg({ msgId: "m2" }), agora)
    expect(l).toHaveLength(1)
    expect(itensSeguradosParaCaixa([seg({ em: new Date(agora - 49 * 3_600_000).toISOString() })], agora)).toHaveLength(0)
  })
  it("não é reenviada: o registro não mexe em vigiaTentouV3 nem envia nada ao cliente", () => {
    const fonte = readFileSync("app/lib/seguradasPelaTrava.ts", "utf8").replace(/\/\/.*$/gm, "")
    expect(fonte).not.toMatch(/vigiaTentouV3|fetch\(|enviar\(|evo\(/)
    const agente = readFileSync("app/lib/agenteAuto.ts", "utf8")
    const trecho = agente.slice(agente.indexOf("juntarSegurada((d"), agente.indexOf("juntarSegurada((d") + 600)
    expect(trecho).not.toMatch(/enviar\(|vigiaTentouV3/)
  })
})
