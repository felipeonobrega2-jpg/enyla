// Instagram: persistência (token no config do servidor, threads e mensagens no Supabase). Só no servidor.
// Nada de token nem de texto de cliente em log.

import { supabase } from "./supabase"
import { gravarCampos, lerCampos } from "./configAtomica"
import { calcularJanelas, renovarTokenLongo, precisaRenovar, type EventoSocial } from "./instagram"

const CAMPOS = ["instagramToken", "instagramTokenExpiraEm", "instagramTokenRenovadoEm", "instagramUserId", "instagramUsername", "instagramConectadoEm",
  "instagramWebhookOk", "instagramWebhookErro", "instagramWebhookEm"]

export async function gravarConexao(c: { token: string; expiraEm: number; userId: string | null; username: string | null; webhook?: { ok: boolean; erro?: string } }) {
  const agora = new Date().toISOString()
  await gravarCampos({
    instagramToken: c.token, instagramTokenExpiraEm: c.expiraEm, instagramTokenRenovadoEm: agora,
    instagramUserId: c.userId, instagramUsername: c.username, instagramConectadoEm: agora,
    ...(c.webhook ? { instagramWebhookOk: c.webhook.ok, instagramWebhookErro: c.webhook.ok ? null : (c.webhook.erro ?? "Erro desconhecido."), instagramWebhookEm: agora } : {}),
  })
}

export async function statusConexao() {
  const c = await lerCampos(CAMPOS)
  const exp = c.instagramTokenExpiraEm as number | undefined
  return {
    conectado: !!c.instagramToken && (!exp || exp * 1000 > Date.now()),
    usuario: (c.instagramUsername as string | undefined) ?? null,
    expiraEm: exp ? new Date(exp * 1000).toISOString() : null,
    diasRestantes: exp ? Math.floor((exp * 1000 - Date.now()) / 86_400_000) : null,
    webhook: c.instagramWebhookOk === undefined ? null : { ok: c.instagramWebhookOk === true, erro: (c.instagramWebhookErro as string | null | undefined) ?? null, em: (c.instagramWebhookEm as string | undefined) ?? null },
  }
}

// Cron: renova o token de longa duração quando faltam menos de 20 dias (e já passou de 24 h da última renovação)
export async function renovarSeNecessario(): Promise<{ ok: boolean; semToken?: boolean; renovado?: boolean; erro?: string }> {
  const c = await lerCampos(CAMPOS)
  const token = c.instagramToken as string | undefined
  if (!token) return { ok: true, semToken: true }
  if (!precisaRenovar(c.instagramTokenExpiraEm as number | undefined)) return { ok: true, renovado: false }
  const ultima = c.instagramTokenRenovadoEm ? new Date(c.instagramTokenRenovadoEm as string).getTime() : 0
  if (Date.now() - ultima < 24 * 3600_000) return { ok: true, renovado: false }
  const r = await renovarTokenLongo(token)
  if (!r.ok) return { ok: false, erro: r.erro }
  await gravarCampos({ instagramToken: r.token, instagramTokenExpiraEm: r.expiraEm, instagramTokenRenovadoEm: new Date().toISOString() })
  return { ok: true, renovado: true }
}

export async function nomeDaConta(token: string): Promise<{ userId: string | null; username: string | null }> {
  const r = await fetch(`https://graph.instagram.com/v21.0/me?fields=user_id,username&access_token=${encodeURIComponent(token)}`).then(r => r.json()).catch(() => null)
  return { userId: r?.user_id ? String(r.user_id) : null, username: r?.username ?? null }
}

// Grava os eventos do webhook. Mensagem repetida (mesmo id) não duplica. Só mensagem do lead mexe nas janelas.
export async function gravarEventos(eventos: EventoSocial[]): Promise<number> {
  let gravados = 0
  for (const ev of eventos) {
    const { data: existente } = await supabase.from("social_threads").select("id, ultima_mensagem_em, handle").eq("canal", "instagram").eq("igsid", ev.igsid).maybeSingle()
    let threadId = existente?.id as string | undefined
    if (!threadId) {
      const { data, error } = await supabase.from("social_threads").insert({ canal: "instagram", igsid: ev.igsid, handle: ev.handle ?? null }).select("id").single()
      if (error) {   // outra entrega criou no meio: lê de novo
        const { data: de } = await supabase.from("social_threads").select("id").eq("canal", "instagram").eq("igsid", ev.igsid).maybeSingle()
        threadId = de?.id
      } else threadId = data?.id
    }
    if (!threadId) continue
    const { data: nova } = await supabase.from("social_mensagens").upsert({
      thread_id: threadId, canal: "instagram", tipo: ev.tipo, direcao: ev.direcao, externo_id: ev.externoId,
      texto: ev.texto, midia_id: ev.midiaId ?? null, enviada_em: new Date(ev.em).toISOString(),
    }, { onConflict: "canal,externo_id", ignoreDuplicates: true }).select("id")
    if (!nova?.length) continue   // já gravada
    gravados++
    const atualizar: Record<string, unknown> = { atualizado_em: new Date().toISOString() }
    if (ev.handle && !existente?.handle) atualizar.handle = ev.handle
    const maisNova = !existente?.ultima_mensagem_em || ev.em > new Date(existente.ultima_mensagem_em as string).getTime()
    if (ev.direcao === "recebida" && maisNova) {
      const j = calcularJanelas(ev.em)
      Object.assign(atualizar, {
        ultima_mensagem: ev.texto, ultima_mensagem_em: new Date(ev.em).toISOString(),
        janela_24h_ate: j.janela24hAte.toISOString(), janela_7d_ate: j.janela7dAte.toISOString(),
      })
    }
    await supabase.from("social_threads").update(atualizar).eq("id", threadId)
  }
  return gravados
}
