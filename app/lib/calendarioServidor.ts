// Calendário no servidor: os eventos da ENYLA lidos do banco (para o link que o Google Agenda assina), a chave secreta
// desse link e o endereço iCal secreto do Google Agenda do Felipe. Tudo em dados_sistema, coleção "calendario".
// Da chave do link guardamos só o hash. Só roda no servidor.
import { createHash, randomBytes, timingSafeEqual } from "crypto"
import { supabase } from "./supabase"
import { lerTodosLancamentos } from "./lancamentosServidor"
import { lerCampos } from "./configAtomica"
import { eventosDoSistema, type EventoCalendario } from "./calendario"
import { lerIcs } from "./ical"
import type { KanbanCard, LancamentoFinanceiro } from "../types"
import type { ConfigProducao } from "./producao"

const COLECAO = "calendario"
const hash = (s: string) => createHash("sha256").update(s).digest("hex")
export const hojeSP = () => new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" })
export const somarDias = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }

async function ler<T>(id: string): Promise<T | null> {
  const { data } = await supabase.from("dados_sistema").select("dados").eq("colecao", COLECAO).eq("id", id).maybeSingle()
  return (data?.dados ?? null) as T | null
}
async function gravar(id: string, dados: unknown) {
  const agora = new Date().toISOString()
  const { error } = await supabase.from("dados_sistema").upsert({ colecao: COLECAO, id, dados, v: 1, atualizado_em: agora }, { onConflict: "colecao,id" })
  if (error) throw new Error(error.message)
}
async function apagar(id: string) { await supabase.from("dados_sistema").delete().eq("colecao", COLECAO).eq("id", id) }

// ── Eventos da ENYLA (de 60 dias atrás a 1 ano à frente) ─────────────────────
export async function eventosDaEnyla(hoje = hojeSP()): Promise<EventoCalendario[]> {
  const de = somarDias(hoje, -60), ate = somarDias(hoje, 365)
  const [cards, lancs, cfg] = await Promise.all([
    supabase.from("KanbanCard").select("id, numero, nomeCliente, quantidade, preco, coluna, dataEntregaPrevista, dataEntregaReal")
      .gte("dataEntregaPrevista", de).lte("dataEntregaPrevista", ate),
    lerTodosLancamentos<LancamentoFinanceiro>({
      colunas: "id, tipo, descricao, valor, dataVencimento, status, nomeCliente, cardNumero, estornadoEm, unidade",
      filtros: q => q.neq("status", "pago").is("estornadoEm", null).gte("dataVencimento", de).lte("dataVencimento", ate),
    }),
    lerCampos<{ producao?: Partial<ConfigProducao> }>(["producao"]),
  ])
  const lancamentos = lancs.filter(l => (l.unidade ?? "offset") === "offset")
  return eventosDoSistema({ kanban: (cards.data ?? []) as KanbanCard[], lancamentos, movimentos: cfg.producao?.movimentos, fornecedores: cfg.producao?.fornecedores, hoje })
}

// ── Link secreto que o Google Agenda assina ──────────────────────────────────
type Link = { hash: string; criadoEm: string }
export async function situacaoLink() { const l = await ler<Link>("link"); return { ativo: !!l, criadoEm: l?.criadoEm ?? null } }
/** Cria (ou troca) a chave do link e devolve a chave em claro, uma vez só. */
export async function novaChaveLink(): Promise<string> {
  const chave = randomBytes(24).toString("base64url")
  await gravar("link", { hash: hash(chave), criadoEm: new Date().toISOString() } satisfies Link)
  return chave
}
export const desligarLink = () => apagar("link")
export async function chaveLinkValida(chave: string | null): Promise<boolean> {
  if (!chave || !/^[A-Za-z0-9_-]{20,64}$/.test(chave)) return false
  const l = await ler<Link>("link"); if (!l) return false
  const a = Buffer.from(hash(chave)), b = Buffer.from(l.hash)
  return a.length === b.length && timingSafeEqual(a, b)
}

// ── Google Agenda do Felipe (endereço secreto no formato iCal) ───────────────
type Google = { url: string; salvoEm: string }
/** Só aceita o endereço iCal do Google Agenda (o servidor busca esse link: nada de endereço qualquer). */
export const urlGoogleValida = (u: string) => /^https:\/\/calendar\.google\.com\/calendar\/ical\/[^\s/]+\/(private-[0-9a-f]+|public)\/basic\.ics$/i.test(u.trim())
export async function situacaoGoogle() { const g = await ler<Google>("google"); return { ligado: !!g, salvoEm: g?.salvoEm ?? null } }
export async function salvarGoogle(url: string) {
  if (!urlGoogleValida(url)) throw new Error("Cole o \"Endereço secreto no formato iCal\" do Google Agenda (começa com https://calendar.google.com/calendar/ical/ e termina com basic.ics).")
  const t = await baixar(url.trim())
  if (!t.includes("BEGIN:VCALENDAR")) throw new Error("O Google não devolveu a agenda por esse endereço. Confira se copiou o endereço secreto inteiro.")
  await gravar("google", { url: url.trim(), salvoEm: new Date().toISOString() } satisfies Google)
}
export const desligarGoogle = () => apagar("google")

async function baixar(url: string): Promise<string> {
  const r = await fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(15_000) }).catch(() => null)
  if (!r?.ok) throw new Error(`O Google Agenda não respondeu${r ? ` (${r.status})` : ""}.`)
  return r.text()
}

// Cache curto em memória: a tela pede ao abrir, e o Google não precisa ser consultado a cada clique
let cache: { em: number; de: string; ate: string; eventos: EventoCalendario[] } | null = null
export async function eventosDoGoogle(de: string, ate: string): Promise<{ ligado: boolean; eventos: EventoCalendario[]; erro?: string }> {
  const g = await ler<Google>("google")
  if (!g) return { ligado: false, eventos: [] }
  if (cache && Date.now() - cache.em < 5 * 60_000 && cache.de <= de && cache.ate >= ate) return { ligado: true, eventos: cache.eventos.filter(e => e.data >= de && e.data <= ate) }
  try {
    const eventos = lerIcs(await baixar(g.url), de, ate)
    cache = { em: Date.now(), de, ate, eventos }
    return { ligado: true, eventos }
  } catch (e) {
    return { ligado: true, eventos: [], erro: e instanceof Error ? e.message : "Não consegui ler o Google Agenda." }
  }
}
