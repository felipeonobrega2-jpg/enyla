import { describe, it, expect, vi } from "vitest"
import { createHmac } from "node:crypto"
import {
  assinarState, validarState, assinaturaWebhookValida, desafioWebhook, calcularJanelas, janelaAberta,
  extrairEventos, precisaRenovar, renovarTokenLongo, trocarCodePorTokenLongo, inscreverWebhook, urlLogin, ESCOPOS,
} from "@/app/lib/instagram"

const SEGREDO = "segredo-de-teste"
const assinar = (corpo: string, s = SEGREDO) => "sha256=" + createHmac("sha256", s).update(corpo).digest("hex")
const resposta = (o: unknown) => Promise.resolve({ json: () => Promise.resolve(o) } as Response)

describe("assinatura do webhook", () => {
  const corpo = JSON.stringify({ object: "instagram", entry: [] })
  it("aceita a assinatura válida", () => expect(assinaturaWebhookValida(corpo, assinar(corpo), SEGREDO)).toBe(true))
  it("recusa assinatura de outro segredo", () => expect(assinaturaWebhookValida(corpo, assinar(corpo, "outro"), SEGREDO)).toBe(false))
  it("recusa corpo alterado", () => expect(assinaturaWebhookValida(corpo + " ", assinar(corpo), SEGREDO)).toBe(false))
  it("recusa sem cabeçalho, sem prefixo ou sem secret configurado", () => {
    expect(assinaturaWebhookValida(corpo, null, SEGREDO)).toBe(false)
    expect(assinaturaWebhookValida(corpo, assinar(corpo).slice(7), SEGREDO)).toBe(false)
    expect(assinaturaWebhookValida(corpo, assinar(corpo), undefined)).toBe(false)
  })
})

describe("verificação do webhook", () => {
  const q = (o: Record<string, string>) => new URLSearchParams(o)
  it("devolve o desafio com o verify token certo", () =>
    expect(desafioWebhook(q({ "hub.mode": "subscribe", "hub.verify_token": "vt", "hub.challenge": "123" }), "vt")).toBe("123"))
  it("recusa token errado, modo errado ou verify token não configurado", () => {
    expect(desafioWebhook(q({ "hub.mode": "subscribe", "hub.verify_token": "x", "hub.challenge": "123" }), "vt")).toBeNull()
    expect(desafioWebhook(q({ "hub.mode": "outro", "hub.verify_token": "vt", "hub.challenge": "123" }), "vt")).toBeNull()
    expect(desafioWebhook(q({ "hub.mode": "subscribe", "hub.verify_token": "vt", "hub.challenge": "123" }), undefined)).toBeNull()
  })
})

describe("state do login", () => {
  it("vale dentro de 10 minutos", () => {
    const s = assinarState(SEGREDO, 1_000_000, "abc")
    expect(validarState(SEGREDO, s, 1_000_000 + 9 * 60_000)).toBe(true)
  })
  it("recusa vencido, adulterado, de outro segredo e vazio", () => {
    const s = assinarState(SEGREDO, 1_000_000, "abc")
    expect(validarState(SEGREDO, s, 1_000_000 + 11 * 60_000)).toBe(false)
    expect(validarState(SEGREDO, s.replace("abc", "abd"), 1_000_000)).toBe(false)
    expect(validarState("outro", s, 1_000_000)).toBe(false)
    expect(validarState(SEGREDO, null)).toBe(false)
  })
  it("a URL do login leva os três escopos e o state", () => {
    const u = new URL(urlLogin("app1", "https://x.test/api/social/oauth", "st"))
    expect(u.searchParams.get("scope")).toBe(ESCOPOS.join(","))
    expect(ESCOPOS).toHaveLength(3)
    expect(u.searchParams.get("state")).toBe("st")
  })
})

describe("janelas de resposta", () => {
  const t = Date.UTC(2026, 10, 28, 12, 0, 0)
  it("24 horas e 7 dias depois da última mensagem do lead", () => {
    const j = calcularJanelas(t)
    expect(j.janela24hAte.toISOString()).toBe("2026-11-29T12:00:00.000Z")
    expect(j.janela7dAte.toISOString()).toBe("2026-12-05T12:00:00.000Z")
  })
  it("aberta até o fim da janela, fechada depois", () => {
    const j = calcularJanelas(t)
    expect(janelaAberta(j.janela24hAte, t + 23 * 3600_000)).toBe(true)
    expect(janelaAberta(j.janela24hAte, t + 25 * 3600_000)).toBe(false)
    expect(janelaAberta(j.janela7dAte, t + 25 * 3600_000)).toBe(true)
    expect(janelaAberta(null)).toBe(false)
  })
})

describe("leitura do webhook", () => {
  const nosso = "100"
  it("DM recebida, resposta a story e eco da nossa conta", () => {
    const ev = extrairEventos({ object: "instagram", entry: [{ id: nosso, time: 1, messaging: [
      { sender: { id: "200" }, recipient: { id: nosso }, timestamp: 5000, message: { mid: "m1", text: "oi" } },
      { sender: { id: "200" }, recipient: { id: nosso }, timestamp: 6000, message: { mid: "m2", text: "legal", reply_to: { story: { id: "s1" } } } },
      { sender: { id: nosso }, recipient: { id: "200" }, timestamp: 7000, message: { mid: "m3", text: "olá", is_echo: true } },
      { sender: { id: "200" }, recipient: { id: nosso }, timestamp: 8000, read: {} },
    ] }] })
    expect(ev.map(e => [e.tipo, e.direcao, e.igsid])).toEqual([["dm", "recebida", "200"], ["resposta_story", "recebida", "200"], ["dm", "enviada", "200"]])
    expect(ev[0].em).toBe(5000)
  })
  it("comentário e menção; comentário da própria conta é ignorado", () => {
    const ev = extrairEventos({ object: "instagram", entry: [{ id: nosso, time: 2, changes: [
      { field: "comments", value: { id: "c1", text: "quero", from: { id: "300", username: "fulano" }, media: { id: "p1" } } },
      { field: "comments", value: { id: "c2", text: "obrigado", from: { id: nosso } } },
      { field: "mentions", value: { comment_id: "c3", media_id: "p2", from: { id: "400" } } },
    ] }] })
    expect(ev.map(e => [e.tipo, e.igsid, e.externoId])).toEqual([["comentario", "300", "c1"], ["mencao", "400", "c3"]])
    expect(ev[0].handle).toBe("fulano")
  })
  it("corpo que não é do Instagram não gera evento", () => {
    expect(extrairEventos({ object: "page", entry: [] })).toEqual([])
    expect(extrairEventos(null)).toEqual([])
  })
})

describe("token de longa duração", () => {
  const agora = Date.UTC(2026, 10, 28)
  it("renova só quando faltam menos de 20 dias", () => {
    expect(precisaRenovar((agora + 30 * 86400_000) / 1000, agora)).toBe(false)
    expect(precisaRenovar((agora + 19 * 86400_000) / 1000, agora)).toBe(true)
    expect(precisaRenovar(null, agora)).toBe(true)
  })
  it("refresh devolve o token novo e a validade", async () => {
    const buscar = vi.fn(() => resposta({ access_token: "novo", expires_in: 5184000 }))
    const r = await renovarTokenLongo("antigo", buscar as unknown as typeof fetch)
    expect(r).toMatchObject({ ok: true, token: "novo" })
    expect(String((buscar.mock.calls[0] as unknown[])[0])).toContain("ig_refresh_token")
  })
  it("refresh recusado não vaza o corpo da resposta", async () => {
    const r = await renovarTokenLongo("antigo", (() => resposta({ error: { message: "token abc123 expirou" } })) as unknown as typeof fetch)
    expect(r).toEqual({ ok: false, erro: "O Instagram recusou a renovação do token." })
  })
  it("code vira token curto e depois longo", async () => {
    const buscar = vi.fn()
      .mockImplementationOnce(() => resposta({ data: [{ access_token: "curto", user_id: 77 }] }))
      .mockImplementationOnce(() => resposta({ access_token: "longo", expires_in: 5184000 }))
    const r = await trocarCodePorTokenLongo({ appId: "a", appSecret: "s", redirectUri: "https://x.test/cb", code: "c" }, buscar as unknown as typeof fetch)
    expect(r).toMatchObject({ ok: true, token: "longo", userId: "77" })
    expect(String(buscar.mock.calls[1][0])).toContain("ig_exchange_token")
  })
  it("code recusado devolve erro sem token", async () => {
    const r = await trocarCodePorTokenLongo({ appId: "a", appSecret: "s", redirectUri: "u", code: "c" }, (() => resposta({ error_message: "x" })) as unknown as typeof fetch)
    expect(r.ok).toBe(false)
  })
})

describe("assinatura do webhook da conta (subscribed_apps)", () => {
  it("chama POST na v27.0 com messages,comments e o token no cabeçalho", async () => {
    const f = vi.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ success: true }) } as Response))
    expect(await inscreverWebhook("123", "TOKEN", f as unknown as typeof fetch)).toEqual({ ok: true })
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe("https://graph.instagram.com/v27.0/123/subscribed_apps?subscribed_fields=messages%2Ccomments")
    expect(init.method).toBe("POST")
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer TOKEN")
    expect(url).not.toContain("TOKEN")
  })
  it("devolve erro (sem lançar) quando o Instagram recusa", async () => {
    const f = vi.fn(() => Promise.resolve({ ok: false, status: 400, json: () => Promise.resolve({ error: { message: "Permissão negada" } }) } as Response))
    const r = await inscreverWebhook("123", "TOKEN", f as unknown as typeof fetch)
    expect(r.ok).toBe(false)
    expect(!r.ok && r.erro).toContain("HTTP 400")
    expect(!r.ok && r.erro).not.toContain("TOKEN")
  })
  it("devolve erro (sem lançar) quando a rede falha ou falta o id da conta", async () => {
    const f = vi.fn(() => Promise.reject(new Error("rede")))
    expect((await inscreverWebhook("123", "T", f as unknown as typeof fetch)).ok).toBe(false)
    expect((await inscreverWebhook(null, "T", f as unknown as typeof fetch)).ok).toBe(false)
    expect(f).toHaveBeenCalledTimes(1)
  })
})
