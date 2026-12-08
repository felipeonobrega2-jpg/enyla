import { describe, it, expect } from "vitest"
import { bancosConectados } from "../app/lib/bancosConectados"
import { pendencias, type Sinais } from "../app/lib/pendenciasDono"

const cad = [
  { id: "san", banco: "Santander", ativa: false },
  { id: "ita", banco: "Itaú", ativa: true },
]
const mapa = { "cta-ita": { ita: 1 }, "cta-san": { san: 1 } }
const santander = { pluggy: { itens: [{ id: "1", nome: "Santander" }] }, contas: cad, contasDoBanco: mapa }
const itau = { item: "i1", conta: "cta-ita", banco: "Itaú" }
const sanOpeni = { item: "i2", conta: "cta-san", banco: "Santander" }
const ambas = { pluggy: true, openi: true }

describe("bancosConectados", () => {
  it("só Pluggy ativo", () => {
    const cfg = { pluggy: { itens: [{ id: "1", nome: "Itaú" }] }, contas: cad, contasDoBanco: mapa }
    expect(bancosConectados(cfg, [], ambas)).toBe(1)
  })
  it("só Openi ativa", () => {
    expect(bancosConectados({ contas: cad, contasDoBanco: mapa }, [itau], ambas)).toBe(1)
  })
  it("Pluggy só com item histórico + Openi ativa", () => {
    expect(bancosConectados(santander, [itau], ambas)).toBe(1)
  })
  it("tudo histórico", () => {
    expect(bancosConectados(santander, [sanOpeni], ambas)).toBe(0)
  })
  it("nada configurado", () => {
    expect(bancosConectados({}, [], { pluggy: false, openi: false })).toBe(0)
  })
  it("sem a chave, a fonte não conta", () => {
    expect(bancosConectados({ contas: cad, contasDoBanco: mapa }, [itau], { pluggy: true, openi: false })).toBe(0)
  })
})

describe("pendência Banco conectado", () => {
  const s = (n: number): Sinais => ({
    env: { asaas: false, lalamoveProducao: false, cronSecret: false }, bancosConectados: n,
    metaSaldo: null, metaDiasRestantes: null, metaTokenExpira: null, metaTokenTipo: null,
    iaRecargaEm: null, iaDiasRestantes: null, designer: false, villa: false, videos: 0, feitos: {},
  })
  it("feita com banco conectado, aparece sem", () => {
    expect(pendencias(s(1)).find(p => p.id === "pluggy")).toMatchObject({ feito: true, titulo: "Banco conectado" })
    expect(pendencias(s(0)).find(p => p.id === "pluggy")!.feito).toBe(false)
  })
})
