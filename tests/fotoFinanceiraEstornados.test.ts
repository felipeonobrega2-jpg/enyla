// Foto financeira da diretoria: lançamento estornado (estornadoEm) não conta como recebido; o a receber sobe pelo valor dele.
// Mesmo corte de ?o=financeiro. Só leitura.
import { describe, it, expect } from "vitest"
import { financeiroDoAndar, semEstornados } from "@/app/lib/financeiroAndar"
import type { KanbanCard, LancamentoFinanceiro } from "@/app/types"

const hoje = new Date(2026, 11, 8)
const card = (id: string, numero: string, preco: number) => ({ id, numero, nomeCliente: `Cliente ${numero}`, coluna: 1, preco, quantidade: 100, data: "01/12/2026, 10:00:00" })
const pago = (id: string, cardId: string, numero: string, valor: number, extra: object = {}) => ({
  id, tipo: "receita", descricao: "Pagamento", valor, dataVencimento: "2026-12-05", status: "pago", dataPagamento: "2026-12-05",
  cardId, cardNumero: numero, nomeCliente: `Cliente ${numero}`, criadoEm: "x", ...extra,
})

describe("foto da diretoria sem estornados", () => {
  it("receita paga e depois estornada não conta como recebida; o a receber sobe pelo valor dela", () => {
    const kanban = [card("k1", "100", 1000)] as unknown as KanbanCard[]
    const lancs = [pago("l1", "k1", "100", 400), pago("l2", "k1", "100", 600, { estornadoEm: "2026-12-08T10:00:00Z" })] as unknown as LancamentoFinanceiro[]
    const com = financeiroDoAndar(kanban, lancs, null, hoje)
    const sem = financeiroDoAndar(kanban, semEstornados(lancs), null, hoje)
    expect(sem.recebidoMes).toBe(400)
    expect(sem.aReceber - com.aReceber).toBe(600)
  })

  it("MAU-009 (551,25) + MAU-010 (480): a diferença de 1.031,25 some", () => {
    const kanban = [card("a", "MAU-009", 551.25), card("b", "MAU-010", 480)] as unknown as KanbanCard[]
    const lancs = [
      pago("a1", "a", "MAU-009", 551.25, { estornadoEm: "2026-12-08T10:00:00Z" }),
      pago("b1", "b", "MAU-010", 480, { estornadoEm: "2026-12-08T10:00:00Z" }),
    ] as unknown as LancamentoFinanceiro[]
    const foto = financeiroDoAndar(kanban, semEstornados(lancs), null, hoje)
    const porta = financeiroDoAndar(kanban, lancs.filter(l => !l.estornadoEm), null, hoje)
    expect(foto.aReceber).toBe(porta.aReceber)
    expect(foto.recebidoMes).toBe(0)
    expect(Math.round((foto.aReceber - financeiroDoAndar(kanban, lancs, null, hoje).aReceber) * 100) / 100).toBe(1031.25)
  })
})
