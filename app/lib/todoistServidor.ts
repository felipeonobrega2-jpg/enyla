// Todoist do Felipe pela API v1 (https://developer.todoist.com/api/v1). O token pessoal fica em dados_sistema
// (coleção "todoist", id "token") e nunca volta para a tela. TODOIST_TOKEN na Vercel também serve. Só roda no servidor.
import { supabase } from "./supabase"
import { daTodoist, ordenarTarefas, type Tarefa, type TarefaTodoist } from "./todoist"

const API = "https://api.todoist.com/api/v1"
const COLECAO = "todoist"

async function tokenSalvo(): Promise<string | null> {
  const { data } = await supabase.from("dados_sistema").select("dados").eq("colecao", COLECAO).eq("id", "token").maybeSingle()
  const t = (data?.dados as { token?: string } | null)?.token
  return t || process.env.TODOIST_TOKEN || null
}

async function chamar(token: string, caminho: string, init?: { method?: string; body?: unknown }): Promise<Response> {
  const r = await fetch(`${API}${caminho}`, {
    method: init?.method ?? "GET", cache: "no-store", signal: AbortSignal.timeout(15_000),
    headers: { Authorization: `Bearer ${token}`, ...(init?.body ? { "Content-Type": "application/json" } : {}) },
    ...(init?.body ? { body: JSON.stringify(init.body) } : {}),
  }).catch(() => null)
  if (!r) throw new Error("O Todoist não respondeu. Tente de novo.")
  if (r.status === 401 || r.status === 403) throw new Error("O Todoist recusou o token. Cole o token de novo.")
  if (!r.ok) throw new Error(`O Todoist respondeu ${r.status}.`)
  return r
}

export async function situacaoTodoist() { return { ligado: !!(await tokenSalvo()) } }

export async function ligarTodoist(token: string) {
  const t = token.trim()
  if (!/^[0-9a-f]{40}$/i.test(t)) throw new Error("Esse não parece o token do Todoist (são 40 letras e números). Copie em Configurações → Integrações → Desenvolvedor.")
  await chamar(t, "/projects?limit=1")
  const { error } = await supabase.from("dados_sistema").upsert({ colecao: COLECAO, id: "token", dados: { token: t }, v: 1, atualizado_em: new Date().toISOString() }, { onConflict: "colecao,id" })
  if (error) throw new Error(error.message)
}
export async function desligarTodoist() { await supabase.from("dados_sistema").delete().eq("colecao", COLECAO).eq("id", "token") }

/** Tarefas abertas (até 600), atrasadas e de hoje primeiro. */
export async function listarTarefas(): Promise<{ ligado: boolean; tarefas: Tarefa[] }> {
  const token = await tokenSalvo()
  if (!token) return { ligado: false, tarefas: [] }
  const todas: TarefaTodoist[] = []
  let cursor: string | null = null
  for (let i = 0; i < 3; i++) {
    const r = await chamar(token, `/tasks?limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`)
    const j = await r.json() as { results?: TarefaTodoist[]; next_cursor?: string | null }
    todas.push(...(j.results ?? []))
    cursor = j.next_cursor ?? null
    if (!cursor) break
  }
  return { ligado: true, tarefas: ordenarTarefas(todas.filter(t => !t.checked).map(daTodoist)) }
}

async function exigirToken() { const t = await tokenSalvo(); if (!t) throw new Error("Ligue o Todoist primeiro."); return t }

/** Anotação rápida: o Todoist entende "amanhã 10h", "#Projeto", "p1" e "@etiqueta" no próprio texto. */
export async function anotarTarefa(texto: string): Promise<Tarefa> {
  const t = texto.trim().slice(0, 500)
  if (!t) throw new Error("Escreva a tarefa.")
  const r = await chamar(await exigirToken(), "/tasks/quick", { method: "POST", body: { text: t } })
  return daTodoist(await r.json() as TarefaTodoist)
}

export async function concluirTarefa(id: string) {
  if (!/^[A-Za-z0-9]{1,40}$/.test(id)) throw new Error("Tarefa inválida.")
  await chamar(await exigirToken(), `/tasks/${id}/close`, { method: "POST" })
}
