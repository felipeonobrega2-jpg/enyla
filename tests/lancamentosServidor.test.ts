import { describe, it, expect } from "vitest"
import { lerTodosLancamentos, type ClienteLivro } from "../app/lib/lancamentosServidor"

type Linha = { id: string; dataVencimento: string; status: string; estornadoEm: string | null }

// Cliente falso que respeita .range() e limita cada resposta a 1.000 linhas, como o Supabase real
function falso(linhas: Linha[], opts: { erroNaConsulta?: number } = {}) {
  const chamadas: { filtros: string[]; de: number; ate: number }[] = []
  const cliente: ClienteLivro = {
    from: () => ({
      select: () => {
        const filtros: string[] = []
        const fs: ((l: Linha) => boolean)[] = []
        const ordens: { col: keyof Linha; asc: boolean }[] = []
        const q = {
          neq: (c: keyof Linha, v: unknown) => { filtros.push(`neq ${c}`); fs.push(l => l[c] !== v); return q },
          is: (c: keyof Linha, v: unknown) => { filtros.push(`is ${c}`); fs.push(l => l[c] === v); return q },
          gte: (c: keyof Linha, v: string) => { filtros.push(`gte ${c}`); fs.push(l => (l[c] as string) >= v); return q },
          lte: (c: keyof Linha, v: string) => { filtros.push(`lte ${c}`); fs.push(l => (l[c] as string) <= v); return q },
          order: (col: keyof Linha, o?: { ascending?: boolean }) => { ordens.push({ col, asc: o?.ascending ?? true }); return q },
          range: async (de: number, ate: number) => {
            chamadas.push({ filtros: [...filtros], de, ate })
            if (opts.erroNaConsulta === chamadas.length) return { data: null, error: { message: "timeout" } }
            const lista = linhas.filter(l => fs.every(f => f(l))).sort((a, b) => {
              for (const o of ordens) { const c = String(a[o.col]).localeCompare(String(b[o.col])); if (c) return o.asc ? c : -c }
              return 0
            })
            return { data: lista.slice(de, Math.min(ate, de + 999) + 1), error: null }
          },
        }
        return q
      },
    }),
  }
  return { cliente, chamadas }
}

const livro = (n: number): Linha[] => Array.from({ length: n }, (_, i) => {
  const d = new Date(Date.UTC(2026, 0, 1) + i * 86_400_000 / 4) // várias linhas por dia: empate de vencimento
  return { id: `l${String(i).padStart(5, "0")}`, dataVencimento: d.toISOString().slice(0, 10), status: i % 3 ? "pendente" : "pago", estornadoEm: i % 10 ? null : "2026-05-01" }
})

describe("lerTodosLancamentos", () => {
  it("livro de 1.023 linhas: devolve todas, sem repetir id, na ordem pedida", async () => {
    const dados = livro(1023)
    const { cliente, chamadas } = falso(dados)
    const r = await lerTodosLancamentos<Linha>({ cliente })
    expect(r).toHaveLength(1023)
    expect(new Set(r.map(l => l.id)).size).toBe(1023)
    for (let i = 1; i < r.length; i++) {
      const a = r[i - 1], b = r[i]
      expect(a.dataVencimento > b.dataVencimento || (a.dataVencimento === b.dataVencimento && a.id < b.id)).toBe(true)
    }
    const maisAntigas = [...dados].sort((a, b) => a.dataVencimento.localeCompare(b.dataVencimento) || b.id.localeCompare(a.id)).slice(0, 23)
    for (const l of maisAntigas) expect(r.some(x => x.id === l.id)).toBe(true)
    expect(chamadas.map(c => [c.de, c.ate])).toEqual([[0, 999], [1000, 1999]])
  })

  it("1.000 linhas exatas: faz a segunda consulta, recebe zero e devolve 1.000", async () => {
    const { cliente, chamadas } = falso(livro(1000))
    const r = await lerTodosLancamentos<Linha>({ cliente })
    expect(r).toHaveLength(1000)
    expect(chamadas).toHaveLength(2)
  })

  it("2.500 linhas: três páginas, 2.500 no total", async () => {
    const { cliente, chamadas } = falso(livro(2500))
    const r = await lerTodosLancamentos<Linha>({ cliente })
    expect(r).toHaveLength(2500)
    expect(new Set(r.map(l => l.id)).size).toBe(2500)
    expect(chamadas).toHaveLength(3)
  })

  it("erro na segunda página: lança, não devolve 1.000 como se fosse tudo", async () => {
    const { cliente } = falso(livro(2500), { erroNaConsulta: 2 })
    await expect(lerTodosLancamentos<Linha>({ cliente })).rejects.toThrow(/timeout/)
  })

  it("filtros do calendário (neq, is, gte, lte) valem em cada página", async () => {
    const dados = livro(4200)
    const { cliente, chamadas } = falso(dados)
    const de = "2026-02-01", ate = "2029-12-31"
    const r = await lerTodosLancamentos<Linha>({
      cliente, colunas: "id",
      filtros: q => q.neq("status", "pago").is("estornadoEm", null).gte("dataVencimento", de).lte("dataVencimento", ate),
    })
    const esperado = dados.filter(l => l.status !== "pago" && l.estornadoEm === null && l.dataVencimento >= de && l.dataVencimento <= ate)
    expect(esperado.length).toBeGreaterThan(1000)
    expect(r).toHaveLength(esperado.length)
    expect(r.every(l => l.status !== "pago" && l.estornadoEm === null && l.dataVencimento >= de && l.dataVencimento <= ate)).toBe(true)
    expect(chamadas.length).toBeGreaterThan(1)
    for (const c of chamadas) expect(c.filtros).toEqual(["neq status", "is estornadoEm", "gte dataVencimento", "lte dataVencimento"])
  })
})
