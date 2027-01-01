import { describe, it, expect } from "vitest"
import { extrairReferral, resolverAnuncio, origemComReferral, origemExata, dadosDoAnuncioGraph } from "@/app/lib/referralAnuncio"
import { funilPorConjuntoEAnuncio, type LeadAB } from "@/app/lib/funilTesteAB"
import { periodoDaConsulta } from "@/app/lib/testeABServidor"

const evolution = { key: { id: "X" }, message: { extendedTextMessage: { text: "Oi", contextInfo: { externalAdReply: { sourceId: "AD1", sourceUrl: "https://fb.me/x", title: "Caixinhas", mediaType: 1, ctwaClid: "clid" } } } } }
const meta = {
  campanhas: [{ id: "C1", nome: "Campanha 02" }], conjuntos: [{ id: "S1", nome: "Conjunto A" }],
  anuncios: [{ id: "AD1", nome: "Criativo atual", conjuntoId: "S1", campanhaId: "C1" }],
}

describe("referral do Click-to-WhatsApp", () => {
  it("extrai do Evolution e do Cloud API", () => {
    expect(extrairReferral(evolution)).toEqual({ adId: "AD1", sourceUrl: "https://fb.me/x", headline: "Caixinhas", ctwaClid: "clid", tipoMidia: "imagem" })
    expect(extrairReferral({ referral: { source_id: "AD2", source_url: "u", headline: "h", ctwa_clid: "c", media_type: "video" } }))
      .toEqual({ adId: "AD2", sourceUrl: "u", headline: "h", ctwaClid: "c", tipoMidia: "video" })
    expect(extrairReferral({ message: { conversation: "oi" } })).toBeNull()
    expect(extrairReferral({ message: { extendedTextMessage: { contextInfo: { externalAdReply: { title: "sem id" } } } } })).toBeNull()
  })
  it("acha o referral em mensagem de imagem e em envelope messages[]", () => {
    expect(extrairReferral({ message: { imageMessage: { caption: "oi", contextInfo: { externalAdReply: { sourceId: "AD3", title: "Foto" } } } } }))
      .toMatchObject({ adId: "AD3", headline: "Foto" })
    expect(extrairReferral({ messages: [{ message: { conversation: "x" } }, evolution] })).toMatchObject({ adId: "AD1" })
  })
  it("resolve anúncio, conjunto e campanha; grava exato (provavel false)", () => {
    const ref = extrairReferral(evolution)!
    const r = resolverAnuncio("AD1", meta)
    expect(r).toMatchObject({ adNome: "Criativo atual", conjuntoId: "S1", conjuntoNome: "Conjunto A", campanhaId: "C1", campanhaNome: "Campanha 02" })
    const o = origemComReferral({ canal: "anuncio", entrada: "t0", campanhaId: "Z", provavel: true }, ref, r, "t1")
    expect(o).toMatchObject({ canal: "anuncio", entrada: "t0", adId: "AD1", adNome: "Criativo atual", conjuntoId: "S1", conjuntoNome: "Conjunto A", campanhaId: "C1", campanhaNome: "Campanha 02", provavel: false })
    expect(origemExata(o)).toBe(true)
  })
  it("anúncio desconhecido da Meta: guarda o referral e mantém a campanha inferida", () => {
    const ref = extrairReferral(evolution)!
    expect(resolverAnuncio("AD9", meta)).toBeNull()
    const o = origemComReferral({ canal: "anuncio", entrada: "t0", campanhaId: "Z", provavel: true }, ref, null, "t1")
    expect(o).toMatchObject({ adId: "AD1", campanhaId: "Z", provavel: true })
  })
  it("GET pontual da Graph monta anúncio, conjunto e campanha", () => {
    expect(dadosDoAnuncioGraph("AD1", { id: "AD1", name: "Criativo atual", adset_id: "S1", campaign_id: "C1", adset: { id: "S1", name: "Conjunto A" }, campaign: { id: "C1", name: "Campanha 02" } }))
      .toEqual({ adId: "AD1", adNome: "Criativo atual", conjuntoId: "S1", conjuntoNome: "Conjunto A", campanhaId: "C1", campanhaNome: "Campanha 02" })
    expect(dadosDoAnuncioGraph("AD1", { error: { message: "no" } })).toBeNull()
  })
})

describe("contagem por conjunto e anúncio", () => {
  const L = (p: Partial<LeadAB>): LeadAB => ({ campanhaId: "C1", campanhaNome: "C", entrada: "2026-12-05T12:00:00Z", qualidade: "aberto", orcamentos: 0, pedidos: 0, faturamento: 0, ...p })
  it("conta leads, MQL, orçamentos e pedidos; lead sem anúncio fica à parte", () => {
    const leads = [
      L({ adId: "A1", adNome: "Atual", conjuntoId: "S1", conjuntoNome: "A", qualidade: "mql", orcamentos: 1, pedidos: 1 }),
      L({ adId: "A1", adNome: "Atual", conjuntoId: "S1", conjuntoNome: "A" }),
      L({ adId: "A2", adNome: "Novo", conjuntoId: "S2", conjuntoNome: "B", qualidade: "mql", orcamentos: 1 }),
      L({}),
      L({ adId: "A2", conjuntoId: "S2", entrada: "2026-11-01T12:00:00Z" }),
    ]
    const r = funilPorConjuntoEAnuncio(leads, { de: "2026-12-01", ate: "2026-12-07" })
    expect(r.semAnuncio).toBe(1)
    expect(r.porConjunto).toEqual([
      { id: "S1", nome: "A", campanhaId: "C1", leads: 2, mql: 1, orcamentos: 1, pedidos: 1 },
      { id: "S2", nome: "B", campanhaId: "C1", leads: 1, mql: 1, orcamentos: 1, pedidos: 0 },
    ])
    expect(r.porAnuncio.map(a => [a.id, a.leads])).toEqual([["A1", 2], ["A2", 1]])
  })
  it("período padrão: 7 dias", () => {
    expect(periodoDaConsulta(new URLSearchParams(), "2026-12-08")).toEqual({ de: "2026-12-02", ate: "2026-12-08" })
    expect(periodoDaConsulta(new URLSearchParams("de=2026-12-01&ate=2026-12-03"))).toEqual({ de: "2026-12-01", ate: "2026-12-03" })
  })
})
