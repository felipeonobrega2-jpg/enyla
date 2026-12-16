import { describe, it, expect, vi, afterEach } from "vitest"
import { decidir, linhaMudo, reiniciar, trecho, type EstadoReligar } from "@/app/lib/whatsappReligar"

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
  it("open e sem mensagem há 60 min a qualquer hora: restart", () => {
    expect(e({ ultimaRecebidaEm: min(61) })).toMatchObject({ acao: "restart", motivo: "mudo" })
  })
  it("não repete o restart por mudo antes de 60 min", () => {
    expect(e({ ultimaRecebidaEm: min(120), religar: { mudoRestartEm: min(20) } }).acao).toBe("nada")
    expect(e({ ultimaRecebidaEm: min(120), religar: { mudoRestartEm: min(61) } }).acao).toBe("restart")
  })
  it("sem janela: de madrugada também reinicia", () => {
    const noite = new Date("2026-12-15T06:00:00Z").getTime()   // 3h em Brasília
    expect(decidir({ agora: noite, estado: "open", ultimaRecebidaEm: new Date(noite - 5 * 3600_000).toISOString(), religar: {} })).toMatchObject({ acao: "restart", motivo: "mudo" })
  })
  it("teto de 6 restarts por mudo em 24 h (os mais velhos não contam)", () => {
    const reg = (n: number, idade: number) => Array.from({ length: n }, (_, i) => ({ em: min(idade + i), motivo: "mudo" as const, ok: false, estado: "open" }))
    expect(e({ ultimaRecebidaEm: min(600), religar: { mudoRestartEm: min(61), registro: reg(6, 61) } }).acao).toBe("nada")
    expect(e({ ultimaRecebidaEm: min(600), religar: { mudoRestartEm: min(61), registro: [...reg(5, 61), ...reg(3, 24 * 60 + 5)] } }).acao).toBe("restart")
  })
})

describe("restart: POST com reserva PUT", () => {
  const chamadas: string[] = []
  const simular = (respostas: number[]) => {
    chamadas.length = 0
    vi.stubEnv("EVOLUTION_API_URL", "http://evo.test"); vi.stubEnv("EVOLUTION_API_KEY", "k"); vi.stubEnv("EVOLUTION_INSTANCE", "enyla")
    vi.stubGlobal("fetch", async (_u: string, init: RequestInit) => {
      chamadas.push(init.method ?? "GET")
      const status = respostas[chamadas.length - 1] ?? 200
      return new Response(JSON.stringify({ n: chamadas.length }), { status })
    })
  }
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })
  it("usa POST e não tenta PUT quando dá certo", async () => {
    simular([201])
    expect(await reiniciar()).toMatchObject({ ok: true, status: 201, metodo: "POST" })
    expect(chamadas).toEqual(["POST"])
  })
  it("404 e 405 caem no PUT", async () => {
    for (const s of [404, 405]) {
      simular([s, 200])
      expect(await reiniciar()).toMatchObject({ ok: true, status: 200, metodo: "PUT" })
      expect(chamadas).toEqual(["POST", "PUT"])
    }
  })
  it("500 não tenta PUT e grava o status e a resposta", async () => {
    simular([500])
    expect(await reiniciar()).toMatchObject({ ok: false, status: 500, metodo: "POST", resposta: expect.stringContaining("n") })
    expect(chamadas).toEqual(["POST"])
  })
  it("mascara o token na resposta", () => {
    expect(trecho({ url: "https://x/api?token=segredo&a=1" })).not.toContain("segredo")
  })
})

describe("resumo", () => {
  it("avisa do restart por mudo nas últimas 24 h", () => {
    expect(linhaMudo({ religarWhatsApp: { mudoRestartEm: min(60) } }, base)).toContain("conectado mas mudo")
    expect(linhaMudo({ religarWhatsApp: { mudoRestartEm: min(60 * 30) } }, base)).toBe("")
    expect(linhaMudo({}, base)).toBe("")
  })
})
