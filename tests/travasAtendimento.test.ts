// Travas do atendimento (depois da IA, antes do envio). Sem dado de cliente: nomes e números são inventados.
import { describe, it, expect, vi } from "vitest"
import { avaliarTravas, contatoBloqueado, assinaComoFelipe, passaContatoDoFelipe } from "@/app/lib/travasAtendimento"

vi.mock("@/app/lib/supabase", () => ({ supabase: {} }))
vi.mock("@/app/lib/configAtomica", () => ({ lerCampos: vi.fn(async () => ({})), mudarConfig: vi.fn() }))

const pedidos = [{ numero: "DIG-0001", cliente: "Cliente Teste", aReceber: 400 }]
const base = { cliente: "Cliente Teste" }

describe("assinatura como Felipe", () => {
  it.each([
    "Oi! Sou o Felipe, da ENYLA.", "Aqui é o Felipe, tudo bem?", "Eu sou o Felipe e te ajudo.", "Meu nome é Felipe.", 
    "Combinado, te mando amanhã.\n\nFelipe", "Combinado.\nAbraços,\nFelipe", "Fechado! — Felipe",
  ])("segura e cria pendência: %s", t => {
    expect(assinaComoFelipe(t)).toBe(true)
    const b = avaliarTravas({ ...base, texto: t })
    expect(b).toMatchObject({ codigo: "assina_como_felipe", duro: false, pendencia: true })
  })
  it.each(["O Felipe confirma o prazo amanhã.", "Qual o tamanho da caixa?", "Aqui é o Luiz Felipe, da ENYLA", "Oi, tudo bem? Aqui é o Luiz Felipe, da Jerograf / ENYLA 👋 Quantas caixinhas você precisa?"])("deixa passar (tom do Felipe segue): %s", t => {
    expect(avaliarTravas({ ...base, texto: t })).toBeNull()
  })
})

describe("contato pessoal do Felipe", () => {
  it.each([
    "Pode falar com o Felipe direto no 11 98888-7777.", "Fala com o Felipe, ele resolve.", "Chama o Felipe no zap.", "Esse é o whatsapp do Felipe: wa.me/5511988887777",
    "Entre em contato com o Felipe.", "Meu número: (11) 98888-7777",
  ])("segura: %s", t => {
    expect(passaContatoDoFelipe(t)).toBe(true)
    expect(avaliarTravas({ ...base, texto: t })).toMatchObject({ codigo: "contato_pessoal", pendencia: true })
  })
  it("telefone da empresa liberado na lista passa", () => {
    expect(avaliarTravas({ ...base, texto: "Nosso número é 11 3333-4444", telefonesLiberados: ["1133334444"] })).toBeNull()
  })
  it("quantidade e número de orçamento não são telefone", () => {
    expect(avaliarTravas({ ...base, texto: "Foram 10000 unidades, orçamento ORC-20260001, R$ 1.250,00" })).toBeNull()
  })
})

describe("preço", () => {
  it("Offset nunca leva R$", () => {
    expect(avaliarTravas({ ...base, texto: "O milheiro fica R$ 1.800,00", offset: true })).toMatchObject({ codigo: "preco_offset" })
    expect(avaliarTravas({ ...base, texto: "Offset sai a R$ 2,10 a unidade." })).toMatchObject({ codigo: "preco_offset" })
    expect(avaliarTravas({ ...base, texto: "Qual o acabamento?", offset: true })).toBeNull()
  })
  it("preço fora da tabela segura; da tabela passa", () => {
    expect(avaliarTravas({ ...base, texto: "Fica R$ 0,85 a unidade.", precosPermitidos: ["0,85"] })).toBeNull()
    expect(avaliarTravas({ ...base, texto: "Fica R$ 0,50 a unidade.", precosPermitidos: ["0,85"] })).toMatchObject({ codigo: "preco_fora_da_tabela", pendencia: true })
  })
})

describe("valor de cobrança ou saldo", () => {
  it("bate ao centavo: passa", () => {
    expect(avaliarTravas({ ...base, texto: "Falta pagar R$ 400,00 do pedido DIG-0001.", pedidosAReceber: pedidos })).toBeNull()
  })
  it("1 centavo de diferença: segura", () => {
    expect(avaliarTravas({ ...base, texto: "Falta pagar R$ 400,01 do pedido DIG-0001.", pedidosAReceber: pedidos })).toMatchObject({ codigo: "valor_divergente" })
  })
  it("sem como conferir o a receber: segura", () => {
    expect(avaliarTravas({ ...base, texto: "O saldo é R$ 400,00." })).toMatchObject({ codigo: "valor_divergente" })
  })
  it("cobrança: todo valor é saldo", () => {
    expect(avaliarTravas({ ...base, texto: "São R$ 399,00.", todosSaoSaldo: true, pedidosAReceber: pedidos })).toMatchObject({ codigo: "valor_divergente" })
  })
})

describe("bloqueio duro por nome, telefone e handle", () => {
  it.each([
    ["Jacauna Gráfica"], ["JACAUNA"], ["Alan Nóbrega"], ["Alanno Nóbrega"], ["alanno.nobrega"], ["Terceiriza"], ["Terceiriza Embalagens"],
  ])("nome: %s", nome => {
    expect(contatoBloqueado({ nome })).not.toBeNull()
    expect(avaliarTravas({ ...base, texto: "Oi, tudo bem?", destino: { nome } })).toMatchObject({ codigo: "contato_bloqueado", duro: true, pendencia: false })
  })
  it.each([["@jacauna_oficial"], ["https://instagram.com/terceiriza.sp"], ["@alan.nobrega"]])("handle: %s", handle => {
    expect(contatoBloqueado({ handle })).not.toBeNull()
  })
  it("não bloqueia o Felipe nem a Jerograf sozinha", () => {
    expect(contatoBloqueado({ nome: "Felipe Nóbrega" })).toBeNull()
    expect(contatoBloqueado({ nome: "Jerograf" })).toBeNull()
    expect(contatoBloqueado({ nome: "Cliente Teste", telefone: "5511999990001" })).toBeNull()
  })
  it("telefone e handle exatos vêm da lista (config), com ou sem 55 e o 9", () => {
    const lista = { telefones: ["11 98888-0001"], handles: ["@fulano_x"] }
    expect(contatoBloqueado({ telefone: "5511988880001" }, lista)).not.toBeNull()
    expect(contatoBloqueado({ telefone: "1188880001" }, lista)).not.toBeNull()
    expect(contatoBloqueado({ jid: "5511988880001@s.whatsapp.net" }, lista)).not.toBeNull()
    expect(contatoBloqueado({ handle: "https://instagram.com/fulano_x?igsh=1" }, lista)).not.toBeNull()
    expect(contatoBloqueado({ telefone: "5511977770002", handle: "@outro" }, lista)).toBeNull()
  })
  it("o bloqueio vem antes de qualquer outra trava", () => {
    expect(avaliarTravas({ texto: "Sou o Felipe", destino: { nome: "Terceiriza" }, excluido: true })).toMatchObject({ codigo: "contato_bloqueado" })
  })
})

describe("exclusão vale em todos os canais", () => {
  it.each(["whatsapp", "instagram"])("excluído: nada sai no %s e não vira pendência", canal => {
    expect(avaliarTravas({ ...base, texto: "Oi, tudo bem?", canal, excluido: true })).toMatchObject({ codigo: "excluido", duro: true, pendencia: false })
  })
  it("texto limpo e contato livre passa", () => {
    expect(avaliarTravas({ ...base, texto: "Oi, tudo bem? Qual a quantidade que você precisa?", destino: { nome: "Cliente Teste" } })).toBeNull()
  })
})
