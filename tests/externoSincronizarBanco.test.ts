import { describe, it, expect, vi, beforeEach } from "vitest"

const est = vi.hoisted(() => ({ diretor: "cfo", resposta: { status: 200, corpo: { ok: true, novas: 0, porConta: [] } } as { status: number; corpo: Record<string, unknown> } }))
vi.mock("@/app/lib/acessoExterno", () => ({ conferirChave: vi.fn(async () => ({ ok: true, diretor: est.diretor })), LIMITE_POR_HORA: 60 }))
vi.mock("@/app/lib/bancoManual", () => ({ sincronizarManual: vi.fn(async () => est.resposta) }))
vi.mock("@/app/lib/diretoriaServidor", () => ({ lerConversa: vi.fn(async () => []), gravarConversa: vi.fn(async () => {}), lerPlanos: vi.fn(async () => ({})) }))
vi.mock("@/app/lib/supabase", () => ({ supabase: {} }))
vi.mock("@/app/lib/conversaDiretor", () => ({ aquecerFoto: vi.fn(), executarFerramenta: vi.fn(), fotoRapida: vi.fn(), producaoAtual: vi.fn(), renovarFoto: vi.fn() }))

import { POST } from "@/app/api/externo/route"
import { sincronizarManual } from "@/app/lib/bancoManual"

const req = (b: unknown) => new Request("http://localhost/api/externo", { method: "POST", headers: { authorization: "Bearer x", "content-type": "application/json" }, body: JSON.stringify(b) }) as never

beforeEach(() => { vi.mocked(sincronizarManual).mockClear(); est.diretor = "cfo"; est.resposta = { status: 200, corpo: { ok: true, novas: 0, porConta: [] } } })

describe("POST /api/externo sincronizar_banco", () => {
  it("CFO sincroniza", async () => {
    const r = await POST(req({ acao: "sincronizar_banco" }))
    expect(r.status).toBe(200)
    expect(sincronizarManual).toHaveBeenCalledTimes(1)
  })
  it("outras chaves recebem 403 e nada roda", async () => {
    for (const d of ["cmo", "cco", "coo", "cto"]) {
      est.diretor = d
      expect((await POST(req({ acao: "sincronizar_banco" }))).status).toBe(403)
    }
    expect(sincronizarManual).not.toHaveBeenCalled()
  })
  it("limite estourado devolve 429 com a hora", async () => {
    est.resposta = { status: 429, corpo: { ok: false, novas: 0, porConta: [], erro: "Só uma atualização a cada 5 minutos.", podeEm: "2099-01-03T12:05:00.000Z" } }
    const r = await POST(req({ acao: "sincronizar_banco" }))
    expect(r.status).toBe(429)
    expect((await r.json()).podeEm).toBe("2099-01-03T12:05:00.000Z")
  })
})
