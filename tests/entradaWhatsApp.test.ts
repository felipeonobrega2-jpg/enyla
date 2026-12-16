import { describe, it, expect } from "vitest"
import { lerEntrada, avisoWhats } from "@/app/lib/entradaWhatsApp"

const agora = new Date("2026-12-15T15:00:00Z").getTime()   // 12h em Brasília
const min = (n: number) => new Date(agora - n * 60_000).toISOString()
const l = (o: Partial<Parameters<typeof lerEntrada>[0]>) => lerEntrada({ agora, estado: "open", ultimaGravadaEm: min(5), ...o })

describe("saúde da entrada do WhatsApp", () => {
  it("open com mensagem recente e sem atraso: ok", () => expect(l({ atrasoMin: 1 }).situacao).toBe("ok"))
  it("connecting curto (até 10 min): reconectando, sem aviso", () => {
    const r = l({ estado: "connecting", foraDesde: min(4) })
    expect(r.situacao).toBe("reconectando")
    expect(avisoWhats({ whatsappEntrada: r })).toBeNull()
  })
  it("fora há mais de 10 min sem nada entrando nem saindo: caiu (QR)", () => {
    const r = l({ estado: "close", foraDesde: min(12), ultimaGravadaEm: min(200) })
    expect(r.situacao).toBe("caiu")
    expect(avisoWhats({ whatsappEntrada: r })?.titulo).toBe("WhatsApp desconectado")
  })
  it("rótulo connecting há 1 h mas respostas saindo e entrada parada: parada, sem pedir QR", () => {
    const r = l({ estado: "connecting", foraDesde: min(60), ultimaGravadaEm: min(300), saiuRecente: true })
    expect(r.situacao).toBe("parada")
    expect(r.texto).toContain("respostas continuam saindo")
    expect(avisoWhats({ whatsappEntrada: r })?.detalhe).toContain("Não precisa de QR")
  })
  it("open mas mensagens chegando com 5 h de atraso: atrasada", () => {
    expect(l({ atrasoMin: 300 }).situacao).toBe("atrasada")
  })
  it("open sem nada há 2 h em horário de movimento: parada; de madrugada não", () => {
    expect(l({ ultimaGravadaEm: min(120) }).situacao).toBe("parada")
    const noite = new Date("2026-12-15T06:00:00Z").getTime()
    expect(lerEntrada({ agora: noite, estado: "open", ultimaGravadaEm: new Date(noite - 5 * 3600_000).toISOString() }).situacao).toBe("ok")
  })
  it("sem leitura nova usa o rótulo antigo", () => {
    expect(avisoWhats({ whatsappConexao: { estado: "connecting", em: min(5) } })?.tipo).toBe("caiu")
    expect(avisoWhats({ whatsappConexao: { estado: "open" } })).toBeNull()
  })
})
