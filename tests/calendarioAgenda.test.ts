import { describe, it, expect } from "vitest"
import { resumoAgenda, diasDaAgenda, totaisDoDia, valorCurto, somarDiasIso, type EventoCalendario } from "../app/lib/calendario"

const ev = (id: string, data: string, tipo: EventoCalendario["tipo"], valor?: number, atrasado = false): EventoCalendario => ({ id, data, tipo, titulo: id, valor, atrasado })
const hoje = "2026-12-09"
const lista = [
  ev("a", "2026-12-01", "receber", 500, true), ev("b", "2026-12-05", "pagar", 300, true), ev("c", "2026-12-07", "entrega", 3000, true),
  ev("d", hoje, "entrega", 2000), ev("e", hoje, "receber", 1000), ev("f", "2026-12-11", "pagar", 250), ev("g", "2026-12-15", "receber", 800),
  ev("h", "2026-12-16", "receber", 9999), ev("i", "2026-12-10", "google"),
]

describe("agenda do calendário", () => {
  it("resumo: hoje, 7 dias (hoje incluído) e atrasados", () => {
    const r = resumoAgenda(lista, hoje)
    expect(r.hoje).toBe(2)
    expect(r.entregasSemana).toBe(1)
    expect(r.receberSemana).toEqual({ n: 2, total: 1800 })   // hoje e dia 15 (16 fica fora)
    expect(r.pagarSemana).toEqual({ n: 1, total: 250 })
    expect(r.atrasados).toEqual({ n: 3, receber: 500, pagar: 300 })
  })
  it("dias da agenda: só com algo, hoje sempre, atrasados fora", () => {
    const d = diasDaAgenda(lista, hoje, 7)
    expect(d.map(x => x.data)).toEqual([hoje, "2026-12-10", "2026-12-11", "2026-12-15"])
    expect(diasDaAgenda([], hoje, 7)).toEqual([{ data: hoje, eventos: [] }])
  })
  it("totais do dia e valor curto", () => {
    expect(totaisDoDia(lista.filter(e => e.data === hoje))).toEqual({ entra: 1000, sai: 0 })
    expect(valorCurto(850)).toBe("R$ 850")
    expect(valorCurto(1250)).toBe("R$ 1,3 mil")
    expect(valorCurto(15400)).toBe("R$ 15 mil")
    expect(somarDiasIso("2026-12-30", 3)).toBe("2027-01-02")
  })
})
