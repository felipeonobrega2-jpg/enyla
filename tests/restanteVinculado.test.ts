import { describe, it, expect } from "vitest"
import { lancamentosDoPedido, restanteVinculadoVaiPago, reverteriaPago, mudou } from "../app/lib/digitalFinanceiro"
import { receberDigital } from "../app/lib/receberDigital"
import { totaisAReceber } from "../app/lib/aReceber"
import type { LancamentoFinanceiro } from "../app/types"

// Issue #390: restante com Pix vinculado no extrato não volta a pendente nem entra no a receber.
const hoje = "2026-12-15"
const pedido = (id: string, restante: number) => ({ id, nome: "Cliente", status: "producao", custo: 0, sinal: 100, restante, total: 100 + restante, sinalPagoEm: "2026-11-20T12:00:00.000Z" })
const restantes: [string, number, string][] = [["DIG-0037", 653, "2026-12-01"], ["DIG-0052", 519.23, "2026-12-01"], ["DIG-0119", 310, "2026-12-04"], ["DIG-0127", 338, "2026-12-04"]]
const lancRestante = (id: string, v: number) => lancamentosDoPedido(pedido(id, v), "x").find(l => l.id.endsWith("restante"))! as LancamentoFinanceiro
const vinculos = new Map<string, string | null>(restantes.map(([id, , d]) => [`dig-${id}-restante`, d]))

describe.each(restantes)("restante %s (R$ %s, Pix de %s)", (id, valor, data) => {
  const pendente = lancRestante(id, valor)

  it("1. com Pix vinculado a linha do extrato, o restante fica pago (status do Asaas não sobrescreve)", () => {
    expect(pendente.status).toBe("pendente")
    expect(restanteVinculadoVaiPago(pendente, vinculos)).toMatchObject({ status: "pago", dataPagamento: data, valor })
    expect(restanteVinculadoVaiPago(pendente, new Map())).toBe(pendente)
  })

  it("2. edição manual para pago não é revertida pela sincronização", () => {
    const naBase = { ...pendente, status: "pago" as const, dataPagamento: data }
    expect(mudou(naBase, pendente)).toBe(true)          // sem a trava, a sincronização reescreveria como pendente
    expect(reverteriaPago(naBase, pendente)).toBe(true) // a trava barra esse caso
    expect(reverteriaPago(pendente, naBase)).toBe(false) // pendente → pago segue permitido
  })

  it("3. o a receber exclui o restante vinculado (tela e porta usam a mesma conta)", () => {
    const sinal = lancamentosDoPedido(pedido(id, valor), "x").find(l => l.id.endsWith("sinal"))! as LancamentoFinanceiro
    const pedidos = [pedido(id, valor)]
    const antes = receberDigital(pedidos, [sinal, pendente], hoje)
    const depois = receberDigital(pedidos, [sinal, pendente], hoje, vinculos)
    expect(antes[0].aReceber).toBe(valor)
    expect(depois[0].aReceber).toBe(0)
    expect(depois[0].recebido).toBeCloseTo(100 + valor, 2)
  })
})

describe("4. total dos quatro restantes", () => {
  const pedidos = restantes.map(([id, v]) => pedido(id, v))
  const lancs = pedidos.flatMap(p => lancamentosDoPedido(p, "x")) as LancamentoFinanceiro[]
  it("a receber da porta cai R$ 1.820,23 (soma dos quatro Pix) com os vínculos; sem vínculo segue igual", () => {
    const sem = totaisAReceber([], lancs, [], pedidos)
    const com = totaisAReceber([], lancs, [], pedidos, vinculos)
    expect(sem.pedidos).toBeCloseTo(1820.23, 2)
    expect(com.pedidos).toBe(0)
  })
  it("não mexe em restante sem vínculo nem em sinal", () => {
    const so = new Map([["dig-DIG-0037-restante", "2026-12-01"]])
    const com = totaisAReceber([], lancs, [], pedidos, so)
    expect(com.pedidos).toBeCloseTo(1820.23 - 653, 2)
    expect(restanteVinculadoVaiPago(lancs.find(l => l.id === "dig-DIG-0037-sinal")!, vinculos).status).toBe("pago")
  })
})
