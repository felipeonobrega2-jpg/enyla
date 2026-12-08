// Porta externa, acao corrigir_parceria e ?o=correcoes_parceria: só a chave do CFO; corrige valores, cancela sem apagar e
// corrige comissão, sempre com auditoria (antes, depois, quem, quando, motivo). Dados fictícios.
import { describe, it, expect, vi, beforeEach } from "vitest"

type Linha = Record<string, unknown>
const estado = vi.hoisted(() => ({
  diretor: "cfo" as string | null, negocios: [] as Linha[], cfg: {} as Record<string, unknown>,
  updates: [] as Linha[], deletes: 0, inserts: 0, falharConfig: false, conversa: 0,
}))
vi.mock("@/app/lib/acessoExterno", () => ({
  LIMITE_POR_HORA: 120,
  conferirChave: vi.fn(async () => estado.diretor ? { ok: true, diretor: estado.diretor } : { ok: false, status: 401, erro: "Sem chave." }),
}))
vi.mock("@/app/lib/configAtomica", () => ({
  lerCampos: vi.fn(async (c: string[]) => Object.fromEntries(c.filter(k => estado.cfg[k] != null).map(k => [k, estado.cfg[k]]))),
  lerConfigLinha: vi.fn(async () => ({ data: { data: estado.cfg }, error: null })),
  mudarConfig: vi.fn(async (f: (d: Record<string, unknown>) => Record<string, unknown>) => {
    if (estado.falharConfig) throw new Error("conflito")
    Object.assign(estado.cfg, f(estado.cfg))
  }),
}))
vi.mock("@/app/lib/diretoriaServidor", () => ({ lerConversa: vi.fn(async () => []), gravarConversa: vi.fn(async () => { estado.conversa++ }), lerPlanos: vi.fn() }))
vi.mock("@/app/lib/conversaDiretor", () => ({ aquecerFoto: vi.fn(), executarFerramenta: vi.fn(), fotoRapida: vi.fn() }))
vi.mock("@/app/lib/supabase", () => {
  const consulta = (t: string) => {
    const filtros: [string, unknown][] = []
    let mudar: Linha | null = null
    const q: Record<string, unknown> = {}
    for (const m of ["select", "order", "limit", "neq", "in", "not"]) q[m] = () => q
    q.eq = (k: string, v: unknown) => { filtros.push([k, v]); return q }
    q.update = (o: Linha) => { mudar = o; return q }
    q.delete = () => { estado.deletes++; return q }
    q.insert = q.upsert = () => { estado.inserts++; return q }
    const linhas = () => (t === "NegocioParceiro" ? estado.negocios : []).filter(l => filtros.every(([k, v]) => String(l[k]) === String(v)))
    q.maybeSingle = async () => ({ data: linhas()[0] ?? null, error: null })
    q.then = (ok: (v: unknown) => unknown) => {
      const ls = linhas()
      if (mudar) { estado.updates.push(mudar); for (const l of ls) Object.assign(l, mudar) }
      return ok({ data: ls.map(l => ({ id: l.id })), error: null })
    }
    return q
  }
  return { supabase: { from: (t: string) => consulta(t) } }
})

import { GET, POST } from "@/app/api/externo/route"
import { calcularMudanca } from "@/app/lib/parceriaExterna"
import { NextRequest } from "next/server"

const enviar = (corpo: unknown) => POST(new NextRequest("http://x/api/externo", { method: "POST", headers: { authorization: "Bearer k" }, body: JSON.stringify(corpo) }))
const ler = (q = "") => GET(new NextRequest(`http://x/api/externo?${q}`, { headers: { authorization: "Bearer k" } }))

beforeEach(() => {
  estado.diretor = "cfo"; estado.cfg = {}; estado.updates = []; estado.deletes = 0; estado.inserts = 0; estado.falharConfig = false; estado.conversa = 0
  estado.negocios = [
    { id: "9000000000001", tipo: "ganho", status: "pago", valorVenda: "10000", valorCusto: "8000", comissaoPerc: "25", comissaoValor: "2000", obs: null },
    { id: "9000000000002", tipo: "ganho", status: "pendente", valorVenda: "5000", valorCusto: "4500", comissaoPerc: "11.1", comissaoValor: "500", obs: "nota" },
    { id: "9000000000003", tipo: "comissao", status: "pago", valorVenda: "4000", valorCusto: null, comissaoPerc: "3", comissaoValor: "120", obs: null },
  ]
})

describe("corrigir_parceria", () => {
  it("só a chave do CFO: as outras recebem 403 e nada muda", async () => {
    for (const d of ["cto", "coo", "cco", "cmo"]) {
      estado.diretor = d
      const r = await enviar({ acao: "corrigir_parceria", operacao: "cancelar", id: "9000000000002", motivo: "teste de acesso" })
      expect(r.status).toBe(403)
      expect((await ler("o=correcoes_parceria")).status).toBe(403)
    }
    expect(estado.updates).toHaveLength(0)
    expect(estado.negocios[1].status).toBe("pendente")
  })

  it("valores: grava venda, custo e margem de um ganho e audita antes e depois", async () => {
    const r = await enviar({ acao: "corrigir_parceria", operacao: "valores", id: "9000000000001", valorVenda: 12000, valorCusto: 9000, margem: 3000, motivo: "valores conferidos na nota" })
    expect(r.status).toBe(200)
    const j = await r.json()
    expect(j.correcao).toMatchObject({ por: "cfo", operacao: "valores", negocioId: "9000000000001", motivo: "valores conferidos na nota",
      antes: { valorVenda: 10000, valorCusto: 8000, comissaoValor: 2000, comissaoPerc: 25 },
      depois: { valorVenda: 12000, valorCusto: 9000, comissaoValor: 3000, comissaoPerc: 33.3 } })
    expect(typeof j.correcao.em).toBe("string")
    expect(estado.negocios[0]).toMatchObject({ valorVenda: 12000, valorCusto: 9000, comissaoValor: 3000, status: "pago" })
    expect(String(estado.negocios[0].obs)).toContain("corrigido (valores) pela chave cfo")
    expect((estado.cfg.correcoesParcerias as unknown[])).toHaveLength(1)
    expect(estado.conversa).toBe(1)
  })

  it("valores: margem que não bate com venda - custo dá 400 e nada muda", async () => {
    const r = await enviar({ acao: "corrigir_parceria", operacao: "valores", id: "9000000000001", valorVenda: 12000, valorCusto: 9000, margem: 2500, motivo: "valores conferidos" })
    expect(r.status).toBe(400)
    expect(estado.updates).toHaveLength(0)
  })

  it("cancelar: marca cancelado, não apaga, não mexe em valores; segunda vez dá 409", async () => {
    const r = await enviar({ acao: "corrigir_parceria", operacao: "cancelar", id: "9000000000002", motivo: "ganho lançado em dobro" })
    expect(r.status).toBe(200)
    expect(estado.negocios[1]).toMatchObject({ status: "cancelado", comissaoValor: "500" })
    expect(String(estado.negocios[1].obs)).toMatch(/^nota \[corrigido \(cancelar\)/)
    expect(estado.negocios).toHaveLength(3)
    expect(estado.deletes).toBe(0)
    expect((await enviar({ acao: "corrigir_parceria", operacao: "cancelar", id: "9000000000002", motivo: "ganho lançado em dobro" })).status).toBe(409)
  })

  it("comissao: corrige o valor e recalcula o percentual sobre a venda", async () => {
    const r = await enviar({ acao: "corrigir_parceria", operacao: "comissao", id: "9000000000003", comissaoValor: 110.4, valorAtual: 120, motivo: "valor do Pix recebido" })
    expect(r.status).toBe(200)
    const j = await r.json()
    expect(j.correcao.antes).toEqual({ comissaoValor: 120, comissaoPerc: 3 })
    expect(j.correcao.depois).toEqual({ comissaoValor: 110.4, comissaoPerc: 2.8 })
    expect(estado.negocios[2]).toMatchObject({ comissaoValor: 110.4, status: "pago" })
  })

  it("valorAtual diferente do registro: 409 e nada é gravado", async () => {
    const r = await enviar({ acao: "corrigir_parceria", operacao: "comissao", id: "9000000000003", comissaoValor: 110.4, valorAtual: 999, motivo: "valor do Pix recebido" })
    expect(r.status).toBe(409)
    expect(estado.updates).toHaveLength(0)
  })

  it("tipo errado, id inexistente, motivo curto e operação inválida", async () => {
    expect((await enviar({ acao: "corrigir_parceria", operacao: "comissao", id: "9000000000001", comissaoValor: 10, motivo: "motivo ok" })).status).toBe(400)
    expect((await enviar({ acao: "corrigir_parceria", operacao: "valores", id: "9000000000003", valorVenda: 10, motivo: "motivo ok" })).status).toBe(400)
    expect((await enviar({ acao: "corrigir_parceria", operacao: "cancelar", id: "nao-existe", motivo: "motivo ok" })).status).toBe(404)
    expect((await enviar({ acao: "corrigir_parceria", operacao: "cancelar", id: "9000000000002", motivo: "x" })).status).toBe(400)
    expect((await enviar({ acao: "corrigir_parceria", operacao: "cancelar", id: "9000000000002" })).status).toBe(400)
    expect((await enviar({ acao: "corrigir_parceria", operacao: "apagar", id: "9000000000002", motivo: "motivo ok" })).status).toBe(400)
    expect(estado.updates).toHaveLength(0)
    expect(estado.deletes).toBe(0)
  })

  it("se a auditoria falha, a correção é desfeita", async () => {
    estado.falharConfig = true
    const r = await enviar({ acao: "corrigir_parceria", operacao: "comissao", id: "9000000000003", comissaoValor: 110.4, motivo: "valor do Pix recebido" })
    expect(r.status).toBe(502)
    expect(Number(estado.negocios[2].comissaoValor)).toBe(120)
    expect(Number(estado.negocios[2].comissaoPerc)).toBe(3)
    expect(estado.negocios[2].obs).toBeNull()
  })

  it("não escreve valores nem motivo no log", async () => {
    const espioes = [vi.spyOn(console, "log"), vi.spyOn(console, "error"), vi.spyOn(console, "warn"), vi.spyOn(console, "info")]
    await enviar({ acao: "corrigir_parceria", operacao: "valores", id: "9000000000001", valorVenda: 12000, valorCusto: 9000, motivo: "motivo secreto xyz" })
    for (const s of espioes) { for (const c of s.mock.calls) expect(JSON.stringify(c)).not.toMatch(/motivo secreto|12000/); s.mockRestore() }
  })
})

describe("?o=correcoes_parceria e ajuda", () => {
  it("lista a auditoria, mais nova primeiro, com filtro por negócio", async () => {
    await enviar({ acao: "corrigir_parceria", operacao: "cancelar", id: "9000000000002", motivo: "ganho lançado em dobro" })
    await enviar({ acao: "corrigir_parceria", operacao: "comissao", id: "9000000000003", comissaoValor: 110.4, motivo: "valor do Pix recebido" })
    const todas = await (await ler("o=correcoes_parceria")).json()
    expect(todas.total).toBe(2)
    expect(todas.correcoes[0].negocioId).toBe("9000000000003")
    const uma = await (await ler("o=correcoes_parceria&id=9000000000002")).json()
    expect(uma.correcoes.map((c: { operacao: string }) => c.operacao)).toEqual(["cancelar"])
    expect((await ler("o=correcoes_parceria&limite=0")).status).toBe(400)
  })

  it("a ajuda do GET sem parâmetro documenta a ação para o CFO e avisa as outras chaves", async () => {
    const cfo = JSON.stringify(await (await ler()).json())
    expect(cfo).toContain("corrigir_parceria")
    expect(cfo).toContain("corrigir_parceria', operacao:'cancelar', id, motivo")
    estado.diretor = "cto"
    const cto = JSON.stringify(await (await ler()).json())
    expect(cto).toContain("SÓ A CHAVE DO CFO (as outras recebem 403): corrige valores")
    expect(cto).not.toContain("corrigir_parceria', operacao:'cancelar', id, motivo")
  })
})

describe("calcularMudanca", () => {
  const ganho = { id: "1", tipo: "ganho", status: "pago", valorVenda: 100, valorCusto: 80, comissaoPerc: 25, comissaoValor: 20, obs: null }
  it("só custo: mantém a venda e recalcula margem", () => {
    expect(calcularMudanca("valores", ganho, { valorCusto: 90 })).toEqual({ ok: true, mudar: { valorVenda: 100, valorCusto: 90, comissaoValor: 10, comissaoPerc: 11.1 } })
  })
  it("negócio cancelado não tem valores corrigidos", () => {
    expect(calcularMudanca("valores", { ...ganho, status: "cancelado" }, { valorCusto: 90 })).toMatchObject({ ok: false, status: 409 })
  })
})
