import { describe, it, expect } from "vitest"
import { auditar } from "@/app/lib/auditoria"
import type { KanbanCard, LancamentoFinanceiro } from "@/app/types"

const hoje = "2026-11-18"
const card = (x: Partial<KanbanCard>): KanbanCard => ({ id: "c1", numero: "ORC-1", nomeCliente: "Cliente Teste", dimensoes: "", materialNome: "", preco: 1000, quantidade: 1000, data: "2026-11-01", coluna: 1, ...x })
const lanc = (x: Partial<LancamentoFinanceiro>): LancamentoFinanceiro => ({ id: "l1", tipo: "receita", descricao: "Sinal", valor: 500, dataVencimento: "2026-11-02", status: "pago", dataPagamento: "2026-11-02", criadoEm: "2026-11-02", categoria: "venda", ...x })
const base = { transacoes: [], pedidosDigitais: [], conversas: [], hoje }
const da = (r: ReturnType<typeof auditar>, id: string) => r.regras.find(x => x.id === id)!.problemas

describe("auditor de dados", () => {
  it("pedido fechado sem receita é grave", () => {
    const r = auditar({ ...base, cards: [card({})], lancamentos: [] })
    expect(da(r, "receita_faltando")).toHaveLength(1)
    expect(r.graves).toBe(1)
  })
  it("receita que não soma o pedido aparece com a diferença; dentro da tolerância, não", () => {
    const r = auditar({ ...base, cards: [card({})], lancamentos: [lanc({ cardId: "c1" })] })
    expect(da(r, "receita_diverge")[0].valor).toBe(500)
    const ok = auditar({ ...base, cards: [card({})], lancamentos: [lanc({ cardId: "c1", valor: 500 }), lanc({ id: "l2", cardId: "c1", valor: 498 })] })
    expect(da(ok, "receita_diverge")).toHaveLength(0)
  })
  it("conta corrente do fornecedor (Jerograf) não é 'vencido': é saldo pago aos poucos", () => {
    const aberto = { tipo: "despesa" as const, status: "pendente" as const, dataVencimento: "2026-09-06", dataPagamento: undefined, categoria: "materiais" }
    const r = auditar({ ...base, cards: [], lancamentos: [lanc({ id: "j", ...aberto, formaPagamento: "conta" }), lanc({ id: "p", ...aberto, formaPagamento: "pix" })] })
    expect(da(r, "vencido_em_aberto").map(p => p.ref.lancamentoId)).toEqual(["p"])
  })
  it("lançamento em dobro, mas não quando cada um tem o seu movimento no banco", () => {
    const d = [lanc({ id: "a", tipo: "despesa", descricao: "Pedágio", valor: 3.65, categoria: "transporte" }), lanc({ id: "b", tipo: "despesa", descricao: "Pedágio", valor: 3.65, categoria: "transporte" })]
    expect(da(auditar({ ...base, cards: [], lancamentos: d }), "lancamento_duplicado")).toHaveLength(1)
    const tx = [{ id: "t1", data: "2026-11-02", valor: 3.65, tipo: "saida", estado: "vinculada", descricao: "", lancamento_ids: ["a"] }, { id: "t2", data: "2026-11-02", valor: 3.65, tipo: "saida", estado: "vinculada", descricao: "", lancamento_ids: ["b"] }]
    expect(da(auditar({ ...base, cards: [], lancamentos: d, transacoes: tx }), "lancamento_duplicado")).toHaveLength(0)
  })
  it("banco: vários débitos num lançamento batem como grupo; abatimento de conta não conta como dinheiro", () => {
    const l = [lanc({ id: "r", tipo: "despesa", valor: 30, descricao: "Retiradas" })]
    const tx = [{ id: "t1", data: "2026-11-02", valor: 10, tipo: "saida", estado: "vinculada", descricao: "", lancamento_ids: ["r"] }, { id: "t2", data: "2026-11-03", valor: 20, tipo: "saida", estado: "vinculada", descricao: "", lancamento_ids: ["r"] }]
    expect(da(auditar({ ...base, cards: [], lancamentos: l, transacoes: tx }), "banco_vinculo_quebrado")).toHaveLength(0)
    const conta = [lanc({ id: "d", tipo: "despesa", valor: 2350, formaPagamento: "pix" }), lanc({ id: "ab", tipo: "receita", valor: 2350, formaPagamento: "conta" })]
    const pix = [{ id: "t3", data: "2026-11-02", valor: 2350, tipo: "saida", estado: "vinculada", descricao: "", lancamento_ids: ["d", "ab"] }]
    expect(da(auditar({ ...base, cards: [], lancamentos: conta, transacoes: pix }), "banco_vinculo_quebrado")).toHaveLength(0)
    const errado = [{ id: "t4", data: "2026-11-02", valor: 100, tipo: "saida", estado: "vinculada", descricao: "", lancamento_ids: ["r"] }]
    expect(da(auditar({ ...base, cards: [], lancamentos: l, transacoes: errado }), "banco_vinculo_quebrado")[0].valor).toBe(70)
  })
  it("\"está certo\" tira da conta e a confiança sobe", () => {
    const sem = auditar({ ...base, cards: [card({})], lancamentos: [] })
    const com = auditar({ ...base, cards: [card({})], lancamentos: [], ignorados: [da(sem, "receita_faltando")[0].id] })
    expect(com.total).toBe(0)
    expect(com.confianca).toBe(100)
    expect(com.ignorados).toBe(1)
  })

  describe("menos falso positivo e a receber fantasma (#362)", () => {
    const aberto = { status: "pendente" as const, dataPagamento: undefined, dataVencimento: "2026-11-01" }
    it("estornado não aparece em vencido nem em duplicado", () => {
      const ls = [lanc({ id: "a", ...aberto, estornadoEm: "2026-11-10" }), lanc({ id: "b", tipo: "despesa", descricao: "X", estornadoEm: "x" }), lanc({ id: "c", tipo: "despesa", descricao: "X" })]
      const r = auditar({ ...base, cards: [], lancamentos: ls })
      expect(da(r, "vencido_em_aberto")).toHaveLength(0)
      expect(da(r, "lancamento_duplicado")).toHaveLength(0)
    })
    it("fatias de lotes diferentes não são dobro; do mesmo lote, são", () => {
      const f = (id: string, loteId: string) => lanc({ id, tipo: "despesa", descricao: "Colagem", valor: 194, loteId, categoria: "x" })
      expect(da(auditar({ ...base, cards: [], lancamentos: [f("a", "L1"), f("b", "L2")] }), "lancamento_duplicado")).toHaveLength(0)
      expect(da(auditar({ ...base, cards: [], lancamentos: [f("a", "L1"), f("b", "L1")] }), "lancamento_duplicado")).toHaveLength(1)
    })
    it("rateio: fatia irmã sem vínculo continua alertando (DEN-002/RAN-006), com ou sem marca", () => {
      const tx = [{ id: "t", data: "2026-11-02", valor: 450, tipo: "entrada", estado: "vinculada", descricao: "Pix", lancamento_ids: ["den"] }]
      const den = lanc({ id: "den", valor: 450, cardId: "c1" })
      const marcado = [den, lanc({ id: "ran", valor: 150, cardId: "c2", obs: "Dividido de den" })]
      const grupo = [{ ...den, rateioGrupoId: "G" }, { ...lanc({ id: "ran", valor: 150, cardId: "c2" }), rateioGrupoId: "G" }] as unknown as LancamentoFinanceiro[]
      const sem = [{ ...den, descricao: "Sinal (75%)" }, lanc({ id: "ran", valor: 150, descricao: "Sinal (25%)" })]
      // o Pix de 600 está ligado só ao DEN de 450
      const t600 = [{ ...tx[0], valor: 600 }]
      for (const lancamentos of [marcado, grupo, sem])
        expect(da(auditar({ ...base, cards: [], lancamentos, transacoes: t600 }), "banco_vinculo_quebrado")).toHaveLength(1)
    })
    it("por lote: ROBE-001 (187 perdido, 188 entregue) não é pedido perdido; lote todo perdido alerta", () => {
      const c187 = card({ id: "c187", numero: "ORC-2026-187", coluna: 10, loteId: "ROBE" })
      const c188 = card({ id: "c188", numero: "ORC-2026-188", coluna: 9, loteId: "ROBE", preco: 1000 })
      const ab = lanc({ id: "ab", valor: 400, loteId: "ROBE", ...aberto })
      const pg = lanc({ id: "pg", valor: 600, loteId: "ROBE" })
      const r = auditar({ ...base, cards: [c187, c188], lancamentos: [pg, ab] })
      expect(da(r, "receber_de_pedido_perdido")).toHaveLength(0)
      expect(da(r, "receber_maior_que_saldo")).toHaveLength(0)
      const p = da(auditar({ ...base, cards: [c187, { ...c188, coluna: 10 }], lancamentos: [ab] }), "receber_de_pedido_perdido")
      expect(p).toHaveLength(1)
      expect(p[0].id).toBe("receber_de_pedido_perdido:lote:ROBE:400")
    })
    it("a receber maior que o saldo e a receber de pedido perdido (inclusive só por lote)", () => {
      const c = card({ id: "c1", preco: 1000 })
      const r1 = auditar({ ...base, cards: [c], lancamentos: [lanc({ id: "p", cardId: "c1", valor: 600 }), lanc({ id: "a", cardId: "c1", valor: 900, ...aberto })] })
      expect(da(r1, "receber_maior_que_saldo")).toHaveLength(1)
      const r2 = auditar({ ...base, cards: [c], lancamentos: [lanc({ id: "p", cardId: "c1", valor: 600 }), lanc({ id: "a", cardId: "c1", valor: 400, ...aberto })] })
      expect(da(r2, "receber_maior_que_saldo")).toHaveLength(0)
      const perdido = card({ id: "c9", numero: "BEN-001", coluna: 10, loteId: "L9" })
      const r3 = auditar({ ...base, cards: [perdido], lancamentos: [lanc({ id: "s", valor: 300, loteId: "L9", ...aberto })] })
      expect(da(r3, "receber_de_pedido_perdido")).toHaveLength(1)
    })
  })
})
