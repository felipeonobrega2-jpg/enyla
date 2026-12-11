import { describe, it, expect } from "vitest"
import { compactarEsquema, restaurarNulos } from "../app/lib/esquemaCompacto"
import { ESQUEMA, ESQUEMA_API } from "../app/lib/pedidoAtendente"

describe("esquema compacto do atendente", () => {
  it("nenhum texto-ou-null sobra no esquema enviado; números, objetos e enums continuam", () => {
    const j = JSON.stringify(ESQUEMA_API)
    expect(j).not.toContain('["string","null"]')
    expect(j).toContain('["number","null"]')
    expect(j).toContain('"enum":["primeiro_contato"')
    expect((ESQUEMA_API.properties.dados.properties.referencia as { type: unknown }).type).toBe("string")
    expect(ESQUEMA_API.properties.dados.properties.referencia.description).toContain('devolva ""')
    expect(ESQUEMA_API.properties.resposta.type).toBe("string")
  })

  it("na volta, vazio vira null só nos campos que aceitavam null", () => {
    const r = restaurarNulos(ESQUEMA, {
      resposta: "", motivo_alerta: "",
      dados: { referencia: "", acabamento: "fosco", frasco_cm: "", resumo: "", produto: "",
        itens: [{ rotulo: "30 ml", frasco_cm: "" }], offset: { formato: "cartucho", janela: "", marca: "" } },
      lead: { perfil: "icp", motivo: "" },
    })
    expect(r.resposta).toBe("")            // texto obrigatório continua vazio
    expect(r.motivo_alerta).toBe("")
    expect(r.dados.referencia).toBeNull()
    expect(r.dados.acabamento).toBe("fosco")
    expect(r.dados.frasco_cm).toBeNull()
    expect(r.dados.resumo).toBe("")
    expect(r.dados.produto).toBe("")
    expect(r.dados.itens[0].frasco_cm).toBeNull()
    expect(r.dados.offset).toEqual({ formato: "cartucho", janela: null, marca: null })
    expect(r.lead.motivo).toBe("")
  })

  it("null e objetos null passam intactos", () => {
    const r = restaurarNulos(ESQUEMA, { dados: { offset: null, caixa_cm: null, referencia: null } })
    expect(r.dados).toEqual({ offset: null, caixa_cm: null, referencia: null })
  })

  it("compactar não mexe no esquema original", () => {
    const e = { type: "object", properties: { a: { type: ["string", "null"] } } }
    compactarEsquema(e)
    expect(e.properties.a.type).toEqual(["string", "null"])
  })
})

describe("esquema compacto do cadastro de parceiro (anyOf)", async () => {
  const { ESQUEMA_EXTRACAO } = await import("../app/lib/rascunhoParceiro")
  const contarUnioes = (n: unknown): number => {
    if (Array.isArray(n)) return n.reduce((s, x) => s + contarUnioes(x), 0)
    if (!n || typeof n !== "object") return 0
    const o = n as Record<string, unknown>
    return (Array.isArray(o.type) || Array.isArray(o.anyOf) ? 1 : 0) + Object.entries(o).filter(([k]) => k !== "enum").reduce((s, [, v]) => s + contarUnioes(v), 0)
  }
  it("fica abaixo do limite de 16 campos com união da Anthropic", () => {
    expect(contarUnioes(ESQUEMA_EXTRACAO)).toBeGreaterThan(16)
    expect(contarUnioes(compactarEsquema(ESQUEMA_EXTRACAO))).toBeLessThanOrEqual(16)
  })
  it("texto com anyOf vira texto; enum com null continua aceitando null", () => {
    const c = compactarEsquema(ESQUEMA_EXTRACAO) as unknown as { properties: Record<string, { type?: unknown; anyOf?: unknown }> & { servicos: { items: { properties: Record<string, { type?: unknown; anyOf?: unknown }> } } } }
    expect(c.properties.email.type).toBe("string")
    expect(c.properties.email.anyOf).toBeUndefined()
    expect(c.properties.servicos.items.properties.cobranca.anyOf).toBeDefined()
    expect(c.properties.servicos.items.properties.valor.anyOf).toBeDefined()
    const r = restaurarNulos(ESQUEMA_EXTRACAO, { email: "", cidade: "Barueri", servicos: [{ id: "colagem", qual: "", obs: "x", valor: null }] })
    expect(r).toEqual({ email: null, cidade: "Barueri", servicos: [{ id: "colagem", qual: null, obs: "x", valor: null }] })
  })
})
