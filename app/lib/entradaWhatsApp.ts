// Saúde da ENTRADA do WhatsApp: o sinal principal não é o rótulo da conexão (open/connecting/close), é a hora em que
// a última mensagem de lead foi gravada e o atraso entre ts (enviada) e criado_em (gravada). Cinco situações:
//   ok · reconectando (connecting passageiro, até 10 min) · caiu (confirmada, precisa de QR) · parada · atrasada.
// Só leitura: nada aqui envia a cliente nem mexe na conexão.

export type Situacao = "ok" | "reconectando" | "caiu" | "parada" | "atrasada"
export type LeituraEntrada = {
  situacao: Situacao
  texto: string                      // frase curta para painel e porta
  estado: string | null              // rótulo da conexão (connectionState)
  ultimaGravadaEm: string | null     // quando a última mensagem de lead foi gravada (criado_em)
  atrasoMin: number | null           // maior atraso (criado_em − ts) entre as mensagens recentes
  saindo: boolean                    // respostas continuam saindo
  desde: string | null               // início do problema (quando dá para saber)
  em: string
}

export const CONFIRMA_QUEDA_MIN = 10   // fora do ar só é "caiu" depois disso
export const PARADA_MIN = 90           // sem entrar nada em horário de movimento
export const ATRASO_MIN = 30           // mensagem gravada com mais de 30 min de atraso
const MIN = 60_000

export type EntradaLeitura = {
  agora: number; estado: string | null; foraDesde?: string | null
  ultimaGravadaEm?: string | null; atrasoMin?: number | null; saiuRecente?: boolean
}

// Horário de movimento: 8h às 20h de Brasília (UTC-3)
export const horarioDeMovimento = (agora: number) => { const h = new Date(agora - 3 * 3600_000).getUTCHours(); return h >= 8 && h < 20 }
const t = (iso?: string | null) => iso ? new Date(iso).getTime() : NaN

export function lerEntrada(e: EntradaLeitura): LeituraEntrada {
  const em = new Date(e.agora).toISOString()
  const ult = t(e.ultimaGravadaEm)
  const base = { estado: e.estado, ultimaGravadaEm: e.ultimaGravadaEm ?? null, atrasoMin: e.atrasoMin ?? null, saindo: !!e.saiuRecente, em }
  const fora = e.estado !== null && e.estado !== "open"
  const foraMin = fora && e.foraDesde ? (e.agora - t(e.foraDesde)) / MIN : 0
  const semMsgMin = isNaN(ult) ? null : (e.agora - ult) / MIN
  const entrouRecente = semMsgMin !== null && semMsgMin < 30

  if (fora && foraMin <= CONFIRMA_QUEDA_MIN)
    return { ...base, situacao: "reconectando", texto: `reconectando (${e.estado}), sem aviso até ${CONFIRMA_QUEDA_MIN} min`, desde: e.foraDesde ?? null }
  // Fora há mais de 10 min, mas mensagens entrando ou respostas saindo: o rótulo está mentindo, vale a entrada
  if (fora && !e.saiuRecente && !entrouRecente)
    return { ...base, situacao: "caiu", texto: `desconectado (${e.estado}) há mais de ${CONFIRMA_QUEDA_MIN} min: precisa ler o QR`, desde: e.foraDesde ?? null }

  if (e.atrasoMin != null && e.atrasoMin >= ATRASO_MIN)
    return { ...base, situacao: "atrasada", texto: `entrada atrasada: mensagens chegando com ${Math.round(e.atrasoMin / 60 * 10) / 10 >= 1 ? `${Math.round(e.atrasoMin / 60 * 10) / 10} h` : `${Math.round(e.atrasoMin)} min`} de atraso${e.saiuRecente ? "; as respostas continuam saindo" : ""}`, desde: null }
  if (horarioDeMovimento(e.agora) && semMsgMin !== null && semMsgMin >= PARADA_MIN)
    return { ...base, situacao: "parada", texto: `entrada parada: nenhuma mensagem de lead gravada há ${Math.round(semMsgMin)} min${e.saiuRecente ? "; as respostas continuam saindo" : ""}`, desde: e.ultimaGravadaEm ?? null }
  return { ...base, situacao: "ok", texto: "entrada normal", desde: null }
}

// O que o painel, a pendência e o aviso mostram. Sem leitura nova (ainda não rodou), cai no rótulo antigo.
export type AvisoWhats = { tipo: "caiu" | "entrada"; titulo: string; detalhe: string; desde: string | null } | null
export function avisoWhats(cfg: { whatsappConexao?: { estado?: string; em?: string }; whatsappEntrada?: LeituraEntrada }): AvisoWhats {
  const l = cfg.whatsappEntrada
  if (l) {
    if (l.situacao === "caiu") return { tipo: "caiu", titulo: "WhatsApp desconectado", detalhe: `${l.texto}. Leia o QR em Configurações`, desde: l.desde }
    if (l.situacao === "parada" || l.situacao === "atrasada")
      return { tipo: "entrada", titulo: l.situacao === "parada" ? "Entrada do WhatsApp parada" : "Entrada do WhatsApp atrasada", detalhe: `${l.texto}. Não precisa de QR; o agente espera as mensagens chegarem`, desde: l.desde }
    return null
  }
  const c = cfg.whatsappConexao
  return c?.estado && !/open|conectad/i.test(c.estado) ? { tipo: "caiu", titulo: "WhatsApp desconectado", detalhe: `${c.estado}; ninguém recebe resposta: leia o QR em Configurações`, desde: c.em ?? null } : null
}
