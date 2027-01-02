import { describe, it, expect, afterEach } from "vitest"
import { modeloDe, MODELO } from "../app/lib/claude"
import { custoUsd, somarUso } from "../app/lib/gastos"
import { pedidoClassificador } from "../app/lib/classificarLead"
import { concordancia } from "../app/lib/concordanciaClassificador"
import { INTERVALO_APRENDER_MS } from "../app/lib/agenteAprende"

afterEach(() => { delete process.env.MODELO_CLASSIFICADOR })

describe("modelo por função (issue #410)", () => {
  it("padrões: classificador Haiku; aprendizado, diretoria e marketing Sonnet; o resto segue no Opus", () => {
    expect(modeloDe("classificador")).toBe("claude-haiku-5-5")
    expect(modeloDe("aprendizado")).toBe("claude-sonnet-5-5")
    expect(modeloDe("diretoria")).toBe("claude-sonnet-5-5")
    expect(modeloDe("marketing")).toBe("claude-sonnet-5-5")
    expect(MODELO).toBe("claude-opus-5-5")
  })
  it("variável de ambiente reverte sem código", () => {
    process.env.MODELO_CLASSIFICADOR = "claude-opus-5-5"
    expect(modeloDe("classificador")).toBe("claude-opus-5-5")
  })
  it("aprendizado roda 1 vez por dia", () => expect(INTERVALO_APRENDER_MS).toBe(86_400_000))
  it("prompt fixo do classificador vai em cache", () => {
    const p = pedidoClassificador({ modelo: "m", nome: null, texto: "oi", filtro: "f", ensinado: "" })
    expect(p.system).toHaveLength(1)
    expect(p.system[0].cache_control).toEqual({ type: "ephemeral" })
    expect(p.messages[0].content).not.toContain("Você classifica leads")
  })
})

describe("medidor", () => {
  it("leitura de cache do Sonnet: US$ 0,10 por milhão", () => {
    expect(custoUsd("claude-sonnet-5-5", { cache_read_input_tokens: 1_000_000 })).toBeCloseTo(0.1)
  })
  it("grava as chamadas por modelo na origem", () => {
    let d = somarUso({}, "2027-01-02", 0.1, 90, "aprendizado", undefined, "claude-sonnet-5-5")
    d = somarUso(d, "2027-01-02", 0.1, 90, "aprendizado", undefined, "claude-opus-5-5")
    d = somarUso(d, "2027-01-02", 0.1, 90, "aprendizado", undefined, "claude-sonnet-5-5")
    expect(d["2027-01-02"].por!.aprendizado.modelos).toEqual({ "claude-sonnet-5-5": 2, "claude-opus-5-5": 1 })
  })
})

describe("concordância do classificador", () => {
  const par = (id: string, g: string, n: string | null) => ({ id, gravada: { perfil: g as never }, nova: n ? { perfil: n as never } : null })
  it("calcula % e reprova abaixo de 95%", () => {
    const ok = concordancia([...Array.from({ length: 19 }, (_, i) => par(`a${i}`, "icp", "icp")), par("b", "icp", "medio")])
    expect(ok).toMatchObject({ comparadas: 20, iguais: 19, pct: 95, aprovado: true })
    const ruim = concordancia([par("a", "icp", "icp"), par("b", "icp", "medio"), par("c", "icp", null)])
    expect(ruim).toMatchObject({ comparadas: 2, falhas: 1, pct: 50, aprovado: false })
    expect(ruim.divergencias).toEqual([{ id: "b", gravada: "icp", nova: "medio" }])
  })
})
