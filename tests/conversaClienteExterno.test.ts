import { describe, it, expect, vi, beforeEach } from "vitest"

// Tudo fictício: jids, nomes e pedidos inventados
type Linha = Record<string, unknown>
const est = vi.hoisted(() => ({
  tabelas: {} as Record<string, Linha[]>,
  metodos: [] as string[],
  cfg: {} as Record<string, unknown>,
  registros: {} as Record<string, { ids?: string[] }[]>,
  destino: null as { destino: string | null; jid: string | null } | null,
  logs: [] as string[],
}))

vi.mock("@/app/lib/supabase", () => {
  const builder = (tabela: string) => {
    let linhas = [...(est.tabelas[tabela] ?? [])]
    let limite = Infinity
    const b: Record<string, unknown> = {}
    const reg = (m: string) => est.metodos.push(m)
    Object.assign(b, {
      select: () => { reg("select"); return b },
      eq: (c: string, v: unknown) => { reg("eq"); linhas = linhas.filter(l => l[c] === v); return b },
      in: (c: string, vs: unknown[]) => { reg("in"); linhas = linhas.filter(l => vs.includes(l[c])); return b },
      not: (c: string, op: string, v: string) => { reg("not"); const vs = op === "in" ? v.replace(/[()]/g, "").split(",") : [v]; linhas = linhas.filter(l => !vs.includes(String(l[c]))); return b },
      gte: (c: string, v: string) => { reg("gte"); linhas = linhas.filter(l => new Date(l[c] as string) >= new Date(v)); return b },
      lte: (c: string, v: string) => { reg("lte"); linhas = linhas.filter(l => new Date(l[c] as string) <= new Date(v)); return b },
      order: (c: string, o: { ascending: boolean }) => { reg("order"); linhas.sort((a, z) => (o.ascending ? 1 : -1) * String(a[c]).localeCompare(String(z[c]))); return b },
      limit: (n: number) => { reg("limit"); limite = n; return b },
      insert: () => { reg("insert"); return b }, update: () => { reg("update"); return b },
      upsert: () => { reg("upsert"); return b }, delete: () => { reg("delete"); return b },
      then: (ok: (r: { data: Linha[]; error: null }) => unknown) => ok({ data: linhas.slice(0, limite), error: null }),
    })
    return b
  }
  return { supabase: { from: (t: string) => builder(t) } }
})
vi.mock("@/app/lib/configAtomica", () => ({
  lerCampos: async (campos: string[]) => Object.fromEntries(campos.map(c => [c, est.cfg[c]])),
  mudarConfig: async () => { est.metodos.push("mudarConfig"); return {} },
}))
vi.mock("@/app/lib/registroAgente", () => ({ lerRegistros: async (_l: number, f: { jid: string }) => est.registros[f.jid] ?? [] }))
vi.mock("@/app/lib/enviarCliente", () => ({
  destinoDoCliente: async () => est.destino ?? { destino: null, jid: null },
  enviarAoCliente: async () => { est.metodos.push("enviarAoCliente"); return { ok: true } },
}))

import { lerConversaCliente, lerParametros, montarConversa, autorDe, variantesTelefone, AJUDA_CONVERSA_CLIENTE, LIMITE_MAXIMO } from "@/app/lib/conversaClienteExterno"

const J = "5511900000001@s.whatsapp.net"
const q = (o: Record<string, string>) => new URLSearchParams(o)

beforeEach(() => {
  est.metodos = []; est.logs = []; est.destino = null
  est.cfg = { agenteIds: ["AG2"], pedidosDigitais: [{ id: "DIG-0001", jid: J }, { id: "DIG-0002" }] }
  est.registros = { [J]: [{ ids: ["AG1"] }] }
  est.tabelas = {
    whatsapp_mensagens: [
      { id: "C1", jid: J, from_me: false, corpo: "Oi, quero 100 caixas", tipo: "text", ts: "2026-11-02T13:00:00Z" },
      { id: "AG1", jid: J, from_me: true, corpo: "Claro! Qual o tamanho?", tipo: "text", ts: "2026-11-02T13:01:00Z" },
      { id: "F1", jid: J, from_me: true, corpo: "Segue o Pix", tipo: "text", ts: "2026-11-03T15:00:00Z" },
      { id: "C2", jid: J, from_me: false, corpo: "comprovante.pdf", tipo: "document", ts: "2026-11-04T12:00:00Z" },
      { id: "C3", jid: J, from_me: false, corpo: null, tipo: "image", ts: "2026-11-05T12:00:00Z" },
      { id: "P1", jid: J, from_me: false, corpo: null, tipo: "protocolMessage", ts: "2026-11-05T12:01:00Z" },
      { id: "AG2", jid: J, from_me: true, corpo: "Recebido, obrigado!", tipo: "text", ts: "2026-11-05T13:00:00Z" },
      { id: "X1", jid: "5511900000009@s.whatsapp.net", from_me: false, corpo: "outra conversa", tipo: "text", ts: "2026-11-05T13:00:00Z" },
    ],
    KanbanCard: [{ id: "card1", numero: "ORC-2026-001", loteNumero: "ABC-001", nomeCliente: "Cliente Fictício" }],
    whatsapp_conversas: [{ jid: J, kanban_card_id: "card1" }],
  }
  vi.spyOn(console, "log").mockImplementation((...a) => { est.logs.push(a.join(" ")) })
  vi.spyOn(console, "info").mockImplementation((...a) => { est.logs.push(a.join(" ")) })
})

const SEM_ESCRITA = ["insert", "update", "upsert", "delete", "mudarConfig", "enviarAoCliente"]

describe("?o=conversa_cliente: acesso", () => {
  it("só CFO e CTO; as outras chaves recebem 403", async () => {
    for (const d of ["coo", "cco", "cmo"]) expect((await lerConversaCliente(d, q({ jid: J }))).status).toBe(403)
    for (const d of ["cfo", "cto"]) expect((await lerConversaCliente(d, q({ jid: J }))).status).toBe(200)
  })
  it("ajuda descreve o formato e as restrições", () => {
    expect(AJUDA_CONVERSA_CLIENTE).toMatch(/CFO E DO CTO/)
    expect(AJUDA_CONVERSA_CLIENTE).toMatch(/403/)
    expect(AJUDA_CONVERSA_CLIENTE).toMatch(/Só leitura/)
  })
})

describe("?o=conversa_cliente: parâmetros", () => {
  it("exige jid ou pedido, um só", () => {
    expect(lerParametros(q({})).ok).toBe(false)
    expect(lerParametros(q({ jid: J, pedido: "DIG-0001" })).ok).toBe(false)
  })
  it("jid só de conversa individual; números viram @s.whatsapp.net", () => {
    expect(lerParametros(q({ jid: "120363000000000000@g.us" })).ok).toBe(false)
    expect(lerParametros(q({ jid: "x; drop" })).ok).toBe(false)
    const r = lerParametros(q({ jid: "5511900000001" }))
    expect(r.ok && r.jid).toBe(J)
  })
  it("datas AAAA-MM-DD, de antes de ate, limite com teto", () => {
    expect(lerParametros(q({ jid: J, de: "02/11/2026" })).ok).toBe(false)
    expect(lerParametros(q({ jid: J, de: "2026-11-10", ate: "2026-11-01" })).ok).toBe(false)
    expect(lerParametros(q({ jid: J, limite: "0" })).ok).toBe(false)
    const r = lerParametros(q({ jid: J, limite: "99999" }))
    expect(r.ok && r.limite).toBe(LIMITE_MAXIMO)
    const p = lerParametros(q({ jid: J }))
    expect(p.ok && p.limite).toBe(200)
  })
  it("pedido com formato estranho: 400", async () => {
    expect((await lerConversaCliente("cfo", q({ pedido: "abc" }))).status).toBe(400)
  })
})

describe("?o=conversa_cliente: leitura", () => {
  it("mensagens em ordem, com direção, autor e anexos; sem as de outra conversa", async () => {
    const { status, corpo } = await lerConversaCliente("cfo", q({ jid: J }))
    expect(status).toBe(200)
    const ms = corpo.mensagens as { id: string; autor: string; direcao: string; anexo?: { id: string; tipo: string; nome: string | null } }[]
    expect(ms.map(m => m.id)).toEqual(["C1", "AG1", "F1", "C2", "C3", "AG2"])   // protocolMessage e X1 fora
    expect(ms.map(m => m.autor)).toEqual(["cliente", "agente", "felipe", "cliente", "cliente", "agente"])
    expect(ms[0].direcao).toBe("recebida")
    expect(ms[2].direcao).toBe("enviada")
    expect(ms[3].anexo).toEqual({ id: "C2", tipo: "document", nome: "comprovante.pdf" })
    expect((corpo.anexos as { id: string }[]).map(a => a.id)).toEqual(["C2", "C3"])
    expect(corpo.truncado).toBe(false)
  })
  it("período em horário de Brasília e limite (as mais recentes)", async () => {
    const r = await lerConversaCliente("cto", q({ jid: J, de: "2026-11-03", ate: "2026-11-04" }))
    expect((r.corpo.mensagens as { id: string }[]).map(m => m.id)).toEqual(["F1", "C2"])
    const l = await lerConversaCliente("cto", q({ jid: J, limite: "2" }))
    expect((l.corpo.mensagens as { id: string }[]).map(m => m.id)).toEqual(["C3", "AG2"])
    expect(l.corpo.truncado).toBe(true)
  })
  it("por pedido Digital, orçamento ou lote", async () => {
    for (const pedido of ["DIG-0001", "ORC-2026-001", "ABC-001", "abc-001"]) {
      const r = await lerConversaCliente("cfo", q({ pedido }))
      expect(r.status).toBe(200)
      expect(r.corpo.jids).toEqual([J])
    }
    expect((await lerConversaCliente("cfo", q({ pedido: "DIG-0002" }))).status).toBe(404)   // sem conversa
    expect((await lerConversaCliente("cfo", q({ pedido: "ZZZ-999" }))).status).toBe(404)
  })
  it("lote sem conversa ligada: acha pelo telefone do cadastro (com ou sem o 9)", async () => {
    est.tabelas.whatsapp_conversas = [{ jid: "551190000001@s.whatsapp.net" }]
    est.tabelas.whatsapp_mensagens.push({ id: "T1", jid: "551190000001@s.whatsapp.net", from_me: false, corpo: "oi", tipo: "text", ts: "2026-11-06T12:00:00Z" })
    est.destino = { destino: "11990000001", jid: null }
    const r = await lerConversaCliente("cfo", q({ pedido: "ABC-001" }))
    expect(r.corpo.jids).toEqual(["551190000001@s.whatsapp.net"])
    expect(variantesTelefone("11990000001")).toEqual(["5511990000001", "551190000001"])
  })
  it("não grava, não envia e não põe o texto em log", async () => {
    await lerConversaCliente("cfo", q({ jid: J }))
    await lerConversaCliente("cfo", q({ pedido: "ABC-001" }))
    expect(est.metodos.filter(m => SEM_ESCRITA.includes(m))).toEqual([])
    expect(est.logs.join("\n")).not.toMatch(/comprovante|Pix|caixas/)
  })
})

describe("autor", () => {
  it("automática do WhatsApp Business não conta como Felipe", () => {
    expect(autorDe({ id: "Z", from_me: true, corpo: "Estou fora do horário de atendimento", tipo: "text" }, new Set())).toBe("automatica")
    expect(montarConversa([], new Set(), 10)).toEqual({ total: 0, truncado: false, mensagens: [], anexos: [] })
  })
})
