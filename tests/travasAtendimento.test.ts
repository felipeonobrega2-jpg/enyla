// Travas compartilhadas do atendimento (WhatsApp e, depois, Instagram). Sem dado de cliente: tudo inventado.
import { describe, it, expect } from "vitest"
import { aplicarTravas, conferirAtendimento, contatoBloqueado, falaComoFelipe, type ContextoTravas } from "../app/lib/travasAtendimento"

const base: ContextoTravas = { canal: "whatsapp", nome: "Cliente Teste", telefone: "5511999990001@s.whatsapp.net", precosPermitidos: ["0,85", "500"], pedidos: [] }
const ok = (t: string, c: Partial<ContextoTravas> = {}) => conferirAtendimento(t, { ...base, ...c })
const trava = (t: string, c: Partial<ContextoTravas> = {}) => { const r = ok(t, c); return r.ok ? null : r.trava }

describe("fala como Felipe", () => {
  it.each(["Oi! Sou o Felipe, da ENYLA.", "Aqui é o Felipe, tudo bem?", "Felipe aqui, posso ajudar?", "Meu nome é Felipe"])("bloqueia apresentação: %s", t => expect(trava(t)).toBe("felipe"))
  it.each(["Fico no aguardo.\nAbraço,\nFelipe", "Combinado!\n— Felipe", "Segue o prazo.\nFelipe Nóbrega"])("bloqueia assinatura: %j", t => expect(trava(t)).toBe("felipe"))
  it.each(["Fale com o Felipe no WhatsApp dele", "chama o Felipe pra fechar", "O número pessoal do Felipe é esse", "o contato do Felipe"])("bloqueia contato pessoal: %s", t => expect(trava(t)).toBe("felipe"))
  it("fala como equipe ENYLA passa", () => { expect(falaComoFelipe("Oi! Aqui é a equipe ENYLA. Quantas caixas você precisa?")).toBeNull(); expect(trava("Aqui é a equipe ENYLA.\nAbraço, equipe ENYLA")).toBeNull() })
  it("barrar vira pendência da equipe e não envia", () => {
    const { r, trava: t } = aplicarTravas({ resposta: "Sou o Felipe", alerta: "nenhum", motivo_alerta: "", pode_enviar_sozinho: true }, base)
    expect(t.ok).toBe(false); expect(r.resposta).toBe(""); expect(r.pode_enviar_sozinho).toBe(false); expect(r.alerta).toBe("decisao_sua"); expect(r.motivo_alerta).toMatch(/felipe/i)
  })
})

describe("preço", () => {
  it("Offset: nunca preço", () => { expect(trava("Fica R$ 500 a unidade", { ehOffset: true })).toBe("offset_preco"); expect(ok("Vou preparar o seu orçamento.", { ehOffset: true }).ok).toBe(true) })
  it("fora da tabela barra, da tabela passa", () => {
    expect(trava("Sai por R$ 0,90 cada")).toBe("preco_tabela")
    expect(ok("Sai por R$ 0,85 cada").ok).toBe(true)
    expect(ok("São R$ 500 no total").ok).toBe(true)
  })
  it("sem tabela nenhum preço sai", () => expect(trava("R$ 10", { precosPermitidos: [] })).toBe("preco_tabela"))
})

describe("saldo e cobrança ao centavo", () => {
  const pedidos = [{ numero: "DIG-0001", cliente: "Cliente Teste", aReceber: 400.5 }]
  it("bate ao centavo", () => expect(ok("Falta pagar o saldo de R$ 400,50.", { pedidos }).ok).toBe(true))
  it("um centavo de diferença barra", () => expect(trava("Falta pagar o saldo de R$ 400,51.", { pedidos })).toBe("saldo"))
  it("sem pedido no sistema barra", () => expect(trava("Falta pagar o saldo de R$ 400,50.")).toBe("saldo"))
})

describe("contato bloqueado (nome, telefone, handle)", () => {
  it.each(["Jacauna", "jacauna gráfica", "Alan Nóbrega", "Alanno Nóbrega (Jerograf)", "Terceiriza Ltda"])("por nome: %s", n => expect(contatoBloqueado({ nome: n })).toMatch(/nome/))
  it("nome parecido mas outro passa", () => { expect(contatoBloqueado({ nome: "Alan Souza" })).toBeNull(); expect(contatoBloqueado({ nome: "Felipe Nóbrega" })).toBeNull() })
  const lista = [{ telefone: "+55 11 90000-0001" }, { handle: "@alvo_bloqueado" }]
  it("por telefone, com ou sem 9 e 55", () => {
    expect(contatoBloqueado({ telefone: "551100000001@s.whatsapp.net", contatosBloqueados: lista })).toMatch(/telefone/)
    expect(contatoBloqueado({ telefone: "5511900000001", contatosBloqueados: lista })).toMatch(/telefone/)
    expect(contatoBloqueado({ telefone: "5511999990002", contatosBloqueados: lista })).toBeNull()
  })
  it("por handle, em qualquer canal", () => {
    expect(contatoBloqueado({ handle: "@Alvo_Bloqueado", contatosBloqueados: lista })).toMatch(/handle/)
    expect(contatoBloqueado({ handle: "terceiriza.oficial" })).toMatch(/handle/)
    expect(contatoBloqueado({ handle: "outra_conta", contatosBloqueados: lista })).toBeNull()
  })
  it("bloqueia mesmo com texto limpo, no WhatsApp e no Instagram, sem pendência", () => {
    for (const canal of ["whatsapp", "instagram"] as const) {
      const { r, trava: t } = aplicarTravas({ resposta: "Oi, tudo bem?", alerta: "nenhum", motivo_alerta: "", pode_enviar_sozinho: true }, { ...base, canal, nome: "Terceiriza" })
      expect(t.ok).toBe(false); expect(r.resposta).toBe(""); expect(r.alerta).toBe("nenhum"); expect(r.pode_enviar_sozinho).toBe(false)
    }
  })
})

describe("exclusão vale para todos os canais", () => {
  it("lista de exclusão", () => expect(trava("Oi!", { excluido: true, canal: "instagram" })).toBe("exclusao"))
  it("cliente pediu para não receber", () => expect(trava("Oi!", { mensagensDoCliente: ["não quero mais receber mensagens"] })).toBe("exclusao"))
  it("conversa normal passa", () => expect(ok("Oi! Quantas caixas?", { mensagensDoCliente: ["quero orçar caixas"] }).ok).toBe(true))
})
