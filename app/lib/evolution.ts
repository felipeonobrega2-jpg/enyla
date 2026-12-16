// Evolution API (WhatsApp na VPS): chamadas do servidor com a chave das variáveis de ambiente.
// Só roda no servidor; nada daqui devolve a chave para a tela.

const base = () => (process.env.EVOLUTION_API_URL ?? "").replace(/\/$/, "")
const instancia = () => encodeURIComponent(process.env.EVOLUTION_INSTANCE ?? "")

export async function evo<T = unknown>(caminho: string, init?: RequestInit): Promise<{ ok: boolean; status: number; corpo: T | null }> {
  if (!base() || !process.env.EVOLUTION_API_KEY) return { ok: false, status: 0, corpo: null }
  init = semPreviaDeLink(caminho, init)
  try {
    const r = await fetch(`${base()}${caminho.replace("{i}", instancia())}`, {
      ...init, headers: { apikey: process.env.EVOLUTION_API_KEY, "Content-Type": "application/json", ...init?.headers },
      signal: AbortSignal.timeout(8000),
    })
    return { ok: r.ok, status: r.status, corpo: await r.json().catch(() => null) as T | null }
  } catch {
    return { ok: false, status: 0, corpo: null }
  }
}

// Texto com link: o Evolution 2.4 monta a "prévia" como anúncio (externalAdReply, tipo vídeo, miniatura grande) e
// o WhatsApp do cliente não mostra a mensagem ou some com o link. Sem prévia o link chega normal e clicável.
export function semPreviaDeLink(caminho: string, init?: RequestInit): RequestInit | undefined {
  if (!caminho.startsWith("/message/sendText") || typeof init?.body !== "string") return init
  try {
    const corpo = JSON.parse(init.body) as Record<string, unknown>
    return "linkPreview" in corpo ? init : { ...init, body: JSON.stringify({ ...corpo, linkPreview: false }) }
  } catch {
    return init
  }
}

export const EVENTOS_WEBHOOK = ["MESSAGES_UPSERT", "MESSAGES_SET", "MESSAGES_UPDATE", "CONTACTS_UPSERT", "CONTACTS_UPDATE", "CONNECTION_UPDATE"]

export type DiagnosticoEvolution = {
  configurado: boolean
  alcancavel: boolean
  autorizado: boolean
  conectado: boolean
  estado: string | null
  webhookOk: boolean
  webhookDestino: string | null   // só host + caminho, sem o token
  host: string | null
}

// Situação da integração: servidor no ar, chave aceita, número conectado e webhook apontando para cá
export async function diagnosticar(origem: string): Promise<DiagnosticoEvolution> {
  const configurado = !!(base() && process.env.EVOLUTION_API_KEY && process.env.EVOLUTION_INSTANCE)
  const host = base() ? new URL(base()).host : null
  if (!configurado) return { configurado, alcancavel: false, autorizado: false, conectado: false, estado: null, webhookOk: false, webhookDestino: null, host }
  const st = await evo<{ instance?: { state?: string } }>("/instance/connectionState/{i}")
  const estado = st.corpo?.instance?.state ?? null
  const wh = await evo<{ enabled?: boolean; url?: string; events?: string[]; webhook?: { enabled?: boolean; url?: string; events?: string[] } }>("/webhook/find/{i}")
  const w = wh.corpo?.webhook ?? wh.corpo
  let webhookDestino: string | null = null
  try { webhookDestino = w?.url ? `${new URL(w.url).host}${new URL(w.url).pathname}` : null } catch { webhookDestino = null }
  const esperado = `${new URL(origem).host}/api/whatsapp/webhook`
  return {
    configurado, host,
    alcancavel: st.status !== 0 && st.status !== 404,
    autorizado: st.status !== 401 && st.status !== 403 && st.status !== 0,
    conectado: estado === "open",
    estado,
    // Também exige os eventos novos (conexão, entrega/leitura): sem eles o botão "Configurar webhook" reaparece
    webhookOk: !!w?.enabled && webhookDestino === esperado && !!w?.url?.includes("token=") && EVENTOS_WEBHOOK.every(e => (w?.events ?? []).includes(e)),
    webhookDestino,
  }
}

// Confere o webhook da instância (GET /webhook/find) contra o esperado. Sem token na resposta.
export async function conferirWebhook(origem: string): Promise<{ lido: boolean; habilitado: boolean; destino: string | null; eventosFaltando: string[]; ok: boolean }> {
  const wh = await evo<{ enabled?: boolean; url?: string; events?: string[]; webhook?: { enabled?: boolean; url?: string; events?: string[] } }>("/webhook/find/{i}")
  if (!wh.ok) return { lido: false, habilitado: false, destino: null, eventosFaltando: [], ok: true }   // não leu: não mexe
  const w = wh.corpo?.webhook ?? wh.corpo
  let destino: string | null = null
  try { destino = w?.url ? `${new URL(w.url).host}${new URL(w.url).pathname}` : null } catch { destino = null }
  const eventosFaltando = EVENTOS_WEBHOOK.filter(e => !(w?.events ?? []).includes(e))
  const habilitado = !!w?.enabled
  const ok = habilitado && destino === `${new URL(origem).host}/api/whatsapp/webhook` && !!w?.url?.includes("token=") && eventosFaltando.length === 0
  return { lido: true, habilitado, destino, eventosFaltando, ok }
}

// Aponta o webhook da instância para este sistema (mensagens novas e o histórico na conexão).
// O formato do corpo mudou entre versões do Evolution: tenta o aninhado (v2.2/2.3) e o plano (v2.4).
export async function configurarWebhook(origem: string) {
  const segredo = process.env.WHATSAPP_WEBHOOK_SECRET
  if (!segredo) return { ok: false, erro: "Falta WHATSAPP_WEBHOOK_SECRET na Vercel." }
  const url = `${origem}/api/whatsapp/webhook?token=${encodeURIComponent(segredo)}`
  // Mensagens novas e histórico, confirmações de entrega/leitura, contatos (nomes e telefones) e quedas de conexão
  const events = EVENTOS_WEBHOOK
  const formatos = [
    { webhook: { enabled: true, url, byEvents: false, base64: false, events } },
    { enabled: true, url, webhookByEvents: false, webhookBase64: false, events },
  ]
  let ultimo: { status: number; corpo: unknown } = { status: 0, corpo: null }
  for (const corpo of formatos) {
    const r = await evo("/webhook/set/{i}", { method: "POST", body: JSON.stringify(corpo) })
    if (r.ok) return { ok: true }
    ultimo = r
  }
  // Mensagem do próprio Evolution (sem a URL, que leva o segredo)
  const msg = JSON.stringify(ultimo.corpo ?? "").replaceAll(segredo, "***").slice(0, 300)
  return { ok: false, erro: `O Evolution recusou (${ultimo.status}): ${msg}` }
}
