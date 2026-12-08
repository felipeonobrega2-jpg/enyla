// Contagem semanal de pedidos do Digital (cartuxo_pedidos) para a porta externa. SÓ LÊ: não grava nada,
// não mexe no fluxo do Cartuxo, na cobrança nem no pagamento.
// Pago = status pago ou sinal_pago. Sem pagamento = criado e ainda não pago. Estornado/cancelado/reembolsado ficam fora de tudo.
export type PedidoDigital = { status: string; criado_em: string; atualizado_em?: string | null; valor_pago?: number | string | null; mp_pagamentos?: { status: string; em: string }[] | null }
export type JanelaDigital = { de: string; ate: string; pagos: number; semPagamento: number; receitaPaga: number; ticketMedio: number }

const DIA = 86_400_000
const BRT = 3 * 3_600_000
const FORA = ["cancelado", "estornado", "reembolsado", "devolvido"]
const PAGO = ["pago", "sinal_pago"]
const r2 = (n: number) => Math.round(n * 100) / 100
const dia = (ms: number) => new Date(ms - BRT).toISOString().slice(0, 10)

/** Segunda-feira 00:00 (Brasília) da semana de `ms`, em ms UTC. */
function inicioSemana(ms: number): number {
  const local = ms - BRT
  const dow = (new Date(local).getUTCDay() + 6) % 7
  return Math.floor(local / DIA) * DIA - dow * DIA + BRT
}

function pagoEm(p: PedidoDigital): number {
  const aprov = (p.mp_pagamentos ?? []).filter(x => x.status === "approved").map(x => Date.parse(x.em)).filter(Number.isFinite).sort((a, b) => a - b)[0]
  return aprov ?? Date.parse(p.atualizado_em ?? p.criado_em)
}

export function resumirDigital(pedidos: PedidoDigital[], agora = Date.now(), semanas = 4) {
  const vivos = pedidos.filter(p => !FORA.includes(p.status) && !(p.mp_pagamentos ?? []).some(x => ["refunded", "charged_back"].includes(x.status)))
  const janela = (ini: number, fim: number, rotuloAte: number): JanelaDigital => {
    const pagos = vivos.filter(p => PAGO.includes(p.status) && pagoEm(p) >= ini && pagoEm(p) < fim)
    const sem = vivos.filter(p => !PAGO.includes(p.status) && Date.parse(p.criado_em) >= ini && Date.parse(p.criado_em) < fim)
    const receita = r2(pagos.reduce((s, p) => s + (Number(p.valor_pago) || 0), 0))
    return { de: dia(ini), ate: dia(rotuloAte), pagos: pagos.length, semPagamento: sem.length, receitaPaga: receita, ticketMedio: pagos.length ? r2(receita / pagos.length) : 0 }
  }
  const semanaAtual = inicioSemana(agora)
  const porSemana = Array.from({ length: semanas }, (_, i) => {
    const ini = semanaAtual - (semanas - 1 - i) * 7 * DIA
    return janela(ini, Math.min(ini + 7 * DIA, agora + 1), ini + 6 * DIA)
  })
  return { metaPedidosPorSemana: 8, semanaComecaNaSegunda: true, porSemana, ultimos30Dias: janela(agora - 30 * DIA, agora + 1, agora) }
}

export async function lerDigitalSemanal(agora = Date.now()) {
  const { supabase } = await import("@/app/lib/supabase")
  const desde = new Date(Math.min(agora - 30 * DIA, inicioSemana(agora) - 3 * 7 * DIA)).toISOString()
  const { data, error } = await supabase.from("cartuxo_pedidos")
    .select("status, criado_em, atualizado_em, valor_pago, mp_pagamentos")
    .gte("criado_em", new Date(Date.parse(desde) - 60 * DIA).toISOString()).limit(5000)
  if (error) throw new Error("cartuxo_pedidos: " + error.message)
  return resumirDigital((data ?? []) as PedidoDigital[], agora)
}

export const AJUDA_DIGITAL = "bloco digital (só leitura, de cartuxo_pedidos): por semana (segunda a domingo, hora de Brasília, últimas 4) e nos últimos 30 dias: pagos (status pago ou sinal_pago, na data do pagamento), semPagamento (criados e ainda não pagos), receitaPaga e ticketMedio (receita ÷ pagos). Estornados, cancelados e reembolsados ficam fora. metaPedidosPorSemana = 8. digital: null se a leitura falhar"
