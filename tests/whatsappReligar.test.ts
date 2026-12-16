import { describe, it, expect } from "vitest"
import { decidir, linhaMudo, reiniciar, type EstadoReligar } from "@/app/lib/whatsappReligar"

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
  it("open e sem mensagem há 60 min (a qualquer hora): restart", () => {
    expect(e({ ultimaRecebidaEm: min(61) })).toMatchObject({ acao: "restart", motivo: "mudo" })
  })
  it("não repete o restart por mudo antes de 60 min", () => {
    expect(e({ ultimaRecebidaEm: min(120), religar: { mudoRestartEm: min(20) } }).acao).toBe("nada")
    expect(e({ ultimaRecebidaEm: min(120), religar: { mudoRestartEm: min(61) } }).acao).toBe("restart")
  })
  it("sem janela: de madrugada também reinicia (24 h x 7 dias)", () => {
    const noite = new Date("2026-12-15T03:00:00Z").getTime()   // 0h em Brasília
    expect(decidir({ agora: noite, estado: "open", ultimaRecebidaEm: new Date(noite - 5 * 3600_000).toISOString(), religar: {} })).toMatchObject({ acao: "restart", motivo: "mudo" })
  })
  it("no máximo 6 restarts por mudo em 24 h", () => {
    const reg = (n: number) => Array.from({ length: n }, (_, i) => ({ em: min(120 + i * 60), motivo: "mudo" as const, ok: true, estado: "open" }))
    expect(e({ ultimaRecebidaEm: min(600), religar: { mudoRestartEm: min(120), registro: reg(5) } }).acao).toBe("restart")
    expect(e({ ultimaRecebidaEm: min(600), religar: { mudoRestartEm: min(120), registro: reg(6) } }).acao).toBe("nada")
    // restarts com mais de 24 h não contam
    const velhos = Array.from({ length: 6 }, (_, i) => ({ em: min(25 * 60 + i * 60), motivo: "mudo" as const, ok: true, estado: "open" }))
    expect(e({ ultimaRecebidaEm: min(600), religar: { registro: velhos } }).acao).toBe("restart")
  })
})

describe("restart: POST com reserva PUT", () => {
  const falso = (respostas: { ok: boolean; status: number }[]) => {
    const chamadas: string[] = []
    const evo = async (_c: string, i?: RequestInit) => { chamadas.push(String(i?.method)); return { ...respostas[chamadas.length - 1], corpo: { x: 1 } } }
    return { evo, chamadas }
  }
  it("usa POST e não tenta PUT quando dá certo", async () => {
    const f = falso([{ ok: true, status: 201 }])
    const r = await reiniciar(f.evo)
    expect(f.chamadas).toEqual(["POST"]); expect(r).toMatchObject({ ok: true, status: 201, metodo: "POST" })
  })
  it("404 ou 405 no POST: tenta PUT", async () => {
    for (const st of [404, 405]) {
      const f = falso([{ ok: false, status: st }, { ok: true, status: 200 }])
      const r = await reiniciar(f.evo)
      expect(f.chamadas).toEqual(["POST", "PUT"]); expect(r).toMatchObject({ ok: true, status: 200, metodo: "PUT" })
    }
  })
  it("outro erro (500): não tenta PUT e devolve o status", async () => {
    const f = falso([{ ok: false, status: 500 }])
    const r = await reiniciar(f.evo)
    expect(f.chamadas).toEqual(["POST"]); expect(r).toMatchObject({ ok: false, status: 500, metodo: "POST" })
  })
})

describe("resumo", () => {
  it("avisa do restart por mudo nas últimas 24 h", () => {
    expect(linhaMudo({ religarWhatsApp: { mudoRestartEm: min(60) } }, base)).toContain("conectado mas mudo")
    expect(linhaMudo({ religarWhatsApp: { mudoRestartEm: min(60 * 30) } }, base)).toBe("")
    expect(linhaMudo({}, base)).toBe("")
  })
})
