// Porta externa, escrita financeira do CFO (lancamento sem editar, conciliacao e categoria) e edição de lançamento do CFO e do CTO. Sem DELETE físico.
import { describe, it, expect, vi, beforeEach } from "vitest"

const estado = vi.hoisted(() => ({
  cfg: {} as Record<string, unknown>, diretor: "cfo" as string | null, conversa: [] as unknown[],
  ops: [] as { t: string; op: string; v?: unknown }[], linhas: {} as Record<string, Record<string, unknown>[]>,
}))
vi.mock("@/app/lib/configAtomica", () => ({
  lerCampos: vi.fn(async (c: string[]) => Object.fromEntries(c.filter(k => estado.cfg[k] !== undefined).map(k => [k, structuredClone(estado.cfg[k])]))),
  mudarConfig: vi.fn(async (f: (d: Record<string, unknown>) => Record<string, unknown> | null) => {
    const m = f(structuredClone(estado.cfg)); if (m) estado.cfg = { ...estado.cfg, ...m }; return estado.cfg
  }),
}))
vi.mock("@/app/lib/acessoExterno", () => ({
  LIMITE_POR_HORA: 120,
  conferirChave: vi.fn(async () => estado.diretor ? { ok: true, diretor: estado.diretor } : { ok: false, status: 401, erro: "Sem chave." }),
}))
vi.mock("@/app/lib/diretoriaServidor", () => ({
  lerConversa: vi.fn(async () => estado.conversa), gravarConversa: vi.fn(async (_d: string, m: unknown[]) => { estado.conversa = m }), lerPlanos: vi.fn(),
}))
vi.mock("@/app/lib/conversaDiretor", () => ({ aquecerFoto: vi.fn(), executarFerramenta: vi.fn(), fotoRapida: vi.fn() }))
const aplicarMock = vi.hoisted(() => vi.fn())
vi.mock("@/app/lib/bancoServidor", () => ({ aplicar: aplicarMock }))
vi.mock("@/app/lib/supabase", () => ({
  supabase: {
    from: (t: string) => {
      let op = "select"; let v: unknown; let id: unknown; let cont: { c: string; x: unknown[] } | null = null
      const q: Record<string, unknown> = {}
      q.select = () => q
      q.eq = (_c: string, x: unknown) => { id = x; return q }
      q.contains = (c: string, x: unknown[]) => { cont = { c, x }; return q }
      q.insert = (x: unknown) => { op = "insert"; v = x; return q }
      q.update = (x: unknown) => { op = "update"; v = x; return q }
      q.delete = () => { op = "delete"; return q }
      q.maybeSingle = async () => { if (op !== "select") estado.ops.push({ t, op, v }); return { data: (estado.linhas[t] ?? []).find(l => l.id === id) ?? null, error: null } }
      q.then = (ok: (r: unknown) => unknown) => {
        if (op === "select" && cont) { const k = cont; return ok({ data: (estado.linhas[t] ?? []).filter(l => k.x.every(e => ((l[k.c] as unknown[]) ?? []).includes(e))), error: null }) }
        estado.ops.push({ t, op, v }); return ok({ data: null, error: null }) }
      return q
    },
  },
}))

import { POST, GET } from "@/app/api/externo/route"
import { NextRequest } from "next/server"

const pedir = (corpo: unknown) => POST(new NextRequest("http://x/api/externo", { method: "POST", headers: { authorization: "Bearer k" }, body: JSON.stringify(corpo) }))
const semDelete = () => expect(estado.ops.filter(o => o.op === "delete")).toEqual([])
const lanc = { acao: "lancamento", operacao: "criar", tipo: "despesa", descricao: "Aluguel", valor: 1500, dataVencimento: "2026-12-05" }

beforeEach(() => {
  estado.diretor = "cfo"; estado.conversa = []; estado.ops = []; aplicarMock.mockReset()
  estado.cfg = { categoriasDespesa: [{ id: "luz", nome: "Luz" }], categoriasReceita: [] }
  estado.linhas = {
    LancamentoFinanceiro: [{ id: "L1", descricao: "Aluguel", obs: "antigo", status: "pendente", tipo: "despesa", valor: 10, categoria: "outros" }, { id: "L2", descricao: "Criado", obs: null }],
    banco_transacoes: [{ id: "T1", estado: "criada", contraparte_doc: "123", bruto: { x: 1 }, historico: [{ em: "x", acao: "criada", detalhe: JSON.stringify({ criados: ["L2"] }) }] }],
  }
})

describe("escrita financeira do CFO", () => {
  for (const acao of ["lancamento", "conciliacao", "categoria"]) {
    it(`${acao}: 403 para outras chaves e 401 sem chave`, async () => {
      for (const d of ["coo", "cco", "cmo", "cto"]) { estado.diretor = d; expect((await pedir({ acao, operacao: "criar" })).status).toBe(403) }
      estado.diretor = null
      expect((await pedir({ acao, operacao: "criar" })).status).toBe(401)
      expect(estado.ops).toEqual([]); expect(aplicarMock).not.toHaveBeenCalled()
    })
  }

  it("lancamento criar: grava, marca autor e conversa", async () => {
    const r = await pedir({ ...lanc, status: "pago", dataPagamento: "2026-12-05" })
    const j = await r.json()
    expect(r.status).toBe(200); expect(j.lancamento).toMatchObject({ alteradoPor: "cfo", status: "pago", valor: 1500 }); expect(j.lancamento.alteradoEm).toBeTruthy()
    expect(estado.ops.map(o => o.op)).toEqual(["insert"]); expect(estado.conversa).toHaveLength(1); semDelete()
  })
  it("lancamento 400 de validação", async () => {
    const casos: Record<string, unknown>[] = [
      { operacao: "criar", tipo: "despesa", descricao: "a", valor: 1 }, { ...lanc, valor: 0 }, { ...lanc, valor: "1" }, { ...lanc, tipo: "x" },
      { ...lanc, descricao: " " }, { ...lanc, dataVencimento: "05/12/2026" }, { ...lanc, status: "paga" }, { ...lanc, formaPagamento: "cheque" },
      { operacao: "desativar" }, { operacao: "estornar" }, { operacao: "apagar", id: "L1" },
    ]
    for (const c of casos) { const r = await pedir({ acao: "lancamento", ...(c.operacao ? {} : {}), ...c }); expect(r.status, JSON.stringify(c)).toBe(400) }
    expect(estado.ops).toEqual([])
  })
  it("lancamento editar: 400 de validação (chave do CTO)", async () => {
    estado.diretor = "cto"
    for (const c of [{ valor: 5 }, { id: "L1" }, { id: "L1", categoria: "Nome Livre" }, { id: "L1", categoria: "inexistente" }, { id: "L1", valor: 0 }]) {
      const r = await pedir({ acao: "lancamento", operacao: "editar", ...c }); expect(r.status, JSON.stringify(c)).toBe(400)
    }
    estado.cfg = { ...estado.cfg, categoriasDespesa: [{ id: "luz", nome: "Luz" }, { id: "gas", nome: "Gás", ativa: false }] }
    expect((await pedir({ acao: "lancamento", operacao: "editar", id: "L1", categoria: "gas" })).status).toBe(400)
    expect(estado.ops).toEqual([]); expect(estado.cfg.edicoesLancamento).toBeUndefined()
  })
  it("lancamento editar: só o CTO edita, preserva obs, grava registro campo a campo e não apaga", async () => {
    estado.diretor = "cto"
    const r = await pedir({ acao: "lancamento", operacao: "editar", id: "L1", valor: 99, status: "pago", dataPagamento: "2026-12-06", categoria: "impressao" })
    const j = await r.json()
    expect(r.status).toBe(200)
    const u = estado.ops.find(o => o.op === "update")!.v as Record<string, string>
    expect(u.valor).toBe(99); expect(u.categoria).toBe("impressao"); expect(u.obs).toContain("antigo"); expect(u.obs).toContain("cto"); semDelete()
    expect(j.lancamento).toMatchObject({ alteradoPor: "cto", categoria: "impressao" })
    const porCampo = Object.fromEntries((j.registro as { campo: string; em: string; emIso: string }[]).map(x => [x.campo, x]))
    expect(Object.keys(porCampo).sort()).toEqual(["categoria", "dataPagamento", "status", "valor"])
    expect(porCampo.status).toMatchObject({ autor: "cto", lancamentoId: "L1", antes: "pendente", depois: "pago" })
    expect(porCampo.categoria).toMatchObject({ antes: "outros", depois: "impressao" })
    expect(porCampo.valor).toMatchObject({ antes: 10, depois: 99 }); expect(porCampo.valor.em).toBeTruthy(); expect(porCampo.valor.emIso).toBeTruthy()
    expect(estado.cfg.edicoesLancamento).toHaveLength(4)
    estado.ops = []
    expect((await pedir({ acao: "lancamento", operacao: "editar", id: "L1", categoria: "luz" })).status).toBe(200)
    expect((await pedir({ acao: "lancamento", operacao: "editar", id: "nada", valor: 5 })).status).toBe(404)
  })
  it("editar: o CFO edita e o registro sai com autor cfo", async () => {
    estado.diretor = "cfo"
    const r = await pedir({ acao: "lancamento", operacao: "editar", id: "L1", valor: 77 })
    expect(r.status).toBe(200)
    expect((estado.cfg.edicoesLancamento as { autor: string }[]).map(e => e.autor)).toEqual(["cfo"])
  })
  it("editar: CMO, CCO e COO levam 403 sem escrita; sem chave 401", async () => {
    for (const d of ["cmo", "cco", "coo"]) { estado.diretor = d; expect((await pedir({ acao: "lancamento", operacao: "editar", id: "L1", valor: 5 })).status, d).toBe(403) }
    estado.diretor = null
    expect((await pedir({ acao: "lancamento", operacao: "editar", id: "L1", valor: 5 })).status).toBe(401)
    expect(estado.ops).toEqual([]); expect(estado.cfg.edicoesLancamento).toBeUndefined()
  })
  it("criar, desativar e estornar seguem só no CFO: o CTO leva 403", async () => {
    estado.diretor = "cto"
    for (const operacao of ["criar", "desativar", "estornar"]) expect((await pedir({ ...lanc, operacao, id: "L1" })).status, operacao).toBe(403)
    expect(estado.ops).toEqual([])
    estado.diretor = "cfo"
    expect((await pedir({ ...lanc })).status).toBe(200)
    for (const operacao of ["desativar", "estornar"]) expect((await pedir({ acao: "lancamento", operacao, id: "L1" })).status).toBe(200)
  })
  it("a leitura do CFO devolve o registro das edições; outra chave leva 403", async () => {
    estado.diretor = "cto"
    await pedir({ acao: "lancamento", operacao: "editar", id: "L1", valor: 99, categoria: "frete" })
    const ler = (q = "o=financeiro&parte=edicoes") => GET(new NextRequest(`http://x/api/externo?${q}`, { headers: { authorization: "Bearer k" } }))
    for (const d of ["cto", "cmo", "cco", "coo"]) { estado.diretor = d; expect((await ler()).status, d).toBe(403) }
    estado.diretor = "cfo"
    await pedir({ acao: "lancamento", operacao: "editar", id: "L1", obs: "do cfo" })
    const j = await (await ler()).json()
    expect(j.total).toBe(3); expect(j.edicoes.map((e: { campo: string }) => e.campo).sort()).toEqual(["categoria", "obs", "valor"])
    expect(new Set(j.edicoes.map((e: { autor: string }) => e.autor))).toEqual(new Set(["cto", "cfo"]))
    expect(j.edicoes[0]).toMatchObject({ autor: "cfo", lancamentoId: "L1" }); expect(j.edicoes[0].em).toBeTruthy()
    expect((await (await ler("o=financeiro&parte=edicoes&lancamentoId=outro")).json()).total).toBe(0)
  })
  it("desativar e estornar só atualizam (estornadoEm/estornadoPor), nunca deletam", async () => {
    for (const operacao of ["desativar", "estornar"]) {
      estado.ops = []
      const r = await pedir({ acao: "lancamento", operacao, id: "L1" })
      expect(r.status).toBe(200)
      expect(estado.ops.some(o => o.op === "update" && (o.v as Record<string, unknown>).estornadoPor === "cfo")).toBe(true); semDelete()
    }
    expect((await pedir({ acao: "lancamento", operacao: "estornar", id: "nada" })).status).toBe(404)
  })

  it("conciliacao: repassa a decisão a aplicar() e tira contraparte_doc e bruto", async () => {
    aplicarMock.mockResolvedValue({ ok: true, tx: { id: "T1", contraparte_doc: "123", bruto: {}, contraparte_nome: "Fulano" }, atualizados: [{ id: "L1", campos: {} }] })
    const r = await pedir({ acao: "conciliacao", operacao: "vincular", txId: "T1", lancamentoId: "L1", automatico: true })
    const j = await r.json()
    expect(r.status).toBe(200); expect(aplicarMock).toHaveBeenCalledWith("T1", { acao: "vincular", lancamentoId: "L1" })
    expect(j.tx).toEqual({ id: "T1", contraparte_nome: "Fulano" }); expect(JSON.stringify(j)).not.toMatch(/contraparte_doc|bruto/)
    expect(estado.conversa).toHaveLength(1)
    for (const c of [{ operacao: "vincularVarios", lancamentoIds: ["L1", "L2"] }, { operacao: "atualizar", lancamentoId: "L1", campos: { status: "pago" } }, { operacao: "criar", lancamentos: [{ tipo: "despesa", descricao: "x", valor: 2, id: "tmp1" }] }, { operacao: "ignorar", sempre: true }])
      expect((await pedir({ acao: "conciliacao", txId: "T1", ...c })).status).toBe(200)
    expect(aplicarMock.mock.calls.every(([, d]) => d.acao !== "desfazer")).toBe(true)
    expect(aplicarMock.mock.calls[3][1].lancamentos[0].id).toBeUndefined()
  })
  it("conciliacao 400 e erro do aplicar vira 409", async () => {
    for (const c of [{ operacao: "vincular", txId: "T1" }, { operacao: "vincular", lancamentoId: "L1" }, { operacao: "vincularVarios", txId: "T1", lancamentoIds: [] }, { operacao: "atualizar", txId: "T1", lancamentoId: "L1", campos: {} }, { operacao: "criar", txId: "T1", lancamentos: [] }, { operacao: "x", txId: "T1" }])
      expect((await pedir({ acao: "conciliacao", ...c })).status, JSON.stringify(c)).toBe(400)
    aplicarMock.mockResolvedValue({ ok: false, erro: "Essa transação já foi resolvida." })
    expect((await pedir({ acao: "conciliacao", operacao: "ignorar", txId: "T1" })).status).toBe(409)
  })
  it("conciliacao desfazer é lógico: não chama aplicar, não deleta, estorna o criado e volta a pendente", async () => {
    const r = await pedir({ acao: "conciliacao", operacao: "desfazer", txId: "T1" })
    expect(r.status).toBe(200); expect(aplicarMock).not.toHaveBeenCalled(); semDelete()
    expect(estado.ops.some(o => o.t === "LancamentoFinanceiro" && o.op === "update")).toBe(true)
    expect(estado.ops.some(o => o.t === "banco_transacoes" && (o.v as Record<string, unknown>).estado === "pendente")).toBe(true)
    expect(JSON.stringify(await r.json())).not.toMatch(/contraparte_doc|bruto/)
  })

  describe("conciliacao desvincular", () => {
    const tx = (o: Record<string, unknown>) => ({ id: "T2", estado: "criada", lancamento_ids: ["L1", "L9"], contraparte_doc: "1", bruto: {}, historico: [{ em: "x", acao: "criada", detalhe: JSON.stringify({ criados: ["L1"] }) }], ...o })
    const desv = (c: Record<string, unknown> = {}) => pedir({ acao: "conciliacao", operacao: "desvincular", txId: "T2", lancamentoId: "L9", ...c })
    const grav = () => estado.ops.filter(o => o.t === "banco_transacoes" && o.op === "update").map(o => o.v as Record<string, unknown>)
    beforeEach(() => {
      vi.stubEnv("OPENI_API_KEY", ""); vi.stubEnv("ASAAS_API_KEY", ""); vi.stubEnv("PLUGGY_CLIENT_ID", ""); vi.stubEnv("PLUGGY_CLIENT_SECRET", "")
      estado.linhas.banco_transacoes.push(tx({}))
      estado.linhas.LancamentoFinanceiro.push({ id: "L9", estornadoEm: "2026-12-03T10:00:00Z" })
    })
    it("sobra vínculo: continua conciliada, grava historico e não toca em lançamento", async () => {
      const r = await desv(); const j = await r.json()
      expect(r.status).toBe(200)
      expect(j.vinculoRemovido).toMatchObject({ txId: "T2", lancamentoId: "L9", por: "cfo", estadoAntes: "criada", estadoDepois: "criada", lancamentoIdsAntes: ["L1", "L9"], lancamentoIdsDepois: ["L1"] })
      expect(j.lancamentos).toEqual({ desvinculado: "L9" }); expect(JSON.stringify(j)).not.toMatch(/contraparte_doc|bruto/)
      const g = grav(); expect(g).toHaveLength(1)
      expect(g[0]).toMatchObject({ estado: "criada", lancamento_ids: ["L1"] }); expect(g[0].atualizado_em).toBeTruthy()
      const h = (g[0].historico as { acao: string; detalhe: string }[]).at(-1)!
      expect(h.acao).toBe("desvinculado"); expect(JSON.parse(h.detalhe)).toEqual({ lancamentoId: "L9", por: "cfo", lancamentoIdsAntes: ["L1", "L9"], estadoAntes: "criada", estadoDepois: "criada" })
      expect(estado.ops.some(o => o.t === "LancamentoFinanceiro")).toBe(false); semDelete(); expect(aplicarMock).not.toHaveBeenCalled()
    })
    it("último vínculo: volta a pendente", async () => {
      estado.linhas.banco_transacoes = [tx({ estado: "vinculada", lancamento_ids: ["L9"] })]
      expect((await desv()).status).toBe(200)
      expect(grav()[0]).toMatchObject({ estado: "pendente", lancamento_ids: [] })
    })
    it("409: lançamento ativo, id fora, pendente, ignorada, lançamento inexistente; sem gravar", async () => {
      estado.linhas.LancamentoFinanceiro.push({ id: "L8", estornadoEm: null })
      estado.linhas.banco_transacoes.push(tx({ id: "T3", estado: "pendente", lancamento_ids: [] }), tx({ id: "T4", estado: "ignorada", lancamento_ids: [] }), tx({ id: "T5", lancamento_ids: ["L7"] }))
      for (const c of [{ lancamentoId: "L1" }, { lancamentoId: "L5" }, { txId: "T3" }, { txId: "T4" }, { txId: "T5", lancamentoId: "L7" }]) expect((await desv(c)).status, JSON.stringify(c)).toBe(409)
      estado.linhas.banco_transacoes.push(tx({ id: "T6", lancamento_ids: ["L8"] }))
      const r = await desv({ txId: "T6", lancamentoId: "L8" })
      expect(r.status).toBe(409); expect((await r.json()).erro).toContain("Use estornar antes")
      expect(grav()).toEqual([])
    })
    it("idempotência: repetir depois de remover cai em 409", async () => {
      const t = estado.linhas.banco_transacoes.find(x => x.id === "T2")!
      expect((await desv()).status).toBe(200); t.lancamento_ids = ["L1"]
      expect((await desv()).status).toBe(409); expect(grav()).toHaveLength(1)
    })
    it("404, 400 e 403", async () => {
      expect((await desv({ txId: "nada" })).status).toBe(404)
      expect((await desv({ txId: "" })).status).toBe(400); expect((await desv({ lancamentoId: " " })).status).toBe(400)
      estado.diretor = "coo"; expect((await desv()).status).toBe(403)
    })
    it("desfazer depois de desvincular ainda acha o registro de criação", async () => {
      expect((await desv()).status).toBe(200)
      const novo = grav()[0]; Object.assign(estado.linhas.banco_transacoes.find(x => x.id === "T2")!, novo); estado.ops = []
      const r = await pedir({ acao: "conciliacao", operacao: "desfazer", txId: "T2" })
      expect(r.status).toBe(200); expect((await r.json()).lancamentos).toEqual({ estornados: ["L1"] })
      semDelete()
    })
  })

  describe("conciliacao dividir", () => {
    const div = (c: Record<string, unknown> = {}) => pedir({ acao: "conciliacao", operacao: "dividir", lancamentoId: "R1", partes: [{ valor: 60, loteNumero: "10" }, { valor: 40.005, loteNumero: "11", descricao: "Parte B" }], ...c })
    const gravTx = () => estado.ops.filter(o => o.t === "banco_transacoes" && o.op === "update").map(o => o.v as Record<string, unknown>)
    const inserts = () => estado.ops.filter(o => o.t === "LancamentoFinanceiro" && o.op === "insert").flatMap(o => o.v as Record<string, unknown>[])
    beforeEach(() => {
      estado.linhas.LancamentoFinanceiro.push({ id: "R1", tipo: "receita", status: "pago", valor: 100, descricao: "Pix Maurício", dataVencimento: "2026-12-02", dataPagamento: "2026-12-03", contaId: "c1", formaPagamento: "pix", obs: "x" })
      estado.linhas.banco_transacoes.push({ id: "TX1", estado: "vinculada", lancamento_ids: ["A", "R1"], contraparte_doc: "1", bruto: {}, historico: [] }, { id: "TX2", estado: "pendente", lancamento_ids: ["Z"] })
    })
    it("troca o original pelas partes, herda campos, estorna o original e registra", async () => {
      const r = await div(); const j = await r.json()
      expect(r.status).toBe(200); semDelete(); expect(aplicarMock).not.toHaveBeenCalled()
      const ins = inserts(); expect(ins).toHaveLength(2)
      expect(ins[0]).toMatchObject({ tipo: "receita", status: "pago", dataVencimento: "2026-12-02", dataPagamento: "2026-12-03", contaId: "c1", formaPagamento: "pix", valor: 60, loteNumero: "10", descricao: "Pix Maurício" })
      expect(ins[1]).toMatchObject({ valor: 40.005, descricao: "Parte B" })
      const g = gravTx(); expect(g).toHaveLength(1)
      expect(g[0].lancamento_ids).toEqual(["A", ins[0].id, ins[1].id]); expect(g[0]).not.toHaveProperty("estado")
      const h = (g[0].historico as { acao: string; detalhe: string }[]).at(-1)!
      expect(h.acao).toBe("dividido"); expect(JSON.parse(h.detalhe)).toMatchObject({ original: "R1", por: "cfo", valorOriginal: 100 })
      const est = estado.ops.find(o => o.t === "LancamentoFinanceiro" && o.op === "update")!.v as Record<string, unknown>
      expect(est.estornadoEm).toBeTruthy(); expect(String(est.obs)).toContain("dividido em 2 partes")
      expect((estado.cfg.edicoesLancamento as { campo: string; lancamentoId: string; autor: string }[])[0]).toMatchObject({ campo: "dividido", lancamentoId: "R1", autor: "cfo" })
      expect(JSON.stringify(j)).not.toMatch(/contraparte_doc|bruto/); expect(j.lancamentos.estornado).toBe("R1")
    })
    it("sem vínculo com Pix divide do mesmo jeito", async () => {
      estado.linhas.banco_transacoes = []
      expect((await div()).status).toBe(200); expect(inserts()).toHaveLength(2); expect(gravTx()).toEqual([])
    })
    it("soma diferente: 400 e nada gravado", async () => {
      const r = await div({ partes: [{ valor: 60 }, { valor: 39.98 }] })
      expect(r.status).toBe(400); expect(estado.ops).toEqual([]); expect(estado.cfg.edicoesLancamento).toBeUndefined()
    })
    it("400 (poucas partes, valor, categoria inválida) e 404/409 sem gravar", async () => {
      for (const c of [{ partes: [{ valor: 100 }] }, { partes: [{ valor: 50 }, { valor: "50" }] }, { partes: [{ valor: 50, categoria: "inventada" }, { valor: 50 }] }, { lancamentoId: "" }]) expect((await div(c)).status, JSON.stringify(c)).toBe(400)
      expect((await div({ lancamentoId: "nada" })).status).toBe(404)
      estado.linhas.LancamentoFinanceiro.push({ id: "R2", valor: 100, estornadoEm: "2026-12-01T00:00:00Z" })
      expect((await div({ lancamentoId: "R2" })).status).toBe(409)
      expect(estado.ops).toEqual([])
    })
    it("categoria válida passa", async () => {
      estado.cfg.categoriasReceita = [{ id: "vendas", nome: "Vendas" }]
      expect((await div({ partes: [{ valor: 50, categoria: "vendas" }, { valor: 50 }] })).status).toBe(200)
    })
    it("CFO e CTO podem; as demais chaves recebem 403", async () => {
      estado.diretor = "cto"; expect((await div()).status).toBe(200)
      for (const d of ["coo", "cco", "cmo"]) { estado.ops = []; estado.diretor = d; expect((await div()).status, d).toBe(403); expect(estado.ops).toEqual([]) }
    })
    it("ajuda documenta dividir para CFO e CTO", async () => {
      for (const d of ["cfo", "cto"]) {
        estado.diretor = d
        const s = JSON.stringify((await (await GET(new NextRequest("http://x/api/externo", { headers: { authorization: "Bearer k" } }))).json()).escrita)
        expect(s, d).toContain("operacao:'dividir'")
      }
    })
  })

  it("categoria: criar, editar e desativar mantêm o item na lista", async () => {
    let r = await pedir({ acao: "categoria", operacao: "criar", tipo: "despesa", nome: "Água", subcategorias: ["Conta"] })
    expect(r.status).toBe(200); expect((await r.json()).categoria).toMatchObject({ id: "agua", ativa: true, alteradoPor: "cfo" })
    r = await pedir({ acao: "categoria", operacao: "editar", tipo: "despesa", id: "luz", nome: "Energia" })
    expect(r.status).toBe(200)
    r = await pedir({ acao: "categoria", operacao: "desativar", tipo: "despesa", id: "luz" })
    expect(r.status).toBe(200)
    const l = estado.cfg.categoriasDespesa as { id: string; nome: string; ativa?: boolean }[]
    expect(l).toHaveLength(2); expect(l.find(c => c.id === "luz")).toMatchObject({ nome: "Energia", ativa: false })
    expect((await pedir({ acao: "categoria", operacao: "desativar", tipo: "despesa", id: "luz" })).status).toBe(200)
    expect(estado.cfg.categoriasDespesa).toHaveLength(2)
  })
  it("categoria 400 e 404", async () => {
    for (const c of [{ operacao: "criar", tipo: "despesa" }, { operacao: "criar", nome: "a" }, { operacao: "editar", tipo: "despesa", nome: "a" }, { operacao: "desativar", tipo: "receita" }, { operacao: "editar", tipo: "despesa", id: "luz" }, { operacao: "criar", tipo: "despesa", nome: "a", subcategorias: [1] }])
      expect((await pedir({ acao: "categoria", ...c })).status, JSON.stringify(c)).toBe(400)
    expect((await pedir({ acao: "categoria", operacao: "desativar", tipo: "despesa", id: "nada" })).status).toBe(404)
  })

  it("o GET de ajuda documenta as ações só para o CFO", async () => {
    const ler = async () => JSON.stringify((await (await GET(new NextRequest("http://x/api/externo", { headers: { authorization: "Bearer k" } }))).json()).escrita)
    const s = await ler()
    for (const a of ["acao:'lancamento'", "acao:'conciliacao'", "acao:'categoria'"]) expect(s).toContain(a)
    expect(s).toContain("desvincular tira só o vínculo de um lançamento já estornado")
    expect(s).toContain("operacao:'editar'")   // CFO volta a ver editar
    estado.diretor = "cmo"
    expect(await ler()).not.toContain("acao:'conciliacao'")
    expect(await ler()).not.toContain("operacao:'editar'")
    estado.diretor = "cto"
    expect(await ler()).toContain("operacao:'editar'")
  })
})
