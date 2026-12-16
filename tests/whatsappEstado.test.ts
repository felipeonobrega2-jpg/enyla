import { describe, it, expect } from "vitest"
import { avaliarSaude, somarHistorico, HISTORICO_MAX, type Saude, type EntradaSaude } from "@/app/lib/whatsappEstado"

const base = new Date("2026-12-16T06:00:00Z").getTime()
const min = (n: number) => new Date(base - n * 60_000).toISOString()
const av = (o: Partial<EntradaSaude>) => avaliarSaude({ agora: base, estado: "open", ...o })

describe("estado real do WhatsApp", () => {
  it("open sem atraso: conectado, sem aviso", () => {
    expect(av({ atrasoMin: 2 })).toMatchObject({ saude: { situacao: "conectado" }, aviso: null })
  })
  it("Evolution sem resposta: não conclui nada", () => {
    expect(av({ estado: null })).toBeNull()
  })
  it("connecting curto: reconectando, sem aviso", () => {
    const r = av({ estado: "connecting", con: { estado: "connecting", em: min(3) } })!
    expect(r.saude.situacao).toBe("reconectando")
    expect(r.aviso).toBeNull()
  })
  it("fora há 15 min mas só 1 checagem: não avisa", () => {
    expect(av({ estado: "connecting", con: { estado: "connecting", em: min(15) } })!.aviso).toBeNull()
  })
  it("fora há 5 min com 2 checagens: não avisa (menos de 10 min)", () => {
    const saude: Saude = { situacao: "reconectando", desde: min(5), foraChecagens: 1 }
    expect(av({ estado: "connecting", saude })!.aviso).toBeNull()
  })
  it("fora há mais de 10 min e 2 checagens: avisa desconectado, uma vez só", () => {
    const saude: Saude = { situacao: "caiu", desde: min(12), foraChecagens: 1 }
    const r = av({ estado: "close", saude })!
    expect(r.aviso).toMatchObject({ situacao: "caiu", titulo: "WhatsApp da Enyla desconectado" })
    const de2 = av({ estado: "close", saude: { ...r.saude, foraChecagens: 2 } })!
    expect(de2.aviso).toBeNull()
  })
  it("connecting que vira close na mesma queda segue contando", () => {
    const saude: Saude = { situacao: "reconectando", desde: min(12), foraChecagens: 1 }
    expect(av({ estado: "close", saude })!.aviso?.situacao).toBe("caiu")
  })
  it("aparelho removido (401): precisa de QR, avisa na hora", () => {
    const r = av({ estado: "close", con: { estado: "close", em: min(1), motivo: 401, removido: true } })!
    expect(r.saude.situacao).toBe("precisa_qr")
    expect(r.aviso?.titulo).toBe("WhatsApp da Enyla precisa do QR")
  })
  it("já avisou 'desconectado' e depois precisa de QR: avisa o QR também", () => {
    const saude: Saude = { situacao: "caiu", desde: min(30), foraChecagens: 5, avisadoEm: min(10), avisadoSituacao: "caiu" }
    expect(av({ estado: "close", con: { estado: "close", em: min(1), removido: true }, saude })!.aviso?.situacao).toBe("precisa_qr")
  })
  it("conectado com mensagens atrasadas: aviso de atraso, não de 'desconectado'", () => {
    const r = av({ atrasoMin: 90 })!
    expect(r.saude.situacao).toBe("atrasado")
    expect(r.aviso?.titulo).toMatch(/atraso/)
    expect(r.aviso?.titulo).not.toMatch(/desconectado/)
    expect(av({ atrasoMin: 90, saude: r.saude })!.aviso).toBeNull()
  })
  it("voltou a conectado: zera o aviso para a próxima queda", () => {
    const saude: Saude = { situacao: "caiu", desde: min(30), foraChecagens: 5, avisadoEm: min(10), avisadoSituacao: "caiu" }
    const r = av({ atrasoMin: 0, saude })!
    expect(r.saude).toMatchObject({ situacao: "conectado", avisadoEm: undefined })
    expect(r.mudou).toBe(true)
  })
})

describe("histórico", () => {
  it("guarda só as últimas 200, a mais nova primeiro", () => {
    let l = somarHistorico(undefined, { em: "0", de: null, para: "conectado", origem: "vigia" })
    for (let i = 1; i < 250; i++) l = somarHistorico(l, { em: String(i), de: null, para: "caiu", origem: "webhook" })
    expect(l).toHaveLength(HISTORICO_MAX)
    expect(l[0].em).toBe("249")
  })
})
