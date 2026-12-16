// Estado real do WhatsApp (Evolution) e aviso sem falso positivo. Chamado pelo Vigia a cada 5 min. Só lê e avisa:
// nunca faz logout e não envia nada a cliente.
// Quatro situações, além do "conectado":
//  - reconectando: connecting/close de passagem. Não avisa sozinha.
//  - caiu: fora do ar confirmado (2+ checagens seguidas) e há mais de 10 min.
//  - precisa_qr: o WhatsApp removeu o aparelho (401) ou o número foi deslogado. Avisa na hora.
//  - atrasado: conectado, mas as mensagens estão entrando com atraso. O aviso diz isso, e não "desconectado".
// O histórico das mudanças de estado (últimas 200) fica em config.whatsappHistorico.
import { mudarConfig } from "./configAtomica"
import { supabase } from "./supabase"
import { notificar, LINK_SISTEMA } from "./notificar"

export const CONFIRMAR_MIN = 10          // queda só vira aviso depois de 10 min
export const CHECAGENS_MIN = 2           // e de 2 checagens seguidas fora do ar
export const ATRASO_MIN = 15             // mensagem gravada 15+ min depois de enviada = entrada atrasada
export const HISTORICO_MAX = 200
const MIN = 60_000

export type Situacao = "conectado" | "reconectando" | "caiu" | "precisa_qr" | "atrasado"
export type Saude = { situacao: Situacao; desde: string; foraChecagens?: number; avisadoEm?: string; avisadoSituacao?: Situacao }
export type Historico = { em: string; de: string | null; para: string; origem: "vigia" | "webhook"; detalhe?: string }

export type EntradaSaude = {
  agora: number
  estado: string | null                    // /instance/connectionState (null = Evolution não respondeu)
  con?: { estado?: string; em?: string; motivo?: number; removido?: boolean }   // último connection.update
  atrasoMin?: number | null                // maior atraso de entrada nas mensagens recentes
  saude?: Saude
}
export type ResultadoSaude = { saude: Saude; aviso: null | { situacao: Situacao; titulo: string; texto: string }; mudou: boolean }

const t = (iso?: string | null) => iso ? new Date(iso).getTime() : NaN

// Situação do momento (sem memória)
export function situacaoAgora(e: EntradaSaude): Situacao | null {
  if (e.estado === null) return null   // Evolution fora do ar ou sem configuração: não conclui nada
  if (e.estado === "open") return (e.atrasoMin ?? 0) >= ATRASO_MIN ? "atrasado" : "conectado"
  // Fora do ar: precisa de QR quando o WhatsApp removeu o aparelho (401) e o último evento ainda é de queda
  if (e.con?.removido && e.con.estado !== "open") return "precisa_qr"
  return e.estado === "connecting" ? "reconectando" : "caiu"
}

export function avaliarSaude(e: EntradaSaude): ResultadoSaude | null {
  const agora = new Date(e.agora).toISOString()
  const ant = e.saude
  const nova = situacaoAgora(e)
  if (!nova) return null
  const FORA: Situacao[] = ["reconectando", "caiu", "precisa_qr"]
  const fora = FORA.includes(nova)
  const antFora = !!ant && FORA.includes(ant.situacao)
  const conEm = t(e.con?.em)
  // Uma queda só: reconectando, caiu e precisa_qr seguidos mantêm a hora de início e a contagem de checagens
  const desde = fora && antFora ? ant!.desde
    : fora ? new Date(e.con?.estado !== "open" && !isNaN(conEm) ? Math.min(conEm, e.agora) : e.agora).toISOString()
    : ant?.situacao === nova ? ant.desde : agora
  const foraChecagens = fora ? (antFora ? (ant!.foraChecagens ?? 1) + 1 : 1) : undefined
  const saude: Saude = { situacao: nova, desde, foraChecagens, avisadoEm: ant?.avisadoEm, avisadoSituacao: ant?.avisadoSituacao }
  if (nova === "conectado") { saude.avisadoEm = undefined; saude.avisadoSituacao = undefined }
  const mudou = !ant || ant.situacao !== nova

  const av = ant?.avisadoEm ? ant.avisadoSituacao : undefined
  let aviso: ResultadoSaude["aviso"] = null
  if (nova === "precisa_qr" && av !== "precisa_qr") {
    aviso = { situacao: nova, titulo: "WhatsApp da Enyla precisa do QR", texto: "O WhatsApp removeu o aparelho. Abra Configurações → WhatsApp e leia o QR." }
  } else if ((nova === "caiu" || nova === "reconectando") && (foraChecagens ?? 0) >= CHECAGENS_MIN && e.agora - t(desde) > CONFIRMAR_MIN * MIN && !(av && FORA.includes(av))) {
    aviso = { situacao: nova, titulo: "WhatsApp da Enyla desconectado", texto: "Fora do ar há mais de 10 min (confirmado em mais de uma checagem). Os leads podem estar sem resposta. Tentei religar sozinho; se não voltar, leia o QR em Configurações → WhatsApp." }
  } else if (nova === "atrasado" && av !== "atrasado") {
    aviso = { situacao: nova, titulo: "WhatsApp da Enyla recebendo com atraso", texto: `Conectado, mas as mensagens dos leads estão entrando com ${Math.round(e.atrasoMin ?? 0)} min de atraso. Não é queda de conexão.` }
  }
  if (aviso) { saude.avisadoEm = agora; saude.avisadoSituacao = nova }
  return { saude, aviso, mudou }
}

// Acrescenta ao histórico (mais novo primeiro, só as últimas 200)
export function somarHistorico(lista: Historico[] | undefined, h: Historico): Historico[] {
  return [h, ...(lista ?? [])].slice(0, HISTORICO_MAX)
}
export async function anotarHistorico(h: Historico) {
  await mudarConfig((c: Record<string, unknown>) => ({ whatsappHistorico: somarHistorico(c.whatsappHistorico as Historico[] | undefined, h) })).catch(() => null)
}

// Maior atraso (min) entre o envio e a gravação das mensagens de lead gravadas na última hora. Sem a coluna ou sem dados: null.
export async function medirAtraso(agora = Date.now()): Promise<number | null> {
  const { data, error } = await supabase.from("whatsapp_mensagens").select("ts, criado_em").eq("from_me", false)
    .gte("criado_em", new Date(agora - 60 * MIN).toISOString()).order("criado_em", { ascending: false }).limit(30)
  if (error || !data?.length) return null
  let max = 0
  for (const m of data as { ts?: string; criado_em?: string }[]) {
    const a = t(m.criado_em) - t(m.ts)
    // Só mensagem recente: o histórico antigo que entra na conexão não é atraso
    if (!isNaN(a) && t(m.ts) >= agora - 6 * 3600_000 && a > max) max = a
  }
  return max / MIN
}

export async function verificarSaudeWhatsApp(cfg: Record<string, unknown>, agora = new Date()): Promise<string> {
  const { evo } = await import("./evolution")
  const st = await evo<{ instance?: { state?: string } }>("/instance/connectionState/{i}")
  const estado = st.ok ? st.corpo?.instance?.state ?? null : null
  const atrasoMin = estado === "open" ? await medirAtraso(agora.getTime()).catch(() => null) : null
  const r = avaliarSaude({ agora: agora.getTime(), estado, con: cfg.whatsappConexao as EntradaSaude["con"], atrasoMin, saude: cfg.whatsappSaude as Saude | undefined })
  if (!r) return "estado desconhecido"
  const antes = (cfg.whatsappSaude as Saude | undefined)?.situacao ?? null
  await mudarConfig(() => ({ whatsappSaude: r.saude }))
  if (r.mudou) await anotarHistorico({ em: agora.toISOString(), de: antes, para: r.saude.situacao, origem: "vigia", detalhe: estado ? `Evolution: ${estado}${atrasoMin ? `, atraso ${Math.round(atrasoMin)} min` : ""}` : undefined })
  if (r.aviso) await notificar(r.aviso.titulo, r.aviso.texto, { prioridade: r.aviso.situacao === "atrasado" ? "normal" : "alta", tags: ["rotating_light"], link: `${LINK_SISTEMA}/?aba=config` }).catch(() => null)
  return r.aviso ? `avisado: ${r.aviso.situacao}` : r.saude.situacao
}
