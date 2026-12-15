import { describe, it, expect } from "vitest"
import { decidir, linhaMudo, type EstadoReligar } from "@/app/lib/whatsappReligar"

// 15/12/2026 12:00 em Brasília = 15:00 UTC
const base = new Date("2026-12-15T15:00:00Z").getTime()
const min = (n: number) => new Date(base - n * 60_000).toISOString()
const e = (o: Partial<Parameters<typeof decidir>[0]> & { religar?: EstadoReligar }) => decidir({ agora: base, estado: "open", religar: {}, ...o })

describe("religar a instância: fora do ar", () => {
  it("fora há menos de 5 min: espera", () => {
    expect(e({ estado: "connecting", foraDesdeConfig: min(3) }).acao).toBe("nada")
  })
  it("primeira vez vista fora: começa a contar, não reinicia", () => {
    const d = e({ estado: "close" })
    expect(d.acao).toBe("nada")
    expect(d.foraDesde).toBe(new Date(base).toISOString())
  })
  it("fora há mais de 5 min: restart", () => {
    const d = e({ estado: "connecting", foraDesdeConfig: min(6) })
    expect(d).toMatchObject({ acao: "restart", motivo: "fora" })
  })
  it("no máximo 1 restart a cada 15 min", () => {
    expect(e({ estado: "close", religar: { foraDesde: min(30), tentativas: 1, ultimoRestartEm: min(10) } }).acao).toBe("nada")
    expect(e({ estado: "close", religar: { foraDesde: min(30), tentativas: 1, ultimoRestartEm: min(15) } }).acao).toBe("restart")
  })
  it("depois de 3 tentativas avisa o QR uma vez só", () => {
    const r: EstadoReligar = { foraDesde: min(90), tentativas: 3, ultimoRestartEm: min(16) }
    expect(e({ estado: "close", religar: r }).acao).toBe("avisar_qr")
    expect(e({ estado: "close", religar: { ...r, qrAvisadoEm: min(1) } }).acao).toBe("nada")
  })
  it("não avisa o QR antes de passar 15 min do 3º restart", () => {
    expect(e({ estado: "close", religar: { foraDesde: min(90), tentativas: 3, ultimoRestartEm: min(5) } }).acao).toBe("nada")
  })
  it("Evolution inacessível (estado nulo): não faz nada", () => {
    expect(e({ estado: null }).acao).toBe("nada")
  })
})

describe("religar a instância: conectado mas mudo", () => {
  it("open e mensagem há 30 min: nada", () => {
    expect(e({ ultimaRecebidaEm: min(30) }).acao).toBe("nada")
  })
  it("open e sem mensagem há 60 min dentro das 8h–22h: restart", () => {
    expect(e({ ultimaRecebidaEm: min(61) })).toMatchObject({ acao: "restart", motivo: "mudo" })
  })
  it("não repete o restart por mudo antes de 60 min", () => {
    expect(e({ ultimaRecebidaEm: min(120), religar: { mudoRestartEm: min(20) } }).acao).toBe("nada")
    expect(e({ ultimaRecebidaEm: min(120), religar: { mudoRestartEm: min(61) } }).acao).toBe("restart")
  })
  it("fora das 8h–22h não dispara", () => {
    const noite = new Date("2026-12-15T03:00:00Z").getTime()   // 0h em Brasília
    expect(decidir({ agora: noite, estado: "open", ultimaRecebidaEm: new Date(noite - 5 * 3600_000).toISOString(), religar: {} }).acao).toBe("nada")
  })
  it("às 8h30 a madrugada quieta não conta como silêncio", () => {
    const manha = new Date("2026-12-15T11:30:00Z").getTime()   // 8h30
    expect(decidir({ agora: manha, estado: "open", ultimaRecebidaEm: new Date(manha - 10 * 3600_000).toISOString(), religar: {} }).acao).toBe("nada")
  })
})

describe("resumo", () => {
  it("avisa do restart por mudo nas últimas 24 h", () => {
    expect(linhaMudo({ religarWhatsApp: { mudoRestartEm: min(60) } }, base)).toContain("conectado mas mudo")
    expect(linhaMudo({ religarWhatsApp: { mudoRestartEm: min(60 * 30) } }, base)).toBe("")
    expect(linhaMudo({}, base)).toBe("")
  })
})
