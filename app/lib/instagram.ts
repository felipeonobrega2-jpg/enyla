// Instagram oficial (Instagram API with Instagram Login). Parte 1: conectar, receber, guardar. Não envia nada.
// Funções puras (assinatura, janelas, leitura do webhook, renovação do token) sem banco, para testar.
// Nunca registrar token, secret ou texto de cliente em log.

import { createHmac, timingSafeEqual } from "node:crypto"

export const ESCOPOS = ["instagram_business_basic", "instagram_business_manage_messages", "instagram_business_manage_comments"]
const HORA = 3600_000
export const JANELA_24H = 24 * HORA
export const JANELA_7D = 7 * 24 * HORA
const VALIDADE_STATE = 10 * 60_000
export const RENOVAR_COM_MENOS_DE_DIAS = 20

export const ESTADOS_LEAD = ["novo", "em_conversa", "mql", "descartado", "nao_quer_receber"] as const
export type EstadoLead = typeof ESTADOS_LEAD[number]
export type TipoSocial = "dm" | "comentario" | "mencao" | "resposta_story"

const iguais = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }
const hmac = (segredo: string, texto: string) => createHmac("sha256", segredo).update(texto).digest("hex")

// ── state do OAuth: assinado com o app secret, vale 10 minutos ──────────────
export function assinarState(segredo: string, agora = Date.now(), nonce = Math.random().toString(36).slice(2, 12)): string {
  const corpo = `${agora}.${nonce}`
  return `${corpo}.${hmac(segredo, `state:${corpo}`).slice(0, 32)}`
}
export function validarState(segredo: string, state: string | null | undefined, agora = Date.now()): boolean {
  if (!segredo || !state) return false
  const partes = state.split(".")
  if (partes.length !== 3) return false
  const [ts, nonce, assinatura] = partes
  if (!iguais(assinatura, hmac(segredo, `state:${ts}.${nonce}`).slice(0, 32))) return false
  const idade = agora - Number(ts)
  return Number.isFinite(idade) && idade >= 0 && idade <= VALIDADE_STATE
}

// ── webhook: X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(corpo cru, app secret) ──
export function assinaturaWebhookValida(corpoCru: string, cabecalho: string | null | undefined, segredo: string | undefined): boolean {
  if (!segredo || !cabecalho?.startsWith("sha256=")) return false
  return iguais(cabecalho.slice(7), hmac(segredo, corpoCru))
}

// Verificação do webhook (GET): devolve o hub.challenge só se o verify token confere
export function desafioWebhook(params: URLSearchParams, verifyToken: string | undefined): string | null {
  if (!verifyToken || params.get("hub.mode") !== "subscribe") return null
  const recebido = params.get("hub.verify_token")
  const desafio = params.get("hub.challenge")
  return recebido && desafio && iguais(recebido, verifyToken) ? desafio : null
}

// ── janelas de resposta: contam da última mensagem do lead ──────────────────
export function calcularJanelas(ultimaDoLeadEm: number | Date) {
  const t = ultimaDoLeadEm instanceof Date ? ultimaDoLeadEm.getTime() : ultimaDoLeadEm
  return { janela24hAte: new Date(t + JANELA_24H), janela7dAte: new Date(t + JANELA_7D) }
}
export function janelaAberta(ate: string | Date | null | undefined, agora = Date.now()): boolean {
  return !!ate && new Date(ate).getTime() > agora
}

// ── leitura do corpo do webhook ─────────────────────────────────────────────
export type EventoSocial = {
  tipo: TipoSocial
  direcao: "recebida" | "enviada"
  igsid: string            // o contato (nunca a própria conta)
  handle?: string
  externoId: string
  texto: string | null
  midiaId?: string
  em: number               // epoch ms
}

type Dados = Record<string, unknown>
const obj = (v: unknown): Dados => (v && typeof v === "object" ? v as Dados : {})
const txt = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined)

export function extrairEventos(corpo: unknown, agora = Date.now()): EventoSocial[] {
  const saida: EventoSocial[] = []
  const raiz = obj(corpo)
  if (raiz.object !== "instagram" || !Array.isArray(raiz.entry)) return saida
  for (const e of raiz.entry) {
    const entrada = obj(e)
    const nossoId = txt(entrada.id) ?? ""
    const tempoEntrada = typeof entrada.time === "number" ? entrada.time * 1000 : agora

    for (const m of Array.isArray(entrada.messaging) ? entrada.messaging : []) {
      const ev = obj(m), msg = obj(ev.message)
      const mid = txt(msg.mid)
      if (!mid) continue   // leitura, reação etc.: sem mensagem
      const de = txt(obj(ev.sender).id), para = txt(obj(ev.recipient).id)
      const enviada = msg.is_echo === true || (!!nossoId && de === nossoId)
      const contato = enviada ? para : de
      if (!contato || contato === nossoId) continue
      const resposta = obj(msg.reply_to)
      const story = obj(resposta.story)
      const mencaoStory = (Array.isArray(msg.attachments) ? msg.attachments : []).some(a => obj(a).type === "story_mention")
      saida.push({
        tipo: txt(story.id) || txt(story.url) ? "resposta_story" : mencaoStory ? "mencao" : "dm",
        direcao: enviada ? "enviada" : "recebida", igsid: contato, externoId: mid,
        texto: txt(msg.text) ?? null, midiaId: txt(story.id),
        em: typeof ev.timestamp === "number" ? ev.timestamp : tempoEntrada,
      })
    }

    for (const c of Array.isArray(entrada.changes) ? entrada.changes : []) {
      const mud = obj(c), v = obj(mud.value)
      const campo = txt(mud.field)
      if (campo !== "comments" && campo !== "mentions") continue
      const id = txt(v.id) ?? txt(v.comment_id)
      const autor = obj(v.from)
      const igsid = txt(autor.id)
      if (!id || !igsid || igsid === nossoId) continue   // comentário da própria conta não é lead
      saida.push({
        tipo: campo === "comments" ? "comentario" : "mencao", direcao: "recebida", igsid,
        handle: txt(autor.username), externoId: id, texto: txt(v.text) ?? null,
        midiaId: txt(obj(v.media).id) ?? txt(v.media_id), em: tempoEntrada,
      })
    }
  }
  return saida
}

// ── token de longa duração ──────────────────────────────────────────────────
type Buscar = typeof fetch
export const URL_AUTORIZAR = "https://www.instagram.com/oauth/authorize"

export function urlLogin(appId: string, redirectUri: string, state: string): string {
  const u = new URL(URL_AUTORIZAR)
  u.searchParams.set("client_id", appId)
  u.searchParams.set("redirect_uri", redirectUri)
  u.searchParams.set("response_type", "code")
  u.searchParams.set("scope", ESCOPOS.join(","))
  u.searchParams.set("state", state)
  return u.toString()
}

// code → token curto → token de longa duração (60 dias). Erros sem detalhe do corpo: pode ter segredo.
export async function trocarCodePorTokenLongo(p: { appId: string; appSecret: string; redirectUri: string; code: string }, buscar: Buscar = fetch):
  Promise<{ ok: true; token: string; expiraEm: number; userId: string | null } | { ok: false; erro: string }> {
  const corpo = new URLSearchParams({ client_id: p.appId, client_secret: p.appSecret, grant_type: "authorization_code", redirect_uri: p.redirectUri, code: p.code })
  const curto = await buscar("https://api.instagram.com/oauth/access_token", { method: "POST", body: corpo }).then(r => r.json()).catch(() => null) as Dados | null
  const primeiro = Array.isArray(curto?.data) ? obj(curto.data[0]) : obj(curto)
  const tokenCurto = txt(primeiro.access_token)
  if (!tokenCurto) return { ok: false, erro: "O Instagram não aceitou o código do login." }
  const userId = primeiro.user_id != null ? String(primeiro.user_id) : null
  const u = new URL("https://graph.instagram.com/access_token")
  u.searchParams.set("grant_type", "ig_exchange_token")
  u.searchParams.set("client_secret", p.appSecret)
  u.searchParams.set("access_token", tokenCurto)
  const longo = await buscar(u.toString()).then(r => r.json()).catch(() => null) as Dados | null
  const token = txt(longo?.access_token)
  if (!token) return { ok: false, erro: "O Instagram não trocou pelo token de longa duração." }
  return { ok: true, token, expiraEm: Math.floor(Date.now() / 1000) + (Number(longo?.expires_in) || 60 * 86400), userId }
}

// Assina a conta nos eventos do webhook (DM e comentário). Nunca lança: o resultado é só registrado.
export const CAMPOS_WEBHOOK = "messages,comments"
export async function inscreverWebhook(userId: string | null, token: string, buscar: Buscar = fetch):
  Promise<{ ok: true } | { ok: false; erro: string }> {
  if (!userId) return { ok: false, erro: "Sem o id da conta para assinar o webhook." }
  try {
    const u = new URL(`https://graph.instagram.com/v27.0/${encodeURIComponent(userId)}/subscribed_apps`)
    u.searchParams.set("subscribed_fields", CAMPOS_WEBHOOK)
    const res = await buscar(u.toString(), { method: "POST", headers: { Authorization: `Bearer ${token}` } })
    const corpo = await res.json().catch(() => null) as Dados | null
    if (res.ok && corpo?.success === true) return { ok: true }
    const msg = txt(obj(corpo?.error).message)   // mensagem da API, sem token
    return { ok: false, erro: `O Instagram recusou a assinatura do webhook${res.status ? ` (HTTP ${res.status})` : ""}${msg ? `: ${msg.slice(0, 160)}` : ""}.` }
  } catch {
    return { ok: false, erro: "Falha de rede ao assinar o webhook do Instagram." }
  }
}

// Renova quando faltam menos de 20 dias (o Instagram só renova token com mais de 24 h e ainda válido)
export function precisaRenovar(expiraEmSeg: number | null | undefined, agoraMs = Date.now()): boolean {
  if (!expiraEmSeg) return true
  const dias = (expiraEmSeg * 1000 - agoraMs) / 86_400_000
  return dias < RENOVAR_COM_MENOS_DE_DIAS
}

export async function renovarTokenLongo(token: string, buscar: Buscar = fetch):
  Promise<{ ok: true; token: string; expiraEm: number } | { ok: false; erro: string }> {
  const u = new URL("https://graph.instagram.com/refresh_access_token")
  u.searchParams.set("grant_type", "ig_refresh_token")
  u.searchParams.set("access_token", token)
  const r = await buscar(u.toString()).then(r => r.json()).catch(() => null) as Dados | null
  const novo = txt(r?.access_token)
  if (!novo) return { ok: false, erro: "O Instagram recusou a renovação do token." }
  return { ok: true, token: novo, expiraEm: Math.floor(Date.now() / 1000) + (Number(r?.expires_in) || 60 * 86400) }
}
