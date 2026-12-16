// Religar sozinho a instância do WhatsApp (Evolution), chamado pelo Vigia a cada 5 min.
//  - Estado diferente de "open" há mais de 5 min: restart da instância (nunca logout), no máximo 1 a cada 15 min.
//  - "Conectado mas mudo": open, mas nenhuma mensagem recebida há 60 min entre 7h e 23h (Brasília): também restart.
//  - Depois de 3 restarts sem voltar (precisa de QR): aviso no celular (ntfy) com o link das Configurações.
// Interruptor: config.religarWhatsAppAuto.ligado (ausente = ligado). Só mexe na conexão: não envia a cliente.
import { mudarConfig } from "./configAtomica"
import { supabase } from "./supabase"
import { notificar, LINK_SISTEMA } from "./notificar"

export const FORA_MIN = 5
export const INTERVALO_RESTART_MIN = 15
export const MUDO_MIN = 60
export const MAX_TENTATIVAS = 3
const MIN = 60_000

export type EstadoReligar = {
  foraDesde?: string        // primeira vez vista fora do ar
  tentativas?: number       // restarts desta queda
  ultimoRestartEm?: string
  qrAvisadoEm?: string      // aviso de QR já enviado nesta queda
  mudoRestartEm?: string    // último restart por "conectado mas mudo"
  registro?: {
    em: string; motivo: "fora" | "mudo"; ok: boolean; estado: string | null
    status?: number; metodo?: string; corpo?: string   // resposta da Evolution ao restart
    webhook?: { habilitado: boolean; destino: string | null; ok: boolean; reaplicado?: boolean }   // conferido antes do restart por "mudo"
  }[]
}
export type Entrada = {
  agora: number; estado: string | null; foraDesdeConfig?: string   // foraDesdeConfig: quando o webhook marcou a queda
  ultimaRecebidaEm?: string | null; religar: EstadoReligar
}
export type Decisao = { acao: "nada" | "restart" | "avisar_qr"; motivo: "fora" | "mudo" | null; detalhe: string; foraDesde: string | null }

// Hora de Brasília (UTC-3, sem horário de verão)
const inicioDaJanelaHoje = (agora: number) => {
  const sp = new Date(agora - 3 * 3600_000)
  return Date.UTC(sp.getUTCFullYear(), sp.getUTCMonth(), sp.getUTCDate(), 7) + 3 * 3600_000
}
export const dentroDaJanelaMudo = (agora: number) => { const h = new Date(agora - 3 * 3600_000).getUTCHours(); return h >= 7 && h < 23 }
const t = (iso?: string | null) => iso ? new Date(iso).getTime() : NaN

export function decidir(e: Entrada): Decisao {
  const { agora, religar: r } = e
  if (e.estado === null) return { acao: "nada", motivo: null, detalhe: "estado desconhecido (Evolution fora do ar ou sem configuração)", foraDesde: r.foraDesde ?? null }
  if (e.estado === "open") {
    if (!dentroDaJanelaMudo(agora)) return { acao: "nada", motivo: null, detalhe: "open", foraDesde: null }
    // Silêncio medido desde a última mensagem, o começo da janela de hoje (7h) ou o último restart por mudo
    const base = Math.max(t(e.ultimaRecebidaEm) || 0, inicioDaJanelaHoje(agora), t(r.mudoRestartEm) || 0)
    if (agora - base >= MUDO_MIN * MIN) return { acao: "restart", motivo: "mudo", detalhe: "open, sem mensagem recebida há 60+ min", foraDesde: null }
    return { acao: "nada", motivo: null, detalhe: "open", foraDesde: null }
  }
  // Fora do ar: conta desde a queda que o webhook marcou ou desde a primeira vez que o Vigia viu
  const desde = Math.min(...[t(r.foraDesde), t(e.foraDesdeConfig)].filter(n => !isNaN(n)), agora)
  const foraDesde = new Date(desde).toISOString()
  if (agora - desde <= FORA_MIN * MIN) return { acao: "nada", motivo: "fora", detalhe: `${e.estado} há menos de 5 min`, foraDesde }
  const ultimo = t(r.ultimoRestartEm)
  const tentativas = r.tentativas ?? 0
  if (!isNaN(ultimo) && agora - ultimo < INTERVALO_RESTART_MIN * MIN) return { acao: "nada", motivo: "fora", detalhe: "restart recente (1 a cada 15 min)", foraDesde }
  if (tentativas >= MAX_TENTATIVAS) {
    return r.qrAvisadoEm ? { acao: "nada", motivo: "fora", detalhe: "aviso do QR já enviado", foraDesde }
      : { acao: "avisar_qr", motivo: "fora", detalhe: `${tentativas} tentativas sem voltar`, foraDesde }
  }
  return { acao: "restart", motivo: "fora", detalhe: `${e.estado} há mais de 5 min`, foraDesde }
}

// Restart da instância (nunca logout). Evolution 2.x: POST /instance/restart/{i}; se vier 404/405, tenta PUT (v1).
export async function reiniciar() {
  const { evo } = await import("./evolution")
  let metodo = "POST"
  let res = await evo("/instance/restart/{i}", { method: "POST" })
  if (res.status === 404 || res.status === 405) { metodo = "PUT"; res = await evo("/instance/restart/{i}", { method: "PUT" }) }
  return { ...res, metodo }
}

// Trecho curto da resposta da Evolution para o registro
const trecho = (corpo: unknown) => corpo == null ? undefined : (typeof corpo === "string" ? corpo : JSON.stringify(corpo)).slice(0, 300)

// Antes do restart por "mudo": o webhook da instância aponta para o sistema? Se não, reaplica com a mesma função das Configurações.
async function conferirWebhook(): Promise<NonNullable<NonNullable<EstadoReligar["registro"]>[number]["webhook"]> | undefined> {
  try {
    const { diagnosticar, configurarWebhook } = await import("./evolution")
    const dg = await diagnosticar(LINK_SISTEMA)
    if (dg.webhookOk) return { habilitado: true, destino: dg.webhookDestino, ok: true }
    const r = await configurarWebhook(LINK_SISTEMA)
    return { habilitado: false, destino: dg.webhookDestino, ok: false, reaplicado: r.ok }
  } catch {
    return undefined
  }
}

export async function talvezReligarWhatsApp(cfg: Record<string, unknown>, agora = new Date()): Promise<string> {
  if ((cfg.religarWhatsAppAuto as { ligado?: boolean } | undefined)?.ligado === false) return "religar desligado"
  const { evo } = await import("./evolution")
  const st = await evo<{ instance?: { state?: string } }>("/instance/connectionState/{i}")
  const estado = st.ok ? st.corpo?.instance?.state ?? null : null
  const r = (cfg.religarWhatsApp ?? {}) as EstadoReligar
  const con = cfg.whatsappConexao as { estado?: string; em?: string } | undefined
  let ultimaRecebidaEm: string | null = null
  if (estado === "open") {
    const { data } = await supabase.from("whatsapp_conversas").select("ultima_recebida_at").not("jid", "like", "%@g.us")
      .not("ultima_recebida_at", "is", null).order("ultima_recebida_at", { ascending: false }).limit(1).maybeSingle()
    ultimaRecebidaEm = (data?.ultima_recebida_at as string | null) ?? null
  }
  const d = decidir({ agora: agora.getTime(), estado, foraDesdeConfig: con?.estado && con.estado !== "open" ? con.em : undefined, ultimaRecebidaEm, religar: r })
  const em = agora.toISOString()

  if (estado === "open" && (r.foraDesde || r.tentativas || r.qrAvisadoEm) && d.acao === "nada") {
    await mudarConfig((c: Record<string, unknown>) => ({ religarWhatsApp: { ...(c.religarWhatsApp as EstadoReligar ?? {}), foraDesde: undefined, tentativas: 0, qrAvisadoEm: undefined } }))
    return "voltou a open"
  }
  if (d.acao === "nada") {
    if (d.foraDesde && d.foraDesde !== r.foraDesde) await mudarConfig((c: Record<string, unknown>) => ({ religarWhatsApp: { ...(c.religarWhatsApp as EstadoReligar ?? {}), foraDesde: d.foraDesde! } }))
    return d.detalhe
  }
  if (d.acao === "avisar_qr") {
    await mudarConfig((c: Record<string, unknown>) => ({ religarWhatsApp: { ...(c.religarWhatsApp as EstadoReligar ?? {}), qrAvisadoEm: em } }))
    await notificar("WhatsApp precisa do QR", `Tentei religar ${MAX_TENTATIVAS} vezes e a instância continua fora (${estado}). Leia o QR em Configurações → WhatsApp.`, { prioridade: "urgente", tags: ["rotating_light"], link: `${LINK_SISTEMA}/?aba=config` }).catch(() => null)
    return "avisado: precisa de QR"
  }
  // restart
  const webhook = d.motivo === "mudo" ? await conferirWebhook() : undefined
  const res = await reiniciar()
  await mudarConfig((c: Record<string, unknown>) => {
    const a = (c.religarWhatsApp ?? {}) as EstadoReligar
    const reg = [{ em, motivo: d.motivo!, ok: res.ok, estado, status: res.status, metodo: res.metodo, corpo: trecho(res.corpo), ...(webhook ? { webhook } : {}) }, ...(a.registro ?? [])].slice(0, 30)
    return { religarWhatsApp: d.motivo === "mudo"
      ? { ...a, mudoRestartEm: em, registro: reg }
      : { ...a, foraDesde: d.foraDesde ?? em, tentativas: (a.tentativas ?? 0) + 1, ultimoRestartEm: em, registro: reg } }
  })
  return `restart (${d.motivo}): ${res.ok ? "ok" : `falhou HTTP ${res.status}`}`
}

// Linha para o resumo das 8h/13h/18h: houve restart por "conectado mas mudo" nas últimas 24 h
export function linhaMudo(cfg: { religarWhatsApp?: EstadoReligar }, agora = Date.now()): string {
  const m = cfg.religarWhatsApp?.mudoRestartEm
  return m && agora - new Date(m).getTime() < 24 * 3600_000
    ? "\n⚠️ *WhatsApp conectado mas mudo:* sem mensagem recebida há 60+ min, religuei a instância (restart). Se continuar quieto, confira o celular."
    : ""
}
