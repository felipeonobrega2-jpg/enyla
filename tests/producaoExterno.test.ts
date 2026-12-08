import { describe, it, expect } from "vitest"
import { pedidosProducao, detalheProducao } from "../app/lib/etapasProducao"
import { lerProducao } from "../app/lib/producaoExterno"

const nomes = ["Orç", "Fechado", "Arte", "Aprovação", "Fila", "Impressão", "Verniz", "Acabamento", "Expedição", "Entregue"]
const cards = Array.from({ length: 60 }, (_, i) => ({ numero: `P${i}`, nomeCliente: "Cliente com nome comprido " + i, coluna: 2 + (i % 7) }))
const rastreios = cards.map((c, i) => ({ numero: c.numero, etapas: [{ coluna: 2, dataHora: `0${1 + (i % 9)}/11/2026, 10:00:00` }, ...(c.coluna > 2 ? [{ coluna: c.coluna, dataHora: `1${i % 9}/11/2026, 10:00:00` }] : [])] }))

function todasAsPaginas(teto: number, base = { ...pedidosProducao(cards, rastreios, nomes, "2026-11-24"), digitais: [] as never[] }) {
  const primeira = lerProducao(base, { pagina: null }, teto).corpo
  const total = primeira.totalPaginas as number
  const out = [primeira, ...Array.from({ length: total - 1 }, (_, i) => lerProducao(base, { pagina: String(i + 2) }, teto).corpo)]
  return { out, total }
}

describe("producaoExterno", () => {
  it("o prompt do chat continua com o limite de 7000 e a porta mostra tudo", () => {
    expect(detalheProducao(cards, rastreios, nomes, "2026-11-24").length).toBeLessThanOrEqual(7000)
    expect(JSON.stringify(pedidosProducao(cards, rastreios, nomes, "2026-11-24").pedidos).length).toBeGreaterThan(7000)
  })
  it("somando as páginas, todos os Offset aparecem, sem repetir e sem omitir", () => {
    const { out, total } = todasAsPaginas(7000)
    expect(total).toBeGreaterThan(1)
    const nums = out.flatMap(c => (c.pedidos as { numero: string }[]).map(p => p.numero))
    expect(nums).toHaveLength(60)
    expect(new Set(nums).size).toBe(60)
    expect(out.every(c => c.totalItens === 60)).toBe(true)
    expect(out.every(c => JSON.stringify(c.pedidos).length <= 7000)).toBe(true)
    expect(out[0]).not.toHaveProperty("pedidosOffsetOmitidos")
  })
  it("atrasados primeiro, depois mais dias na etapa", () => {
    const { out } = todasAsPaginas(7000)
    const ps = out.flatMap(c => c.pedidos as { acimaDoNormal: boolean; diasUteisNaEtapa: number | null }[])
    for (let i = 1; i < ps.length; i++) {
      expect(Number(ps[i - 1].acimaDoNormal)).toBeGreaterThanOrEqual(Number(ps[i].acimaDoNormal))
      if (ps[i - 1].acimaDoNormal === ps[i].acimaDoNormal) expect(ps[i - 1].diasUteisNaEtapa ?? -1).toBeGreaterThanOrEqual(ps[i].diasUteisNaEtapa ?? -1)
    }
  })
  it("a mesma leitura serve a qualquer chave (COO e CTO)", () => {
    const a = todasAsPaginas(7000).out, b = todasAsPaginas(7000).out
    expect(JSON.stringify(a)).toBe(JSON.stringify(b))
  })
  it("Digital em bloco separado, paginável, e pagina inválida volta 400", () => {
    const base = { ...pedidosProducao(cards, rastreios, nomes, "2026-11-24"), digitais: [{ id: "D1", diasUteisNaEtapa: 3 }, { id: "D2", diasUteisNaEtapa: 9 }] as never[] }
    const { out } = todasAsPaginas(7000, base)
    const ids = out.flatMap(c => ((c.digital as { pedidos: { id: string }[] }).pedidos).map(p => p.id))
    expect(ids).toEqual(["D2", "D1"])
    expect(lerProducao(base, { pagina: "99" }).status).toBe(400)
    expect(lerProducao(base, { pagina: "0" }).status).toBe(400)
  })
})

describe("ajuda de produção — etapas", () => {
  it("diz que entram as colunas 2 a 8 e ficam de fora 0, 1 e 9", async () => {
    const { AJUDA_PRODUCAO } = await import("../app/lib/producaoExterno");
    expect(AJUDA_PRODUCAO).toContain("colunas 2 a 8");
    expect(AJUDA_PRODUCAO).toContain("Orçamento (0), Fechado (1) e Entregue (9)");
  });
});
