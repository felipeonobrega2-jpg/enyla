import { describe, it, expect, vi } from "vitest"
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
  it("open e sem mensagem há 60 min dentro das 7h–23h: restart", () => {
    expect(e({ ultimaRecebidaEm: min(61) })).toMatchObject({ acao: "restart", motivo: "mudo" })
  })
  it("não repete o restart por mudo antes de 60 min", () => {
    expect(e({ ultimaRecebidaEm: min(120), religar: { mudoRestartEm: min(20) } }).acao).toBe("nada")
    expect(e({ ultimaRecebidaEm: min(120), religar: { mudoRestartEm: min(61) } }).acao).toBe("restart")
  })
  it("fora das 7h–23h não dispara", () => {
    const noite = new Date("2026-12-15T03:00:00Z").getTime()   // 0h em Brasília
    expect(decidir({ agora: noite, estado: "open", ultimaRecebidaEm: new Date(noite - 5 * 3600_000).toISOString(), religar: {} }).acao).toBe("nada")
  })
  it("às 7h30 a madrugada quieta não conta como silêncio", () => {
    const manha = new Date("2026-12-15T10:30:00Z").getTime()   // 7h30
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

describe("janela do mudo 7h–23h", () => {
  it("às 22h30 ainda dispara; às 23h30 não", () => {
    const r = (iso: string) => { const a = new Date(iso).getTime(); return decidir({ agora: a, estado: "open", ultimaRecebidaEm: new Date(a - 3 * 3600_000).toISOString(), religar: {} }).acao }
    expect(r("2026-12-16T01:30:00Z")).toBe("restart")   // 22h30
    expect(r("2026-12-16T02:30:00Z")).toBe("nada")      // 23h30
  })
})

const chamadas: { caminho: string; metodo?: string }[] = []
let respostas: { ok: boolean; status: number; corpo: unknown }[] = []
vi.mock("@/app/lib/evolution", () => ({
  evo: async (caminho: string, init?: RequestInit) => { chamadas.push({ caminho, metodo: init?.method }); return respostas.shift() ?? { ok: false, status: 0, corpo: null } },
}))

describe("restart na Evolution", () => {
  it("usa POST", async () => {
    chamadas.length = 0; respostas = [{ ok: true, status: 201, corpo: { instance: { state: "connecting" } } }]
    const r = await reiniciar()
    expect(chamadas).toEqual([{ caminho: "/instance/restart/{i}", metodo: "POST" }])
    expect(r).toMatchObject({ ok: true, status: 201, metodo: "POST" })
  })
  it("404/405 no POST: tenta PUT de reserva", async () => {
    for (const st of [404, 405]) {
      chamadas.length = 0; respostas = [{ ok: false, status: st, corpo: null }, { ok: true, status: 200, corpo: {} }]
      const r = await reiniciar()
      expect(chamadas.map(c => c.metodo)).toEqual(["POST", "PUT"])
      expect(r).toMatchObject({ ok: true, status: 200, metodo: "PUT" })
    }
  })
  it("outro erro (500) não tenta PUT e devolve o status", async () => {
    chamadas.length = 0; respostas = [{ ok: false, status: 500, corpo: { message: "x" } }]
    const r = await reiniciar()
    expect(chamadas.map(c => c.metodo)).toEqual(["POST"])
    expect(r).toMatchObject({ ok: false, status: 500, metodo: "POST", corpo: { message: "x" } })
  })
})
