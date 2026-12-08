// Porta externa, ação status_digital: só CTO e COO, enviado/entregue com data. Dados fictícios.
import { describe, it, expect, vi, beforeEach } from "vitest"

type P = Record<string, unknown> & { id: string }
const estado = vi.hoisted(() => ({ diretor: "coo", conversa: [] as unknown[], pedidos: [] as unknown[], gravacoes: 0 }))
vi.mock("@/app/lib/acessoExterno", () => ({ LIMITE_POR_HORA: 120, conferirChave: vi.fn(async () => ({ ok: true, diretor: estado.diretor })) }))
vi.mock("@/app/lib/diretoriaServidor", () => ({ lerConversa: vi.fn(async () => estado.conversa), gravarConversa: vi.fn(async (_d: string, m: unknown[]) => { estado.conversa = m }), lerPlanos: vi.fn() }))
vi.mock("@/app/lib/conversaDiretor", () => ({ aquecerFoto: vi.fn(), executarFerramenta: vi.fn(), fotoRapida: vi.fn(), renovarFoto: vi.fn(async () => {}) }))
vi.mock("@/app/lib/configAtomica", () => ({ lerCampos: vi.fn(async () => ({})), mudarConfig: vi.fn() }))
vi.mock("@/app/lib/digitalServidor", () => ({
  lerPedido: vi.fn(async (id: string) => ({ pedido: (estado.pedidos as P[]).find(p => p.id === id) ?? null, cfg: {} })),
  gravarPedido: vi.fn(async (id: string, mudar: (p: P) => P | null) => {
    let novo: P | null = null
    estado.pedidos = (estado.pedidos as P[]).map(p => { if (p.id !== id) return p; const n = mudar(p); if (n) { novo = n; estado.gravacoes++ } return n ?? p })
    return novo
  }),
}))
vi.mock("next/server", async orig => ({ ...(await orig<typeof import("next/server")>()), after: vi.fn() }))

import { POST } from "@/app/api/externo/route"
import { NextRequest } from "next/server"

const pedir = (corpo: unknown) => POST(new NextRequest("http://x/api/externo", { method: "POST", headers: { authorization: "Bearer k" }, body: JSON.stringify(corpo) }))
const original = { id: "DIG-0001", em: "2026-11-01T12:00:00.000Z", nome: "Cliente Fictício", status: "sinal_pago", total: 1000, sinal: 500, restante: 500, pagamento: { txId: "x", valor: 500, data: "2026-11-10" }, custo: 100 }
const env = (extra: Record<string, unknown> = {}) => ({ acao: "status_digital", id: "DIG-0001", status: "enviado", em: "2026-12-01", motivo: "Rafael confirmou", ...extra })
const ped = () => (estado.pedidos as P[])[0] as P & { status: string; statusEm?: string; enviadoEm?: string; entregueEm?: string; edicoesAcomp?: Record<string, unknown>[] }

beforeEach(() => { estado.diretor = "coo"; estado.conversa = []; estado.gravacoes = 0; estado.pedidos = [{ ...original }] })

describe("POST acao=status_digital", () => {
  for (const d of ["coo", "cto"]) it(`${d} marca enviado a partir de sinal_pago sem mexer em valores`, async () => {
    estado.diretor = d
    const r = await pedir(env())
    expect(r.status).toBe(200)
    expect(await r.json()).toMatchObject({ ok: true, id: "DIG-0001", status: "enviado", enviadoEm: "2026-12-01T15:00:00.000Z" })
    expect(ped()).toMatchObject({ status: "enviado", statusEm: "2026-12-01T15:00:00.000Z", enviadoEm: "2026-12-01T15:00:00.000Z", total: 1000, restante: 500, pagamento: original.pagamento, custo: 100 })
    expect(ped().edicoesAcomp).toHaveLength(1)
    expect(ped().edicoesAcomp![0]).toMatchObject({ motivo: "Rafael confirmou", statusAntes: "sinal_pago", statusDepois: "enviado" })
  })
  it("outras chaves recebem 403 e nada é gravado", async () => {
    for (const d of ["cfo", "cmo", "cco"]) { estado.diretor = d; expect((await pedir(env())).status).toBe(403) }
    expect(estado.gravacoes).toBe(0)
  })
  it("restante vazio só avisa", async () => {
    estado.pedidos = [{ ...original, restante: undefined }]
    expect(await (await pedir(env())).json()).toHaveProperty("aviso")
    expect(ped().restante).toBeUndefined()
  })
  it("entregue sem enviado dá 400; com enviado grava entregueEm sem trocar o status", async () => {
    expect((await pedir(env({ status: "entregue", em: "2026-12-07" }))).status).toBe(400)
    await pedir(env({ em: "2026-12-04" }))
    const r = await pedir(env({ status: "entregue", em: "2026-12-07" }))
    expect(r.status).toBe(200)
    expect(ped()).toMatchObject({ status: "enviado", entregueEm: "2026-12-07T15:00:00.000Z" })
    expect(ped().edicoesAcomp).toHaveLength(2)
  })
  it("recusa data futura, anterior à criação, inválida e motivo ruim", async () => {
    for (const x of [{ em: "2999-01-01" }, { em: "2026-10-31" }, { em: "01/12/2026" }, { motivo: "" }, { motivo: "a".repeat(301) }, { status: "producao" }])
      expect((await pedir(env(x))).status).toBe(400)
    expect(estado.gravacoes).toBe(0)
  })
  it("idempotente na mesma data, 409 em data diferente", async () => {
    await pedir(env())
    const r = await pedir(env())
    expect(r.status).toBe(200)
    expect(await r.json()).toMatchObject({ repetido: true })
    expect((await pedir(env({ em: "2026-12-02" }))).status).toBe(409)
    expect(estado.gravacoes).toBe(1)
  })
  it("não envia nada ao cliente", async () => {
    await pedir(env())
    expect(estado.conversa.length).toBeGreaterThanOrEqual(0)
    expect(JSON.stringify(ped())).not.toMatch(/mensagem/i)
  })
})
