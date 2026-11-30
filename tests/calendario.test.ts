import { describe, it, expect } from "vitest"
import { eventosDoSistema, semanasDoMes, diasDaSemana } from "../app/lib/calendario"
import type { KanbanCard, LancamentoFinanceiro } from "../app/types"

const card = (p: Partial<KanbanCard>): KanbanCard => ({ id: "c", numero: "ORC-1", nomeCliente: "Ana", dimensoes: "", materialNome: "", preco: 1000, quantidade: 1000, data: "", coluna: 5, ...p })
const lanc = (p: Partial<LancamentoFinanceiro>): LancamentoFinanceiro => ({ id: "l", tipo: "receita", descricao: "Parcela", valor: 500, dataVencimento: "2026-12-05", status: "pendente", criadoEm: "", ...p })

describe("calendário", () => {
  it("entrega prevista só de pedido em andamento", () => {
    const ev = eventosDoSistema({ hoje: "2026-11-30", lancamentos: [], kanban: [
      card({ id: "a", dataEntregaPrevista: "2026-12-04" }),
      card({ id: "b", coluna: 0, dataEntregaPrevista: "2026-12-04" }),          // orçamento: não
      card({ id: "c", coluna: 9, dataEntregaPrevista: "2026-12-04" }),          // entregue: não
      card({ id: "d", dataEntregaPrevista: "2026-11-20" }),                      // atrasado
    ] })
    expect(ev.map(e => e.cardId)).toEqual(["d", "a"])
    expect(ev[0].atrasado).toBe(true)
  })
  it("a receber e a pagar em aberto; pago e estornado ficam fora", () => {
    const ev = eventosDoSistema({ hoje: "2026-11-30", kanban: [], lancamentos: [
      lanc({ id: "1" }), lanc({ id: "2", tipo: "despesa", descricao: "Papel" }), lanc({ id: "3", status: "pago" }), lanc({ id: "4", estornadoEm: "x" }),
    ] })
    expect(ev.map(e => e.tipo)).toEqual(["pagar", "receber"])
  })
  it("volta do fornecedor só do que não foi recebido", () => {
    const ev = eventosDoSistema({ hoje: "2026-11-30", kanban: [], lancamentos: [],
      fornecedores: [{ id: "f", nome: "Jerograf", ativo: true, servicos: {} } as never],
      movimentos: [
        { id: "m1", pedidoKey: "k", pedidoLabel: "ORC-1", fornecedorId: "f", etapa: "impressao" as never, enviadoEm: "2026-11-25", prazoPrevisto: "2026-12-02" },
        { id: "m2", pedidoKey: "k", pedidoLabel: "ORC-2", fornecedorId: "f", etapa: "impressao" as never, enviadoEm: "2026-11-25", prazoPrevisto: "2026-12-02", recebidoEm: "2026-11-29" },
      ] })
    expect(ev).toHaveLength(1)
    expect(ev[0].titulo).toBe("Volta do fornecedor · Jerograf")
  })
  it("grade do mês e da semana", () => {
    const s = semanasDoMes(2026, 11)   // dezembro de 2026 começa numa terça
    expect(s[0]).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"])
    expect(s[s.length - 1]).toContain("2026-12-31")
    expect(diasDaSemana("2026-12-03")[0]).toBe("2026-11-29")
  })
})
