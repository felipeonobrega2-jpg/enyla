// Recuperação de conversa que ficou sem resposta mesmo fora de respostasPendentes (16/12/2026).
// Caso ...0427 (gperfumes): "Olá" gravado em 14/12 17h57, ninguém respondeu, nenhuma decisão em agente_registro.
// Furo: quemEspera exige ultima_recebida_at, e a consulta do vigia só lia quem tinha esse campo. Conversa com o
// campo vazio (linha criada sem ele) ou fora das 1000 primeiras (consulta sem ordem) nunca aparecia para a recuperação.
// Funções puras; o vigia confere a última mensagem real (de quem é) antes de despachar. Nada vai ao cliente por aqui.
import type { ConvEspera } from "./esperando"

export const DIAS_RECUPERAR = 7

export type ConvSemRecebida = Omit<ConvEspera, "ultima_recebida_at"> & { ultima_at: string | null; ultima_recebida_at?: string | null }

/** Conversa com ultima_recebida_at vazio e atividade recente: assume a última atividade como "recebida" para entrar
 *  na lista de quem espera. A conferência de quem escreveu por último (ultimaReal) segue no vigia. */
export function completarRecebida(convs: ConvSemRecebida[], agora: number): ConvEspera[] {
  const out: ConvEspera[] = []
  for (const c of convs) {
    if (c.ultima_recebida_at || !c.ultima_at || c.jid.includes("@g.us")) continue
    const t = new Date(c.ultima_at).getTime()
    if (!Number.isFinite(t) || agora - t > DIAS_RECUPERAR * 86_400_000) continue
    if (c.ultima_enviada_at && c.ultima_enviada_at >= c.ultima_at) continue   // a nossa é a última
    out.push({ jid: c.jid, nome: c.nome, etiquetas: c.etiquetas, status_lead: c.status_lead, ultima_msg: c.ultima_msg,
      ultima_recebida_at: c.ultima_at, ultima_enviada_at: c.ultima_enviada_at, proxima_acao: c.proxima_acao, fechada_em: c.fechada_em })
  }
  return out
}

/** Junta as duas listas sem repetir conversa (a da consulta normal vale). */
export function juntarEspera(base: ConvEspera[], extra: ConvEspera[]): ConvEspera[] {
  const tem = new Set(base.map(c => c.jid))
  return [...base, ...extra.filter(c => !tem.has(c.jid))]
}

export const MOTIVO_ASSINA_FELIPE = /assina ou se apresenta como o Felipe/i

/** Mensagens que ficaram seguradas só pela trava da saudação com o nome (corrigida em 16/12) e ainda não foram
 *  tentadas de novo: ganham UMA nova tentativa, mesmo com a marca de 6 h ainda valendo. */
export function msgsParaRetentar(registros: { jid: string; motivo?: string | null; enviou?: boolean; em: string }[],
  ultimaPorJid: Map<string, string>, jaRetentadas: string[], agora: number, horas = 36): Set<string> {
  const seguradas = new Set(registros
    .filter(r => !r.enviou && MOTIVO_ASSINA_FELIPE.test(r.motivo ?? "") && agora - new Date(r.em).getTime() < horas * 3_600_000)
    .map(r => r.jid))
  const out = new Set<string>()
  for (const jid of seguradas) {
    const id = ultimaPorJid.get(jid)
    if (id && !jaRetentadas.includes(id)) out.add(id)
  }
  return out
}
