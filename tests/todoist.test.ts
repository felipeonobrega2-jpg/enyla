import { describe, it, expect } from "vitest"
import { daTodoist, ordenarTarefas, grupoDa, rotuloPrazo } from "../app/lib/todoist"

describe("Todoist", () => {
  it("converte a tarefa da API v1 (data, hora, repetição, prioridade)", () => {
    const t = daTodoist({ id: "6X7", content: "Ligar pro Maurício", priority: 4, due: { date: "2026-12-03T10:00:00", string: "amanhã 10h", is_recurring: false } })
    expect(t).toMatchObject({ id: "6X7", texto: "Ligar pro Maurício", data: "2026-12-03", hora: "10:00", prioridade: 4, prazoTexto: "amanhã 10h" })
    expect(t.repete).toBeUndefined()
    expect(t.url).toBe("https://app.todoist.com/app/task/6X7")
    expect(daTodoist({ id: "1", content: "x", due: { date: "2026-12-05", is_recurring: true } })).toMatchObject({ data: "2026-12-05", repete: true, prioridade: 1 })
    expect(daTodoist({ id: "1", content: "x", due: null }).data).toBeUndefined()
  })

  it("ordena: com data primeiro (data, hora), sem data no fim; prioridade desempata", () => {
    const l = ordenarTarefas([
      { id: "a", texto: "sem data", prioridade: 4, url: "" },
      { id: "b", texto: "dia 5", data: "2026-12-05", prioridade: 1, url: "" },
      { id: "c", texto: "dia 3 10h", data: "2026-12-03", hora: "10:00", prioridade: 1, url: "" },
      { id: "d", texto: "dia 3 sem hora p1", data: "2026-12-03", prioridade: 4, url: "" },
      { id: "e", texto: "dia 3 sem hora", data: "2026-12-03", prioridade: 1, url: "" },
    ])
    expect(l.map(t => t.id)).toEqual(["c", "d", "e", "b", "a"])
  })

  it("agrupa e escreve o prazo", () => {
    const base = { id: "x", texto: "", prioridade: 1 as const, url: "" }
    const hoje = "2026-12-03"
    expect(grupoDa({ ...base, data: "2026-12-01" }, hoje)).toBe("atrasada")
    expect(grupoDa({ ...base, data: hoje }, hoje)).toBe("hoje")
    expect(grupoDa({ ...base, data: "2026-12-09" }, hoje)).toBe("depois")
    expect(grupoDa(base, hoje)).toBe("sem-data")
    expect(rotuloPrazo({ ...base, data: hoje, hora: "10:00" }, hoje)).toBe("hoje 10:00")
    expect(rotuloPrazo({ ...base, data: "2026-12-04" }, hoje)).toBe("amanhã")
    expect(rotuloPrazo({ ...base, data: "2026-12-02" }, hoje)).toBe("ontem")
    expect(rotuloPrazo({ ...base, data: "2027-01-15" }, hoje)).toBe("15 jan")
    expect(rotuloPrazo(base, hoje)).toBeNull()
  })
})
