import { describe, it, expect } from "vitest"
import { perfilHassan, validarClassificacao, type Classificacao } from "../app/lib/classificarLead"
import { ctwaClidDoPayload } from "../app/lib/anuncioClique"
import { contarPerfilPorCampanhaSemana, segundaDaSemana } from "../app/lib/perfilPorCampanha"

describe("perfil Hassan", () => {
  it("icp = sim, medio = parcial, o resto = nao", () => {
    expect(perfilHassan("icp")).toBe("sim")
    expect(perfilHassan("medio")).toBe("parcial")
    for (const p of ["oportunidade", "pequeno", "indefinido", "nao_lead", null, undefined, "xyz"]) expect(perfilHassan(p)).toBe("nao")
  })
  it("não altera a classificação", () => {
    const c: Classificacao = { perfil: "icp", quantidade_total: 6000, recorrente: false, evidencia: "6000 caixas", motivo: "m", fornecedor: false }
    const antes = JSON.stringify(c)
    perfilHassan(c.perfil)
    expect(JSON.stringify(c)).toBe(antes)
    expect(validarClassificacao(c, ["6000 caixas"]).perfil).toBe("icp")
  })
})

describe("ctwa_clid do clique no anúncio", () => {
  const msg = (ad: unknown) => ({ key: { id: "A" }, message: { extendedTextMessage: { text: "oi", contextInfo: { externalAdReply: ad } } } })
  it("guarda o ctwaClid; sem ele, o sourceId", () => {
    expect(ctwaClidDoPayload(msg({ ctwaClid: "AfX123", sourceId: "999", title: "Anúncio" }))).toBe("AfX123")
    expect(ctwaClidDoPayload(msg({ sourceId: "999" }))).toBe("999")
  })
  it("só quando houver", () => {
    expect(ctwaClidDoPayload(msg({ title: "sem id" }))).toBeNull()
    expect(ctwaClidDoPayload({ key: { id: "A" }, message: { conversation: "oi" } })).toBeNull()
    expect(ctwaClidDoPayload(null)).toBeNull()
    expect(ctwaClidDoPayload(msg({ ctwaClid: "  " }))).toBeNull()
  })
})

describe("contagem sim/parcial por campanha e semana", () => {
  const c = (perfil: string | null, id: string | null, entrada: string) => ({ perfil_hassan: perfil, criado_em: null, campanha: JSON.stringify({ canal: "anuncio", entrada, ...(id ? { campanhaId: id, campanhaNome: `N${id}` } : {}) }) })
  it("semana começa na segunda (São Paulo)", () => {
    expect(segundaDaSemana("2026-12-08T15:00:00Z")).toBe("2026-12-07")
    expect(segundaDaSemana("2026-12-13T20:00:00Z")).toBe("2026-12-07")
    expect(segundaDaSemana("2026-12-14T01:00:00Z")).toBe("2026-12-07")   // domingo à noite em SP
  })
  it("conta só sim e parcial, separado por campanha e semana", () => {
    const r = contarPerfilPorCampanhaSemana([
      c("sim", "A", "2026-12-08T15:00:00Z"), c("parcial", "A", "2026-12-09T15:00:00Z"), c("nao", "A", "2026-12-09T15:00:00Z"), c(null, "A", "2026-12-09T15:00:00Z"),
      c("sim", "B", "2026-12-08T15:00:00Z"), c("sim", "A", "2026-12-01T15:00:00Z"), c("sim", null, "2026-12-08T15:00:00Z"),
      { perfil_hassan: "sim", criado_em: null, campanha: JSON.stringify({ canal: "outro" }) },
    ])
    expect(r.find(x => x.campanhaId === "A" && x.semana === "2026-12-07")).toMatchObject({ sim: 1, parcial: 1 })
    expect(r.find(x => x.campanhaId === "A" && x.semana === "2026-11-30")).toMatchObject({ sim: 1, parcial: 0 })
    expect(r.find(x => x.campanhaId === "B")).toMatchObject({ sim: 1, parcial: 0 })
    expect(r.find(x => x.campanhaId === "sem-campanha")).toMatchObject({ sim: 1 })
    expect(r).toHaveLength(4)
  })
})
