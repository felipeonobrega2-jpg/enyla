// Conversa de lead que o Atendente segurou com a trava "precisa de você" numa resposta atrasada.
// Só registra e mostra (item da caixa de entrada): nada é enviado ao cliente, e a mensagem continua marcada como
// tentada (vigiaTentouV3), então o vigia não a despacha de novo.
export type SeguradaPelaTrava = { jid: string; nome: string | null; msgId: string; motivo: string; em: string }

const HORAS = 48
const MAX = 200

export const ehTravaDeVoce = (trava: string | null | undefined) => !!trava && trava.startsWith("precisa de você")

// Vagas do vigia por rodada: a fila de recuperação nunca fica com todas, "Ninguém sem resposta" tem pelo menos 1
export const vagasDaFila = (total: number) => Math.max(0, total - 1)

export function juntarSegurada(lista: SeguradaPelaTrava[] | undefined, nova: SeguradaPelaTrava, agora = Date.now()): SeguradaPelaTrava[] {
  const vivas = (lista ?? []).filter(s => s.msgId !== nova.msgId && s.jid !== nova.jid && agora - new Date(s.em).getTime() < HORAS * 3_600_000)
  return [nova, ...vivas].slice(0, MAX)
}

export function itensSeguradosParaCaixa(lista: SeguradaPelaTrava[] | undefined, agora = Date.now()) {
  return (lista ?? [])
    .filter(s => agora - new Date(s.em).getTime() < HORAS * 3_600_000)
    .map(s => ({
      tipo: "esperando" as const, titulo: s.nome || s.jid.split("@")[0], detalhe: `segurada pela trava: ${s.motivo.replace(/^precisa de você:\s*/, "")}`,
      valor: null, jid: s.jid, numero: null, desde: s.em, nivel: "alerta" as const,
    }))
}
