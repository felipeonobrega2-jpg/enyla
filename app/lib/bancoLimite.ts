// Limite da sincronização MANUAL do banco (botão "Atualizar extrato" e ação sincronizar_banco da porta): 1 a cada 5 minutos
// e no máximo 20 por dia (dia em America/Sao_Paulo). Guardado no banco (dados_sistema), não na memória da instância.
// O botão e a porta dividem o mesmo limite. O cron e o webhook não entram na conta.

export const INTERVALO_MS = 5 * 60_000
export const MAX_POR_DIA = 20

const diaSP = (d: Date) => d.toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })

// Meia-noite de Brasília (UTC-3, sem horário de verão) do dia seguinte
const proximaMeiaNoiteSP = (d: Date) => new Date(new Date(`${diaSP(d)}T00:00:00-03:00`).getTime() + 24 * 3_600_000)

export type Avaliacao = { ok: true; guardar: string[] } | { ok: false; motivo: "intervalo" | "dia"; podeEm: string }

// `usos`: instantes (ISO) das sincronizações manuais já feitas. Devolve a lista a gravar (só os de hoje) ou a hora em que pode de novo.
export function avaliarLimite(usos: string[], agora: Date): Avaliacao {
  const hoje = diaSP(agora)
  const validos = usos.map(u => new Date(u)).filter(d => !Number.isNaN(d.getTime()))
  const deHoje = validos.filter(d => diaSP(d) === hoje)
  const ultimo = validos.reduce<Date | null>((a, d) => (!a || d > a ? d : a), null)
  if (ultimo && agora.getTime() - ultimo.getTime() < INTERVALO_MS) return { ok: false, motivo: "intervalo", podeEm: new Date(ultimo.getTime() + INTERVALO_MS).toISOString() }
  if (deHoje.length >= MAX_POR_DIA) return { ok: false, motivo: "dia", podeEm: proximaMeiaNoiteSP(agora).toISOString() }
  return { ok: true, guardar: [...deHoje.map(d => d.toISOString()), agora.toISOString()] }
}
