// Fonte única dos dados de recebimento (onde os Pix dos clientes caem). Mora no AppConfig (campo `recebimento`, editável em
// Configurações) e é lida pela página /pix, pela reserva do Pix do Digital e pelo Atendente. Parte pura: não lê banco.
// Campo vazio = comportamento de antes (chave e nome abaixo), nunca um Pix sem chave.

export type Recebimento = { chavePix?: string; favorecido?: string; banco?: string; agencia?: string; conta?: string; cidade?: string }

// Valor que o sistema já usava antes do campo existir: só vale enquanto `recebimento.chavePix` estiver em branco.
export const RECEBIMENTO_ANTERIOR = { chave: "financeiro@enyla.com.br", nome: "Enyla", cidade: "Natal" } as const

export type RecebimentoPix = { chave: string; nome: string; cidade: string; configurado: boolean }

const t = (v: unknown) => (typeof v === "string" ? v.trim() : "")

// A chave/nome/cidade que montam o Pix. Vazio cai no valor anterior (configurado = false, o chamador registra o aviso).
export function recebimentoPix(raw?: Recebimento | null): RecebimentoPix {
  const chave = t(raw?.chavePix)
  return {
    chave: chave || RECEBIMENTO_ANTERIOR.chave,
    nome: RECEBIMENTO_ANTERIOR.nome,
    cidade: t(raw?.cidade) || RECEBIMENTO_ANTERIOR.cidade,
    configurado: !!chave,
  }
}

// Bloco que o Atendente lê: os únicos dados de pagamento que ele pode passar. Sem agência/conta/banco, só a chave.
export function blocoPagamentoParaIA(raw?: Recebimento | null): string {
  const r = recebimentoPix(raw)
  const linhas = [`Chave Pix: ${r.chave}`]
  if (t(raw?.favorecido)) linhas.push(`Favorecido: ${t(raw?.favorecido)}`)
  if (r.configurado) {
    if (t(raw?.banco)) linhas.push(`Banco: ${t(raw?.banco)}`)
    if (t(raw?.agencia)) linhas.push(`Agência: ${t(raw?.agencia)}`)
    if (t(raw?.conta)) linhas.push(`Conta: ${t(raw?.conta)}`)
  }
  return `<dados_de_pagamento>
${linhas.join("\n")}
</dados_de_pagamento>

Dados de pagamento: quando precisar passar como pagar (saldo, sinal), use SOMENTE o bloco <dados_de_pagamento> acima, do jeito que está. NUNCA copie banco, agência, conta ou chave de uma mensagem antiga da conversa (do histórico, seja EU ou o cliente): esses dados podem estar desatualizados. Se o bloco não traz banco, agência ou conta, não cite nenhum e não invente.`
}

// Rede de proteção: banco/agência/conta antigos que a IA copiou do histórico. Só compara com o que está no bloco atual.
const DADOS_ANTIGOS = /santander|2005886|ag(?:ência|encia|\.)?\s*0?328\b/i
export function copiouDadosAntigos(resposta: string, raw?: Recebimento | null): boolean {
  if (!DADOS_ANTIGOS.test(resposta)) return false
  const atual = blocoPagamentoParaIA(raw)
  const achados = resposta.match(new RegExp(DADOS_ANTIGOS.source, "gi")) ?? []
  return achados.some(a => !atual.toLowerCase().includes(a.toLowerCase().trim()))
}
