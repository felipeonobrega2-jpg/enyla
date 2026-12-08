// Leitura ?o=campanha_digital na porta externa (chaves da CMO, da CCO e do CTO). SÓ LÊ: não envia, não grava, não
// liga e não desliga a campanha. Jids só mascarados (*** + 4 últimos dígitos). Serve para o dry-run (quem entraria
// hoje) e para acompanhar o teste de 7 dias (resposta e sinal pago por envio v2).
import type { IdDiretor } from "./diretoria"

export const PODEM_LER_CAMPANHA_DIGITAL: IdDiretor[] = ["cmo", "cco", "cto"]
export const CONFERIR_PADRAO = 25
export const CONFERIR_MAX = 150

export const AJUDA_CAMPANHA_DIGITAL = "SÓ AS CHAVES DA CMO, DA CCO E DO CTO (as outras recebem 403): leitura da Campanha digital v2. Não envia, não grava, não liga e não desliga. Jid só mascarado (*** e os 4 últimos dígitos; sem nome). Opcional conferir= (padrão 25, máximo 150): quantos da fila são conferidos pelas travas agora. Resposta { ligada, modo, porDia, corte, regra, janela, naFila, conferidos, entrariamHoje: [{ jidMascarado, motivo, cotavel }], barrados, exclusoes, medicao: { porDia, total } }. medicao (só envios versao=v2, com apelido @lid): enviados, responderam depois do envio, orcamentos (número e valor dos DIG-), sinalPago (número e valor do sinal)."

export function lerConferir(q: URLSearchParams) {
  const bruto = q.get("conferir")
  if (bruto == null || bruto === "") return CONFERIR_PADRAO
  const n = Number(bruto)
  if (!Number.isFinite(n) || n < 0) return CONFERIR_PADRAO
  return Math.min(CONFERIR_MAX, Math.round(n))
}

export async function lerCampanhaDigital(diretor: string, q: URLSearchParams): Promise<{ status: number; corpo: unknown }> {
  if (!PODEM_LER_CAMPANHA_DIGITAL.includes(diretor as IdDiretor)) {
    return { status: 403, corpo: { erro: "?o=campanha_digital é só para as chaves da CMO, da CCO e do CTO." } }
  }
  const { leituraCampanhaV2 } = await import("./campanhaDigitalServidor")
  const corpo = await leituraCampanhaV2(lerConferir(q))
  return { status: 200, corpo }
}
